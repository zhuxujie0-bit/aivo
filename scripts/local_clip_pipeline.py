#!/usr/bin/env python3
from __future__ import annotations
import argparse
import concurrent.futures
import json
import math
import os
import shutil
import subprocess
import sys
import tempfile
import urllib.request
import uuid
from pathlib import Path

CURRENT_STAGE = {"phase": "queued", "progress": 2, "message": "任务已进入队列"}


def emit_event(payload: dict) -> None:
    print(json.dumps(payload, ensure_ascii=False), flush=True)


def emit_progress(phase: str, progress: int, message: str, **extra) -> None:
    CURRENT_STAGE["phase"] = phase
    CURRENT_STAGE["progress"] = progress
    CURRENT_STAGE["message"] = message
    payload = {"type": "progress", "phase": phase, "progress": progress, "message": message}
    payload.update(extra)
    emit_event(payload)


def ffmpeg_bin() -> str:
    candidates = [
        os.environ.get("FFMPEG_BIN"),
        str(Path.cwd() / "node_modules" / "ffmpeg-static" / "ffmpeg"),
        "/usr/bin/ffmpeg",
        "/usr/local/bin/ffmpeg",
        "ffmpeg",
    ]
    for candidate in candidates:
        if not candidate:
            continue
        try:
            proc = subprocess.run(
                [candidate, "-version"],
                stdout=subprocess.DEVNULL,
                stderr=subprocess.DEVNULL,
                check=False,
            )
            if proc.returncode == 0:
                return candidate
        except Exception:
            continue
    raise RuntimeError("ffmpeg is not available")


FFMPEG = ffmpeg_bin()


def run_ffmpeg(args: list[str]) -> tuple[int, str]:
    proc = subprocess.run(
        [FFMPEG, *args],
        stdout=subprocess.DEVNULL,
        stderr=subprocess.PIPE,
        text=True,
        check=False,
    )
    return proc.returncode, proc.stderr or ""


def probe_duration(file_path: str) -> float:
    code, stderr = run_ffmpeg(["-hide_banner", "-i", file_path])
    _ = code
    import re

    m = re.search(r"Duration:\s*(\d+):(\d+):(\d+(?:\.\d+)?)", stderr)
    if not m:
        raise RuntimeError(f"unable to probe duration for {file_path}")
    return int(m.group(1)) * 3600 + int(m.group(2)) * 60 + float(m.group(3))


def has_audio(file_path: str) -> bool:
    _, stderr = run_ffmpeg(["-hide_banner", "-i", file_path])
    import re

    return re.search(r"Stream #\d+:\d+.*Audio:", stderr) is not None


def target_seconds(duration_type: str) -> int:
    if duration_type == "60":
        return 60
    if duration_type == "180":
        return 180
    if duration_type == "long":
        return 240
    return 30


def target_size(aspect_ratio: str) -> tuple[int, int]:
    if aspect_ratio == "landscape":
        return (1920, 1080)
    if aspect_ratio == "square":
        return (1080, 1080)
    return (1080, 1920)


def download_input(source: str, workdir: str, name: str) -> str:
    dest = os.path.join(workdir, name)
    if source.startswith("http://") or source.startswith("https://"):
        with urllib.request.urlopen(source, timeout=120) as response, open(dest, "wb") as f:
            shutil.copyfileobj(response, f)
        return dest
    src = Path(source)
    if not src.exists():
        raise RuntimeError(f"input does not exist: {source}")
    shutil.copyfile(src, dest)
    return dest


def scene_changes(file_path: str) -> list[float]:
    code, stderr = run_ffmpeg([
        "-hide_banner",
        "-i", file_path,
        "-vf", "select=gt(scene\\,0.22),showinfo",
        "-an",
        "-f", "null",
        "-",
    ])
    _ = code
    import re

    times = [round(float(m.group(1)), 1) for m in re.finditer(r"pts_time:([0-9.]+)", stderr)]
    return sorted(set(t for t in times if t >= 0))


def audio_energy_samples(file_path: str, total_sec: float) -> list[float]:
    raw = os.path.join(tempfile.gettempdir(), f"clip-audio-{uuid.uuid4().hex}.s16le")
    try:
        code, stderr = run_ffmpeg([
            "-y", "-loglevel", "error",
            "-i", file_path,
            "-vn",
            "-ac", "1",
            "-ar", "10",
            "-f", "s16le",
            raw,
        ])
        if code != 0:
            _ = stderr
            return []
        with open(raw, "rb") as f:
            buf = f.read()
        samples = []
        for i in range(0, len(buf) - 1, 2):
            value = int.from_bytes(buf[i:i + 2], byteorder="little", signed=True)
            samples.append(abs(value) / 32768.0)
        expected = max(1, math.ceil(total_sec * 10))
        return samples[:expected]
    except Exception:
        return []
    finally:
        try:
            os.remove(raw)
        except OSError:
            pass


def average_energy(samples: list[float], start: float, duration: float) -> float:
    if not samples:
        return 0.0
    from_idx = max(0, math.floor(start * 10))
    to_idx = min(len(samples), math.ceil((start + duration) * 10))
    if to_idx <= from_idx:
        return 0.0
    window = samples[from_idx:to_idx]
    avg = sum(window) / len(window)
    avg_sq = sum(v * v for v in window) / len(window)
    variance = max(0.0, avg_sq - avg * avg)
    return avg + math.sqrt(variance) * 0.35


def extract_audio_for_transcript(video_path: str, workdir: str) -> str:
    out = os.path.join(workdir, f"{uuid.uuid4().hex}.mp3")
    code, stderr = run_ffmpeg([
        "-y", "-loglevel", "error",
        "-i", video_path,
        "-vn",
        "-ac", "1",
        "-ar", "16000",
        "-f", "mp3",
        out,
    ])
    if code != 0 or not os.path.exists(out):
        raise RuntimeError(f"audio extraction failed: {stderr[-300:]}")
    return out


def openai_base_url() -> str:
    return os.environ.get("OPENAI_BASE_URL", "https://api.openai.com/v1").rstrip("/")


