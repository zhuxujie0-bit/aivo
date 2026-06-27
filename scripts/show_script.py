#!/usr/bin/env python3
"""
Show what the script LLM ("ChatGPT") actually produced for a video.

Runs /api/video-storyboard against the dev server and pretty-prints the full
output: every shot field (both tracks — avatar dialogue + video prompt), the
best-of-N candidates, and the judge's scoring/picks. Read-only, free (LLM only).

Examples
--------
    # default = the hotel-promo genre with sample labels
    python3 scripts/show_script.py

    # your own brief + space labels
    python3 scripts/show_script.py "宁波某五星江景酒店，主打商务与亲子" --labels 大堂,客房,餐厅,宴会厅,泳池

    # see ALL candidates the model generated (not just the chosen one)
    python3 scripts/show_script.py --all

    # raw JSON dump
    python3 scripts/show_script.py --json

    # a different genre / longer video
    python3 scripts/show_script.py "玫瑰精华液种草" --genre 电商种草 --duration 30 --candidates 3
"""
import argparse, json, os, sys
import requests

C = {"dim": "\033[2m", "b": "\033[1m", "host": "\033[36m", "space": "\033[33m",
     "hook": "\033[35m", "ok": "\033[32m", "r": "\033[0m", "hl": "\033[95m"}


def sse_result(base, body, timeout=240):
    """POST the SSE storyboard endpoint and return the final batch (or raise)."""
    r = requests.post(base + "/api/video-storyboard", json=body,
                      cookies={"szyqai_auth": "valid"}, timeout=timeout)
    r.encoding = "utf-8"  # event-stream defaults to latin-1 → mangles Chinese
    if r.status_code != 200:
        sys.exit(f"HTTP {r.status_code}: {r.text[:300]}")
    result = err = None
    for line in r.text.splitlines():
        if not line.startswith("data:"):
            continue
        try:
            ev = json.loads(line[5:].strip())
        except Exception:
            continue
        if ev.get("type") == "result":
            result = ev.get("batch")
        elif ev.get("type") == "error":
            err = ev.get("error")
    if err:
        sys.exit(f"LLM error: {err}")
    if not result:
        sys.exit("No result returned (check the LLM key / dev server logs).")
    return result


def print_storyboard(sb, title):
    print(f"\n{C['b']}{title}{C['r']}  "
          f"{C['hook']}钩子:{sb.get('hook', '')}  ·  调性:{sb.get('tone', '')}{C['r']}")
    for s in sb.get("shots", []):
        kind = s.get("kind") or "?"
        col = C["host"] if kind == "host" else C["space"]
        anchor = f"  [{s.get('anchorHint')}]" if s.get("anchorHint") else ""
        print(f"  {col}#{s.get('index'):<2} {kind:5}{C['r']} "
              f"{C['dim']}{s.get('durationS','?')}s · 运镜:{s.get('camera','')} · 场景:{s.get('scene','')}{anchor}{C['r']}")
        if (s.get("dialogue") or "").strip():
            print(f"       {C['hl']}🎙 口播(Track B):{C['r']} {s['dialogue']}")
        if (s.get("firstFramePrompt") or "").strip():
            print(f"       {C['dim']}🎬 视频提示词(Track A):{s['firstFramePrompt']}{C['r']}")
        if (s.get("caption") or "").strip():
            print(f"       {C['dim']}字幕:{s['caption']}{C['r']}")


def main():
    ap = argparse.ArgumentParser(description="Show the LLM's video script output")
    ap.add_argument("brief", nargs="?", default="宁波某五星江景酒店，主打高端商务与亲子度假，宴会厅可办婚礼，餐厅有米其林主厨。",
                    help="the business brief")
    ap.add_argument("--labels", default="大堂,客房,餐厅,宴会厅",
                    help="comma-separated space/asset labels (hotel-promo)")
    ap.add_argument("--genre", default="数字人宣传片", help='genre id (e.g. 数字人宣传片 / 品牌宣传片 / 电商种草)')
    ap.add_argument("--subject", default=None, help="subject (defaults to the brief)")
    ap.add_argument("--duration", type=int, default=45)
    ap.add_argument("--candidates", type=int, default=2, help="best-of-N count")
    ap.add_argument("--pick", type=int, default=1)
    ap.add_argument("--all", action="store_true", help="show every candidate, not just the chosen one(s)")
    ap.add_argument("--json", action="store_true", help="dump the raw JSON result")
    ap.add_argument("--base", default=os.environ.get("BASE", "http://localhost:3001"))
    a = ap.parse_args()

    labels = [x.strip() for x in a.labels.split(",") if x.strip()]
    body = {"brief": a.brief, "subject": a.subject or a.brief, "assetLabels": labels,
            "genreId": a.genre, "presenter": "digital-host", "durationS": a.duration,
            "language": "中文", "candidates": a.candidates, "pick": a.pick}

    print(f"{C['dim']}→ {a.base} · genre={a.genre} · {a.duration}s · best-of-{a.candidates} · labels={labels}{C['r']}")
    print(f"{C['dim']}  brief: {a.brief}{C['r']}")
    print(f"{C['dim']}  generating… (LLM, ~10-20s){C['r']}")
    batch = sse_result(a.base, body)

    if a.json:
        print(json.dumps(batch, ensure_ascii=False, indent=2))
        return

    top = batch.get("top") or []
    cands = batch.get("candidates") or []
    judge = batch.get("judge")

    print(f"\n{C['ok']}══ 选用脚本（{len(top)}）══{C['r']}")
    for i, sb in enumerate(top):
        print_storyboard(sb, f"★ 选用 {i + 1}")

    if judge:
        print(f"\n{C['b']}══ 评委打分 ══{C['r']}")
        for rv in (judge.get("reviews") or []):
            print(f"  {C['dim']}候选{rv.get('cand')}: 总分{rv.get('total')}  {rv.get('comment','')}{C['r']}")
        if judge.get("why"):
            print(f"  {C['hook']}选优理由:{judge['why']}{C['r']}")

    if a.all:
        print(f"\n{C['b']}══ 全部候选（best-of-{len(cands)}，模型实际产出的每一版）══{C['r']}")
        for i, c in enumerate(cands):
            print_storyboard(c.get("storyboard", {}), f"候选 {i + 1}「{c.get('angle','')}」")

    print(f"\n{C['dim']}（--all 看全部候选 · --json 看原始 JSON · --help 看用法）{C['r']}")


if __name__ == "__main__":
    main()