def openai_headers(content_type: str | None = None) -> dict[str, str]:
    api_key = os.environ.get("OPENAI_API_KEY", "").strip()
    if not api_key:
        raise RuntimeError("OPENAI_API_KEY is missing")
    headers = {
        "Authorization": f"Bearer {api_key}",
    }
    if content_type:
        headers["Content-Type"] = content_type
    return headers


def build_multipart(fields: dict[str, str], file_field: str, file_name: str, file_bytes: bytes, file_type: str) -> tuple[bytes, str]:
    boundary = f"----ClipBoundary{uuid.uuid4().hex}"
    body = bytearray()
    for key, value in fields.items():
        body.extend(f"--{boundary}\r\n".encode())
        body.extend(f'Content-Disposition: form-data; name="{key}"\r\n\r\n'.encode())
        body.extend(str(value).encode())
        body.extend(b"\r\n")
    body.extend(f"--{boundary}\r\n".encode())
    body.extend(
        f'Content-Disposition: form-data; name="{file_field}"; filename="{file_name}"\r\n'.encode()
    )
    body.extend(f"Content-Type: {file_type}\r\n\r\n".encode())
    body.extend(file_bytes)
    body.extend(b"\r\n")
    body.extend(f"--{boundary}--\r\n".encode())
    return bytes(body), boundary


def openai_transcribe(audio_path: str, language: str | None) -> dict:
    with open(audio_path, "rb") as f:
        body, boundary = build_multipart(
            {
                "model": os.environ.get("OPENAI_ASR_MODEL", "whisper-1"),
                "response_format": "verbose_json",
                **({"language": language} if language else {}),
            },
            "file",
            os.path.basename(audio_path),
            f.read(),
            "audio/mpeg",
        )
    req = urllib.request.Request(
        f"{openai_base_url()}/audio/transcriptions",
        data=body,
        headers=openai_headers(f"multipart/form-data; boundary={boundary}"),
        method="POST",
    )
    with urllib.request.urlopen(req, timeout=180) as response:
        return json.loads(response.read().decode("utf-8"))


def openai_select_candidates(mode: str, candidates: list[dict], clip_count: int, duration_type: str, title: str, prompt: str) -> list[dict]:
    if not os.environ.get("OPENAI_API_KEY"):
        return []
    compact = []
    for idx, c in enumerate(candidates):
        compact.append({
            "index": idx,
            "source": c["source_index"],
            "start": round(c["start"], 2),
            "end": round(c["end"], 2),
            "score": round(c["score"], 3),
            "scene_count": c["scene_count"],
            "audio_score": round(c["audio_score"], 3),
            "boundary_score": round(c.get("boundary_score", 0.0), 3),
            "transcript": c["transcript"][:180],
        })
    system = (
        "You are a short-video editor. Select the most compelling, non-overlapping highlight windows. "
        "Favor clear hooks, product points, emotional moments, fast information density, and strong speech. "
        "Prefer windows that end after a complete spoken idea or product description, not in the middle of a sentence. "
        "Return strict JSON with an array named selections. Each selection must contain index, score, reason."
    )
    user = {
        "mode": mode,
        "clip_count": clip_count,
        "duration_type": duration_type,
        "title": title,
        "prompt": prompt,
        "candidates": compact[:60],
    }
    payload = {
        "model": os.environ.get("OPENAI_CLIP_MODEL") or os.environ.get("OPENAI_TEXT_MODEL") or "gpt-4o-mini",
        "temperature": 0.2,
        "response_format": {"type": "json_object"},
        "messages": [
            {"role": "system", "content": system},
            {"role": "user", "content": json.dumps(user, ensure_ascii=False)},
        ],
    }
    req = urllib.request.Request(
        f"{openai_base_url()}/chat/completions",
        data=json.dumps(payload).encode("utf-8"),
        headers=openai_headers("application/json"),
        method="POST",
    )
    with urllib.request.urlopen(req, timeout=180) as response:
        raw = json.loads(response.read().decode("utf-8"))
    content = raw["choices"][0]["message"]["content"]
    parsed = json.loads(content)
    selections = parsed.get("selections")
    if isinstance(selections, list):
        return [s for s in selections if isinstance(s, dict)]
    return []


def openai_build_storyboard(mode: str, title: str, prompt: str, transcript: str, target_sec: int, clip_count: int) -> dict:
    if not os.environ.get("OPENAI_API_KEY"):
        return {}
    transcript_text = (transcript or "").strip()[:5000]
    system = (
        "You are an AI screenwriter for short e-commerce/presenter videos. "
        "Build a concise storyboard that follows this structure when possible: hook, problem, product highlight, proof/demo, CTA. "
        "Keep each clip distinct from the others. "
        "Return strict JSON with keys angle, hook, strategy, beats. "
        "beats must be an array of objects with keys goal, cue, keywords."
    )
    user = {
        "mode": mode,
        "title": title,
        "prompt": prompt,
        "target_seconds": target_sec,
        "clip_count": clip_count,
        "sop_hint": {
            "hook_within_sec": 2,
            "middle": "2-4 product selling points or proof moments",
            "ending": "summary or CTA",
            "editing_rule": "cut after complete spoken ideas, not mid-sentence",
        },
        "transcript": transcript_text,
    }
    payload = {
        "model": os.environ.get("OPENAI_CLIP_MODEL") or os.environ.get("OPENAI_TEXT_MODEL") or "gpt-4o-mini",
        "temperature": 0.3,
        "response_format": {"type": "json_object"},
        "messages": [
            {"role": "system", "content": system},
            {"role": "user", "content": json.dumps(user, ensure_ascii=False)},
        ],
    }
    req = urllib.request.Request(
        f"{openai_base_url()}/chat/completions",
        data=json.dumps(payload).encode("utf-8"),
        headers=openai_headers("application/json"),
        method="POST",
    )
    with urllib.request.urlopen(req, timeout=180) as response:
        raw = json.loads(response.read().decode("utf-8"))
    content = raw["choices"][0]["message"]["content"]
    parsed = json.loads(content)
    return parsed if isinstance(parsed, dict) else {}


def keyword_score(text: str, keywords: list[str]) -> float:
    lowered = text.lower()
    score = 0.0
    for word in keywords:
        token = str(word or "").strip().lower()
        if token and token in lowered:
            score += 1.0
    return score


def storyboard_keywords(storyboard: dict) -> list[str]:
    words = []
    for beat in storyboard.get("beats", []) if isinstance(storyboard.get("beats"), list) else []:
        if not isinstance(beat, dict):
            continue
        for item in beat.get("keywords", []) if isinstance(beat.get("keywords"), list) else []:
            if isinstance(item, str) and item.strip():
                words.append(item.strip())
        cue = str(beat.get("cue", "")).strip()
        if cue:
            words.extend([part for part in cue.replace("，", " ").replace(",", " ").split() if part])
    hook = str(storyboard.get("hook", "")).strip()
    if hook:
        words.extend([part for part in hook.replace("，", " ").replace(",", " ").split() if part])
    return words[:24]


def storyboard_summary(storyboard: dict) -> dict:
    if not isinstance(storyboard, dict):
        return {}
    return {
        "angle": str(storyboard.get("angle", "")).strip()[:60],
        "hook": str(storyboard.get("hook", "")).strip()[:80],
        "strategy": str(storyboard.get("strategy", "")).strip()[:120],
    }


def apply_storyboard_boost(snippets: list[dict], storyboard: dict) -> list[dict]:
    keywords = storyboard_keywords(storyboard)
    if not keywords:
        return snippets
    boosted = []
    for snippet in snippets:
        item = dict(snippet)
        bonus = keyword_score(item.get("transcript", ""), keywords) * 0.85
        if item.get("start", 0.0) <= 8.0:
            bonus += 0.35
        item["score"] = float(item.get("score", 0.0)) + bonus
        item["storyboard_bonus"] = bonus
        boosted.append(item)
    boosted.sort(key=lambda item: (-float(item.get("score", 0.0)), float(item.get("start", 0.0))))
    return boosted


def openai_review_story_cuts(snippets: list[dict], clip_count: int, target_sec: int, title: str, prompt: str, storyboard: dict) -> list[list[int]]:
    if not os.environ.get("OPENAI_API_KEY"):
        return []
    compact = []
    for idx, snippet in enumerate(snippets[:36]):
        compact.append({
            "index": idx,
            "start": round(float(snippet.get("start", 0.0)), 2),
            "end": round(float(snippet.get("end", 0.0)), 2),
            "duration": round(float(snippet.get("duration", 0.0)), 2),
            "score": round(float(snippet.get("score", 0.0)), 3),
            "transcript": str(snippet.get("transcript", ""))[:160],
        })
    system = (
        "You are a senior short-video editor and AI script reviewer. "
        "Group the snippets into distinct clips with coherent narrative flow. "
        "Each clip should follow hook -> selling points/proof -> CTA when possible. "
        "Do not cut in the middle of a thought. Avoid reusing the same snippet across clips. "
        "Return strict JSON with key clips, where clips is an array of arrays of snippet indexes in playback order."
    )
    user = {
        "clip_count": clip_count,
        "target_seconds": target_sec,
        "title": title,
        "prompt": prompt,
        "storyboard": storyboard,
        "snippets": compact,
    }
    payload = {
        "model": os.environ.get("OPENAI_CLIP_MODEL") or os.environ.get("OPENAI_TEXT_MODEL") or "gpt-4o-mini",
        "temperature": 0.2,
        "response_format": {"type": "json_object"},
        "messages": [
            {"role": "system", "content": system},
            {"role": "user", "content": json.dumps(user, ensure_ascii=False)},
        ],
    }
    req = urllib.request.Request(
        f"{openai_base_url()}/chat/completions",
        data=json.dumps(payload).encode("utf-8"),
        headers=openai_headers("application/json"),
        method="POST",
    )
    with urllib.request.urlopen(req, timeout=180) as response:
        raw = json.loads(response.read().decode("utf-8"))
    content = raw["choices"][0]["message"]["content"]
    parsed = json.loads(content)
    clips = parsed.get("clips")
    if not isinstance(clips, list):
        return []
    out = []
    for group in clips[:clip_count]:
        if isinstance(group, list):
            out.append([int(idx) for idx in group if isinstance(idx, int)])
    return out


def transcript_for_window(segments: list[dict], start: float, end: float) -> str:
    parts = []
    for seg in segments:
        seg_start = float(seg.get("start", 0))
        seg_end = float(seg.get("end", 0))
        if seg_end < start or seg_start > end:
            continue
        text = str(seg.get("text", "")).strip()
        if text:
            parts.append(text)
    return " ".join(parts).strip()


def punctuation_bonus(text: str) -> float:
    stripped = text.strip()
    if not stripped:
        return 0.0
    if stripped[-1] in "。！？!?…；;.":
        return 1.6
    if stripped[-1] in "，,、:":
        return 0.3
    return 0.0


def has_complete_idea(text: str) -> bool:
    return punctuation_bonus(text) >= 1.5


def extend_window_to_complete_idea(
    start: float,
    end: float,
    total_sec: float,
    segments: list[dict],
    *,
    max_extra_sec: float = 2.8,
) -> tuple[float, float, str]:
    text = transcript_for_window(segments, start, end)
    if not segments or has_complete_idea(text):
        return round(start, 2), round(end, 2), text

    extended_end = end
    collected = text
    for seg in segments:
        seg_end = float(seg.get("end", 0.0) or 0.0)
        if seg_end <= end:
            continue
        if seg_end > min(total_sec, end + max_extra_sec):
            break
        extended_end = seg_end
        collected = transcript_for_window(segments, start, extended_end)
        if has_complete_idea(collected):
            break

    return round(start, 2), round(min(total_sec, extended_end), 2), collected


def find_segment_boundary(
    segments: list[dict],
    point: float,
    *,
    prefer_end: bool,
    window_back: float,
    window_forward: float,
) -> float | None:
    best_value = None
    best_score = None
    for seg in segments:
        value = float(seg.get("end" if prefer_end else "start", point) or point)
        if value < point - window_back or value > point + window_forward:
            continue
        text = str(seg.get("text", "")).strip()
        bonus = punctuation_bonus(text) if prefer_end else 0.0
        distance = abs(value - point)
        score = distance - bonus * 0.9
        if best_score is None or score < best_score:
            best_score = score
            best_value = value
    return best_value


def align_window_to_segments(start: float, target_sec: float, total_sec: float, segments: list[dict]) -> tuple[float, float]:
    desired_start = max(0.0, start)
    desired_end = min(total_sec, desired_start + target_sec)
    if not segments:
        return round(desired_start, 2), round(desired_end, 2)

    aligned_end = find_segment_boundary(
        segments,
        desired_end,
        prefer_end=True,
        window_back=1.4,
        window_forward=6.5,
    )
    if aligned_end is None:
        aligned_end = desired_end
    aligned_end = min(total_sec, max(desired_start + max(2.0, target_sec * 0.7), aligned_end))

    aligned_start = max(0.0, aligned_end - target_sec)
    seg_start = find_segment_boundary(
        segments,
        aligned_start,
        prefer_end=False,
        window_back=4.0,
        window_forward=1.0,
    )
    if seg_start is not None:
        aligned_start = max(0.0, min(seg_start, aligned_end - 2.0))

    if aligned_end - aligned_start > target_sec + 6.5:
        aligned_start = max(0.0, aligned_end - (target_sec + 6.5))
    if aligned_end - aligned_start < max(4.5, target_sec - 3.0):
        aligned_start = max(0.0, aligned_end - max(4.5, target_sec - 3.0))
    return round(aligned_start, 2), round(aligned_end, 2)


def build_window_candidates(total_sec: float, target_sec: int, clip_count: int, scenes: list[float], energy: list[float], segments: list[dict], source_index: int) -> list[dict]:
    latest_start = max(0.0, total_sec - target_sec)
    if latest_start <= 0:
        starts = [0.0]
    else:
        step = max(2, min(8, target_sec // 4 or 2))
        starts = []
        pos = 0.0
        while pos <= latest_start + 0.1:
            starts.append(round(pos, 2))
            pos += step
    candidates = []
    for start in starts:
        aligned_start, end = align_window_to_segments(start, target_sec, total_sec, segments)
        scene_count = sum(1 for t in scenes if start <= t < end)
        hook_scenes = sum(1 for t in scenes if start <= t < min(end, start + min(8, target_sec)))
        audio_score = average_energy(energy, aligned_start, max(2.0, end - aligned_start)) * 18.0
        text = transcript_for_window(segments, aligned_start, end)
        transcript_score = min(4.0, len(text) / 80.0)
        position = 0.0 if latest_start == 0 else start / latest_start
        position_score = 1.2 if 0.08 < position < 0.92 else 0.0
        boundary_score = punctuation_bonus(text)
        duration_penalty = abs((end - aligned_start) - target_sec) * 0.12
        score = scene_count * 1.6 + hook_scenes * 0.7 + audio_score + transcript_score + position_score + boundary_score - duration_penalty
        candidates.append({
            "source_index": source_index,
            "start": aligned_start,
            "end": end,
            "duration": round(end - aligned_start, 2),
            "scene_count": scene_count,
            "audio_score": audio_score,
            "boundary_score": boundary_score,
            "transcript": text,
            "score": score,
        })
    candidates.sort(key=lambda item: (-item["score"], item["start"]))
    limit = max(24, clip_count * 12)
    return candidates[:limit]


def normalize_asr_segments(raw: dict) -> list[dict]:
    segments = raw.get("segments")
    if isinstance(segments, list) and segments:
        out = []
        for seg in segments:
            if not isinstance(seg, dict):
                continue
            out.append({
                "start": float(seg.get("start", 0) or 0),
                "end": float(seg.get("end", 0) or 0),
                "text": str(seg.get("text", "")).strip(),
            })
        return out
    text = str(raw.get("text", "")).strip()
    if not text:
        return []
    return [{"start": 0.0, "end": 0.0, "text": text}]


def analyze_single_source(source: str, workdir: str, duration_type: str, clip_count: int, language: str | None, source_index: int) -> dict:
    local_path = download_input(source, workdir, f"source-{source_index}.mp4")
    total_sec = probe_duration(local_path)
    scenes = scene_changes(local_path)
    energy = audio_energy_samples(local_path, total_sec) if has_audio(local_path) else []
    segments = []
    transcript_text = ""
    try:
        audio_path = extract_audio_for_transcript(local_path, workdir)
        transcript = openai_transcribe(audio_path, language)
        segments = normalize_asr_segments(transcript)
        transcript_text = str(transcript.get("text", "")).strip()
    except Exception:
        transcript_text = ""
        segments = []
    candidates = build_window_candidates(total_sec, target_seconds(duration_type), clip_count, scenes, energy, segments, source_index)
    return {
        "source_index": source_index,
        "source_path": local_path,
        "duration": total_sec,
        "transcript": transcript_text,
        "scenes": scenes,
        "energy": energy,
        "segments": segments,
        "candidates": candidates,
    }


def render_clip(src: str, start: float, duration: float, aspect_ratio: str, output_path: str) -> None:
    width, height = target_size(aspect_ratio)
    vf = ",".join([
        f"scale={width}:{height}:force_original_aspect_ratio=decrease",
        f"pad={width}:{height}:(ow-iw)/2:(oh-ih)/2",
        "setsar=1",
        "fps=30",
    ])
    args = [
        "-y", "-loglevel", "error",
        "-ss", str(start),
        "-i", src,
        "-t", str(max(1.0, duration)),
        "-map", "0:v:0",
        "-map", "0:a:0?",
        "-vf", vf,
        "-c:v", "libx264",
        "-pix_fmt", "yuv420p",
        "-c:a", "aac",
        "-ar", "44100",
        "-ac", "2",
        "-movflags", "+faststart",
        output_path,
    ]
    code, stderr = run_ffmpeg(args)
    if code != 0 or not os.path.exists(output_path):
        raise RuntimeError(f"render clip failed: {stderr[-300:]}")


def transition_sequence(style: str, count: int) -> list[str]:
    if style == "slide":
        base = ["smoothleft", "smoothright", "smoothup", "smoothdown"]
    elif style == "camera":
        base = ["smoothup", "smoothleft", "smoothdown", "smoothright"]
    else:
        base = ["fade", "fadeblack", "fade", "fadeblack"]
    return [base[idx % len(base)] for idx in range(max(0, count))]


def concat_clips(
    parts: list[str],
    output_path: str,
    duration: int,
    transition_sec: float = 0.24,
    transition_style: str = "classic",
) -> None:
    final_path = output_path
    if len(parts) > 1:
        final_path = os.path.join(os.path.dirname(output_path), f"concat-{uuid.uuid4().hex}.mp4")
    if len(parts) == 1:
        code, stderr = run_ffmpeg([
            "-y", "-loglevel", "error",
            "-i", parts[0],
            "-t", str(duration),
            "-c:v", "libx264",
            "-pix_fmt", "yuv420p",
            "-c:a", "aac",
            "-movflags", "+faststart",
            final_path,
        ])
        if code != 0 or not os.path.exists(final_path):
            raise RuntimeError(f"single clip finalize failed: {stderr[-300:]}")
    else:
        durations = [probe_duration(part) for part in parts]
        actual_transition = max(0.12, min(transition_sec, min(durations) * 0.16))
        args = ["-y", "-loglevel", "error"]
        for part in parts:
            args.extend(["-i", part])

        filter_parts = []
        transitions = transition_sequence(transition_style, len(parts) - 1)
        for idx in range(len(parts)):
            fade_in = min(0.08, max(0.03, durations[idx] * 0.025))
            fade_out = min(0.08, max(0.03, durations[idx] * 0.025))
            fade_out_start = max(0.0, durations[idx] - fade_out)
            filter_parts.append(
                f"[{idx}:v]settb=AVTB,format=yuv420p,"
                f"fade=t=in:st=0:d={fade_in:.3f},"
                f"fade=t=out:st={fade_out_start:.3f}:d={fade_out:.3f}[v{idx}]"
            )
            filter_parts.append(
                f"[{idx}:a]aresample=async=1:first_pts=0,"
                f"afade=t=in:st=0:d={fade_in:.3f},"
                f"afade=t=out:st={fade_out_start:.3f}:d={fade_out:.3f}[a{idx}]"
            )

        running = durations[0]
        current_v = "v0"
        current_a = "a0"
        for idx in range(1, len(parts)):
            offset = max(0.0, running - actual_transition)
            next_v = f"vx{idx}"
            next_a = f"ax{idx}"
            transition_name = transitions[idx - 1] if idx - 1 < len(transitions) else "fade"
            filter_parts.append(
                f"[{current_v}][v{idx}]xfade=transition={transition_name}:duration={actual_transition:.3f}:offset={offset:.3f}[{next_v}]"
            )
            filter_parts.append(
                f"[{current_a}][a{idx}]acrossfade=d={actual_transition:.3f}:c1=qsin:c2=qsin[{next_a}]"
            )
            current_v = next_v
            current_a = next_a
            running = running + durations[idx] - actual_transition

        filter_parts.append(f"[{current_v}]setpts=PTS-STARTPTS[vout]")
        filter_parts.append(f"[{current_a}]asetpts=PTS-STARTPTS[aout]")
        code, stderr = run_ffmpeg(args + [
            "-filter_complex", ";".join(filter_parts),
            "-map", "[vout]",
            "-map", "[aout]",
            "-c:v", "libx264",
            "-pix_fmt", "yuv420p",
            "-c:a", "aac",
            "-movflags", "+faststart",
            final_path,
        ])
        if code != 0 or not os.path.exists(final_path):
            raise RuntimeError(f"concat with transitions failed: {stderr[-300:]}")
    actual_duration = probe_duration(final_path)
    if actual_duration > duration + 0.2:
        code, stderr = run_ffmpeg([
            "-y", "-loglevel", "error",
            "-i", final_path,
            "-t", str(duration),
            "-c:v", "libx264",
            "-pix_fmt", "yuv420p",
            "-c:a", "aac",
            "-movflags", "+faststart",
            output_path,
        ])
        if code != 0 or not os.path.exists(output_path):
            raise RuntimeError(f"concat trim failed: {stderr[-300:]}")
        if final_path != output_path:
            try:
                os.remove(final_path)
            except OSError:
                pass
        return
    if final_path != output_path:
        shutil.move(final_path, output_path)


def choose_candidates(mode: str, candidates: list[dict], clip_count: int, duration_type: str, title: str, prompt: str) -> list[dict]:
    llm = []
    try:
        llm = openai_select_candidates(mode, candidates, clip_count, duration_type, title, prompt)
    except Exception:
        llm = []
    chosen = []
    used = set()
    for item in llm:
        idx = item.get("index")
        if not isinstance(idx, int):
            continue
        if idx < 0 or idx >= len(candidates) or idx in used:
            continue
        candidate = dict(candidates[idx])
        candidate["llm_score"] = float(item.get("score", candidate["score"]) or candidate["score"])
        candidate["reason"] = str(item.get("reason", "")).strip()
        chosen.append(candidate)
        used.add(idx)
        if len(chosen) >= clip_count:
            break
    if len(chosen) < clip_count:
        for idx, candidate in enumerate(candidates):
            if idx in used:
                continue
            chosen.append(dict(candidate))
            used.add(idx)
            if len(chosen) >= clip_count:
                break
    return chosen[:clip_count]


def build_long_snippet_candidates(analysis: dict, target_sec: int) -> list[dict]:
    snippet_sec = 10 if target_sec >= 180 else 6.8 if target_sec >= 60 else 6.2
    dense_candidates = build_window_candidates(
        analysis["duration"],
        max(3, math.ceil(snippet_sec)),
        max(12, math.ceil(analysis["duration"] / max(1.0, snippet_sec))),
        analysis.get("scenes", []),
        analysis.get("energy", []),
        analysis["segments"],
        analysis["source_index"],
    )
    snippets = []
    for candidate in dense_candidates:
        snippet = dict(candidate)
        aligned_start, aligned_end = align_window_to_segments(
            snippet["start"],
            snippet_sec,
            analysis["duration"],
            analysis["segments"],
        )
        aligned_start, aligned_end, transcript = extend_window_to_complete_idea(
            aligned_start,
            aligned_end,
            analysis["duration"],
            analysis["segments"],
        )
        duration = round(aligned_end - aligned_start, 2)
        if duration < 4.2:
            continue
        transcript = transcript or snippet.get("transcript", "")
        snippet["start"] = aligned_start
        snippet["end"] = aligned_end
        snippet["duration"] = duration
        snippet["transcript"] = transcript
        snippet["boundary_score"] = max(float(snippet.get("boundary_score", 0.0)), punctuation_bonus(transcript))
        snippet["score"] = float(snippet["score"]) + float(snippet.get("boundary_score", 0.0)) * 0.9
        if has_complete_idea(transcript):
            snippet["score"] += 0.8
        snippets.append(snippet)
    snippets.sort(key=lambda item: (-item["score"], item["start"]))
    return snippets


def group_effective_duration(group: list[dict], transition_sec: float = 0.32) -> float:
    if not group:
        return 0.0
    return max(0.0, sum(float(item.get("duration", 0.0)) for item in group) - max(0, len(group) - 1) * transition_sec)


def same_snippet(a: dict, b: dict) -> bool:
    return (
        a.get("source_index") == b.get("source_index")
        and abs(float(a.get("start", 0.0)) - float(b.get("start", 0.0))) < 0.05
        and abs(float(a.get("end", 0.0)) - float(b.get("end", 0.0))) < 0.05
    )


def too_similar_snippet(a: dict, b: dict) -> bool:
    if a.get("source_index") != b.get("source_index"):
        return False
    duration = max(float(a.get("duration", 0.0)), float(b.get("duration", 0.0)), 0.0)
    min_gap = max(2.8, duration * 1.18)
    return abs(float(a.get("start", 0.0)) - float(b.get("start", 0.0))) < min_gap


def snippet_timeline_gap(a: dict, b: dict) -> float:
    if a.get("source_index") != b.get("source_index"):
        return float("inf")
    a_start = float(a.get("start", 0.0))
    a_end = float(a.get("end", 0.0))
    b_start = float(b.get("start", 0.0))
    b_end = float(b.get("end", 0.0))
    if b_start >= a_end:
        return b_start - a_end
    if a_start >= b_end:
        return a_start - b_end
    return -min(a_end, b_end) + max(a_start, b_start)


def too_continuous_snippet(a: dict, b: dict) -> bool:
    if a.get("source_index") != b.get("source_index"):
        return False
    gap = snippet_timeline_gap(a, b)
    duration = max(float(a.get("duration", 0.0)), float(b.get("duration", 0.0)), 0.0)
    min_jump = max(2.2, duration * 0.42)
    midpoint_a = (float(a.get("start", 0.0)) + float(a.get("end", 0.0))) / 2.0
    midpoint_b = (float(b.get("start", 0.0)) + float(b.get("end", 0.0))) / 2.0
    return gap < min_jump or abs(midpoint_a - midpoint_b) < max(4.2, duration * 1.15)


def snippet_identity(snippet: dict) -> tuple[int, int, int]:
    return (
        int(snippet.get("source_index", 0) or 0),
        int(round(float(snippet.get("start", 0.0)) * 100)),
        int(round(float(snippet.get("end", 0.0)) * 100)),
    )


def snippets_overlap(a: dict, b: dict, tolerance: float = 0.8) -> bool:
    if a.get("source_index") != b.get("source_index"):
        return False
    return max(float(a.get("start", 0.0)), float(b.get("start", 0.0))) < min(
        float(a.get("end", 0.0)),
        float(b.get("end", 0.0)),
    ) - tolerance


def select_distinct_snippets(snippets: list[dict], max_count: int) -> list[dict]:
    selected = []
    ranked = sorted(snippets, key=lambda item: (-float(item.get("score", 0.0)), float(item.get("start", 0.0))))
    for snippet in ranked:
        if any(
            snippets_overlap(existing, snippet)
            or too_similar_snippet(existing, snippet)
            or too_continuous_snippet(existing, snippet)
            for existing in selected
        ):
            continue
        selected.append(dict(snippet))
        if len(selected) >= max_count:
            break
    selected.sort(key=lambda item: float(item.get("start", 0.0)))
    return selected


def group_long_snippets_for_clips(snippets: list[dict], clip_count: int, target_sec: int) -> list[list[dict]]:
    snippet_sec = 10 if target_sec >= 180 else 5.5 if target_sec >= 60 else 4.5
    need_per_clip = max(1, math.ceil(target_sec / snippet_sec))
    groups = []
    if not snippets:
        return groups
    ranked = sorted(snippets, key=lambda item: (-float(item.get("score", 0.0)), float(item.get("start", 0.0))))
    used = set()
    for _ in range(clip_count):
        group = []
        for snippet in ranked:
            key = snippet_identity(snippet)
            if key in used:
                continue
            if any(
                snippets_overlap(existing, snippet)
                or too_similar_snippet(existing, snippet)
                or too_continuous_snippet(existing, snippet)
                for existing in group
            ):
                continue
            group.append(dict(snippet))
            if len(group) >= need_per_clip and group_effective_duration(group) >= target_sec * 0.88:
                break
        if not group:
            break
        group.sort(key=lambda item: item["start"])
        groups.append(group)
        for snippet in group:
            used.add(snippet_identity(snippet))
    return groups


def validate_review_groups(groups: list[list[int]], snippets: list[dict], clip_count: int, target_sec: int) -> list[list[dict]]:
    out = []
    used = set()
    for group_indexes in groups[:clip_count]:
        group = []
        for idx in group_indexes:
            if idx < 0 or idx >= len(snippets) or idx in used:
                continue
            snippet = snippets[idx]
            if any(
                snippets_overlap(existing, snippet)
                or too_similar_snippet(existing, snippet)
                or too_continuous_snippet(existing, snippet)
                for existing in group
            ):
                continue
            group.append(dict(snippet))
            used.add(idx)
        if group and group_effective_duration(group) >= target_sec * 0.84:
            out.append(group)
    return out


def merge_group_plans(
    preferred_groups: list[list[dict]],
    fallback_groups: list[list[dict]],
    clip_count: int,
    target_sec: int,
) -> list[list[dict]]:
    chosen: list[list[dict]] = []
    used = set()
    for source_groups in (preferred_groups, fallback_groups):
        for raw_group in source_groups:
            group = []
            for snippet in raw_group:
                key = snippet_identity(snippet)
                if key in used:
                    continue
                if any(
                    snippets_overlap(existing, snippet)
                    or too_similar_snippet(existing, snippet)
                    or too_continuous_snippet(existing, snippet)
                    for existing in group
                ):
                    continue
                group.append(dict(snippet))
            if group_effective_duration(group) < target_sec * 0.84:
                continue
            chosen.append(group)
            for snippet in group:
                used.add(snippet_identity(snippet))
            if len(chosen) >= clip_count:
                return chosen[:clip_count]
    return chosen[:clip_count]


def run_long_mode(spec: dict, workdir: str) -> dict:
    target_sec = target_seconds(spec["duration_type"])
    snippet_sec = 10 if target_sec >= 180 else 5.5 if target_sec >= 60 else 4.5
    transition_style = str(spec.get("transition_style", "classic") or "classic")
    source = spec["inputs"][0]
    emit_progress("analyzing", 12, "正在解析视频与语音内容")
    analysis = analyze_single_source(
        source,
        workdir,
        spec["duration_type"],
        max(6, int(spec["clip_count"]) * 4),
        spec.get("language"),
        0,
    )
    emit_progress("screenwriting", 28, "AI 编剧正在规划钩子、卖点与收尾")
    storyboard = {}
    try:
        storyboard = openai_build_storyboard(
            "long",
            spec.get("title", ""),
            spec.get("prompt", ""),
            analysis.get("transcript", ""),
            target_sec,
            int(spec["clip_count"]),
        )
    except Exception:
        storyboard = {}
    emit_progress("screenwriting", 34, "AI 编剧已生成脚本框架，准备匹配镜头", storyboard=storyboard_summary(storyboard))
    snippets = build_long_snippet_candidates(analysis, target_sec)
    snippets = apply_storyboard_boost(snippets, storyboard)
    emit_progress("selecting", 42, "正在筛选高光片段并规划镜头顺序")
    selected = snippets or analysis["candidates"]
    llm_ranked = choose_candidates(
        "long",
        selected,
        max(int(spec["clip_count"]) * math.ceil(target_sec / snippet_sec) * 2, int(spec["clip_count"]) * 3),
        spec["duration_type"],
        spec.get("title", ""),
        spec.get("prompt", ""),
    )
    llm_map = {snippet_identity(item): item for item in llm_ranked}
    scored = []
    for item in selected:
        merged = dict(item)
        llm_item = llm_map.get(snippet_identity(item))
        if llm_item:
            merged["llm_score"] = float(llm_item.get("llm_score", llm_item.get("score", merged.get("score", 0.0))))
            if llm_item.get("reason"):
                merged["reason"] = llm_item.get("reason")
        scored.append(merged)
    reviewed_groups = []
    try:
        emit_progress("reviewing", 56, "AI 审片正在检查衔接与转场节奏")
        reviewed = openai_review_story_cuts(scored, int(spec["clip_count"]), target_sec, spec.get("title", ""), spec.get("prompt", ""), storyboard)
        reviewed_groups = validate_review_groups(reviewed, scored, int(spec["clip_count"]), target_sec)
    except Exception:
        reviewed_groups = []
    fallback_groups = group_long_snippets_for_clips(scored, int(spec["clip_count"]) * 2, target_sec)
    groups = merge_group_plans(reviewed_groups, fallback_groups, int(spec["clip_count"]), target_sec)
    if not groups:
        raise RuntimeError("not enough distinct highlight material to build the requested clips")
    rendered = []
    for idx, group in enumerate(groups, start=1):
        emit_progress("rendering", 64 + min(20, idx * 8), f"正在渲染第 {idx} 条视频")
        part_paths = []
        total_score = 0.0
        reasons = []
        for part_index, candidate in enumerate(group, start=1):
            part_path = os.path.join(workdir, f"long-highlight-{idx}-{part_index}.mp4")
            render_clip(
                analysis["source_path"],
                candidate["start"],
                candidate.get("duration", candidate["end"] - candidate["start"]),
                spec["aspect_ratio"],
                part_path,
            )
            part_paths.append(part_path)
            total_score += float(candidate.get("llm_score", candidate["score"]))
            if candidate.get("reason"):
                reasons.append(str(candidate.get("reason")))
        output_path = os.path.join(workdir, f"long-highlight-{idx}.mp4")
        concat_clips(part_paths, output_path, target_sec, transition_style=transition_style)
        rendered.append({
            "title": f"{spec.get('title') or '本地高光'} {idx}",
            "score": round(total_score / max(1, len(group)), 2),
            "reason": " / ".join(reasons)[:240],
            "source_index": 0,
            "start": group[0]["start"],
            "end": group[-1]["end"],
            "duration_seconds": round(min(target_sec, group_effective_duration(group)), 2),
            "output_path": output_path,
        })
    return {"clips": rendered, "storyboard": storyboard}


def build_multi_snippet_candidates(analysis_rows: list[dict], target_sec: int) -> list[dict]:
    snippet_sec = 6 if target_sec >= 180 else 4.5 if target_sec >= 60 else 3.5
    snippets = []
    for row in analysis_rows:
        source_index = row["source_index"]
        dense_candidates = build_window_candidates(
            row["duration"],
            max(3, math.ceil(snippet_sec)),
            max(18, math.ceil(row["duration"] / max(1.0, snippet_sec))),
            row.get("scenes", []),
            row.get("energy", []),
            row["segments"],
            source_index,
        )
        for candidate in dense_candidates:
            snippet = dict(candidate)
            aligned_start, aligned_end = align_window_to_segments(
                snippet["start"],
                snippet_sec,
                row["duration"],
                row["segments"],
            )
            duration = round(aligned_end - aligned_start, 2)
            if duration < 2.0:
                continue
            transcript = transcript_for_window(row["segments"], aligned_start, aligned_end) or snippet.get("transcript", "")
            snippet["start"] = aligned_start
            snippet["end"] = aligned_end
            snippet["duration"] = duration
            snippet["transcript"] = transcript
            snippet["boundary_score"] = max(float(snippet.get("boundary_score", 0.0)), punctuation_bonus(transcript))
            snippet["score"] = float(snippet["score"]) + float(snippet.get("boundary_score", 0.0)) * 0.8
            snippets.append(snippet)
    snippets.sort(key=lambda item: (-item["score"], item["source_index"], item["start"]))
    return snippets


def group_snippets_for_clips(snippets: list[dict], clip_count: int, target_sec: int) -> list[list[dict]]:
    snippet_sec = 6 if target_sec >= 180 else 4.5 if target_sec >= 60 else 3.5
    need_per_clip = max(1, math.ceil(target_sec / snippet_sec))
    groups = []
    if not snippets:
        return groups
    ranked = [dict(item) for item in snippets]
    used = set()
    for _ in range(clip_count):
        group = []
        used_sources = set()
        for snippet in ranked:
            key = snippet_identity(snippet)
            if key in used:
                continue
            if any(
                same_snippet(existing, snippet)
                or too_similar_snippet(existing, snippet)
                or too_continuous_snippet(existing, snippet)
                for existing in group
            ):
                continue
            if group and group[-1]["source_index"] == snippet["source_index"] and len(used_sources) > 1:
                continue
            group.append(snippet)
            used_sources.add(snippet["source_index"])
            if len(group) >= need_per_clip and group_effective_duration(group) >= target_sec * 0.88:
                break
        if not group:
            break
        groups.append(group[:need_per_clip])
        for snippet in group:
            used.add(snippet_identity(snippet))
    return groups


def run_multi_mode(spec: dict, workdir: str) -> dict:
    target_sec = target_seconds(spec["duration_type"])
    snippet_sec = 6 if target_sec >= 180 else 4.5 if target_sec >= 60 else 3.5
    transition_style = str(spec.get("transition_style", "classic") or "classic")
    emit_progress("analyzing", 12, "正在解析多个视频素材")
    with concurrent.futures.ThreadPoolExecutor(max_workers=min(4, len(spec["inputs"]))) as executor:
        futures = [
            executor.submit(
                analyze_single_source,
                source,
                workdir,
                spec["duration_type"],
                max(6, int(spec["clip_count"]) * 4),
                spec.get("language"),
                idx,
            )
            for idx, source in enumerate(spec["inputs"])
        ]
        analysis_rows = [f.result() for f in futures]
    snippets = build_multi_snippet_candidates(analysis_rows, target_sec)
    emit_progress("screenwriting", 26, "AI 编剧正在规划混剪节奏")
    storyboard = {}
    try:
        transcript = " ".join(str(row.get("transcript", "")) for row in analysis_rows if row.get("transcript"))
        storyboard = openai_build_storyboard(
            "multi",
            spec.get("title", ""),
            spec.get("prompt", ""),
            transcript,
            target_sec,
            int(spec["clip_count"]),
        )
    except Exception:
        storyboard = {}
    emit_progress("screenwriting", 32, "AI 编剧已生成混剪脚本框架", storyboard=storyboard_summary(storyboard))
    snippets = apply_storyboard_boost(snippets, storyboard)
    emit_progress("selecting", 40, "正在筛选多素材高光片段")
    selected = choose_candidates(
        "multi",
        snippets,
        max(int(spec["clip_count"]) * math.ceil(target_sec / snippet_sec) * 2, int(spec["clip_count"]) * 3),
        spec["duration_type"],
        spec.get("title", ""),
        spec.get("prompt", ""),
    )
    reviewed_groups = []
    try:
        emit_progress("reviewing", 54, "AI 审片正在检查混剪顺序与衔接")
        reviewed = openai_review_story_cuts(selected, int(spec["clip_count"]), target_sec, spec.get("title", ""), spec.get("prompt", ""), storyboard)
        reviewed_groups = validate_review_groups(reviewed, selected, int(spec["clip_count"]), target_sec)
    except Exception:
        reviewed_groups = []
    fallback_groups = group_snippets_for_clips(selected, int(spec["clip_count"]) * 2, target_sec)
    groups = merge_group_plans(reviewed_groups, fallback_groups, int(spec["clip_count"]), target_sec)
    if not groups:
        raise RuntimeError("not enough distinct remix material to build the requested clips")
    rendered = []
    for clip_index, group in enumerate(groups, start=1):
        emit_progress("rendering", 62 + min(20, clip_index * 8), f"正在渲染第 {clip_index} 条视频")
        part_paths = []
        for part_index, snippet in enumerate(group, start=1):
            source_path = analysis_rows[snippet["source_index"]]["source_path"]
            part_path = os.path.join(workdir, f"multi-{clip_index}-{part_index}.mp4")
            render_clip(source_path, snippet["start"], snippet["duration"], spec["aspect_ratio"], part_path)
            part_paths.append(part_path)
        output_path = os.path.join(workdir, f"multi-final-{clip_index}.mp4")
        concat_clips(part_paths, output_path, target_sec, transition_style=transition_style)
        rendered.append({
            "title": f"{spec.get('title') or '多短视频混剪'} {clip_index}",
            "score": round(sum(float(item.get("llm_score", item["score"])) for item in group) / max(1, len(group)), 2),
            "reason": " / ".join(item.get("reason", "") for item in group if item.get("reason"))[:240],
            "source_index": -1,
            "start": 0,
            "end": target_sec,
            "duration_seconds": round(min(target_sec, group_effective_duration(group)), 2),
            "output_path": output_path,
        })
    return {"clips": rendered, "storyboard": storyboard}


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--spec", required=True)
    args = parser.parse_args()
    with open(args.spec, "r", encoding="utf-8") as f:
        spec = json.load(f)
    workdir = tempfile.mkdtemp(prefix="local-clip-pipeline-")
    try:
        emit_progress("queued", 4, "任务已开始，准备处理视频")
        mode = spec.get("mode", "long")
        if mode == "multi":
            result = run_multi_mode(spec, workdir)
        else:
            result = run_long_mode(spec, workdir)
        emit_progress("uploading", 90, "正在上传生成结果")
        emit_event({"type": "result", "ok": True, **result, "phase": "completed", "progress": 100, "message": "视频生成完成"})
        return 0
    except Exception as err:
        emit_event({"type": "result", "ok": False, "error": str(err), "phase": CURRENT_STAGE["phase"], "progress": CURRENT_STAGE["progress"], "message": CURRENT_STAGE["message"]})
        return 1


if __name__ == "__main__":
    sys.exit(main())
