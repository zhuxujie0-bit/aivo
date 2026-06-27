#!/usr/bin/env python3
"""
Hotel/Space Cinematic Promo — workflow test harness (drives the running dev server over HTTP).

The codebase is TypeScript, so this exercises the pipeline via the API, not by importing it.
Stages A and B are FREE (no video credits). C/D are paid and only run with --live.

Usage:
    python3 scripts/test_hotel_promo.py            # A (script structure) + B (dry-run), free
    python3 scripts/test_hotel_promo.py --live     # also C/D (spends credits)
    BASE=http://localhost:3001 python3 scripts/test_hotel_promo.py
"""
import json, os, sys, time
import requests

BASE = os.environ.get("BASE", "http://localhost:3001")
COOKIES = {"szyqai_auth": "valid"}
GENRE_ID = "数字人宣传片"
LABELS = ["大堂", "客房", "餐厅", "宴会厅"]
BRIEF = "宁波某五星江景酒店，主打高端商务与亲子度假，宴会厅可办婚礼，餐厅有米其林主厨。做一支数字人主持的宣传片。"

GREEN, RED, DIM, RESET = "\033[32m", "\033[31m", "\033[2m", "\033[0m"
def ok(m): print(f"{GREEN}  PASS{RESET} {m}")
def fail(m): print(f"{RED}  FAIL{RESET} {m}"); FAILURES.append(m)
FAILURES = []

def sse_post(path, body, timeout=240):
    """POST and return the list of parsed `data:` JSON events from an SSE stream.

    Reads the full body then splits — avoids requests' iter_lines mis-splitting
    multi-byte UTF-8 across chunk boundaries (which mangles large Chinese events).
    """
    r = requests.post(BASE + path, json=body, cookies=COOKIES, timeout=timeout)
    r.encoding = "utf-8"  # requests defaults text/event-stream to latin-1 → mangles Chinese
    if r.status_code != 200:
        return r.status_code, [{"_http": r.status_code, "_body": r.text[:400]}]
    events = []
    for raw in r.text.splitlines():
        if raw.startswith("data:"):
            try:
                events.append(json.loads(raw[5:].strip()))
            except Exception:
                pass
    return 200, events


def stage_a():
    print(f"\n=== Stage A — script structure (free) — genre {GENRE_ID} ===")
    code, events = sse_post("/api/video-storyboard", {
        "brief": BRIEF, "subject": "宁波江景五星酒店", "assetLabels": LABELS,
        "genreId": GENRE_ID, "presenter": "digital-host", "durationS": 45,
        "language": "中文", "candidates": 2, "pick": 1,
    })
    if code != 200:
        fail(f"video-storyboard HTTP {code}: {events}"); return None
    result = next((e for e in events if e.get("type") == "result"), None)
    err = next((e for e in events if e.get("type") == "error"), None)
    if err:
        fail(f"storyboard error: {err.get('error')}"); return None
    if not result:
        fail("no result event"); return None
    top = (result.get("batch") or {}).get("top") or []
    if not top:
        fail("batch.top empty"); return None
    shots = top[0].get("shots") or []
    print(f"{DIM}  {len(shots)} shots:{RESET}")
    for s in shots:
        k = s.get("kind") or "?"
        line = s.get("dialogue") if k == "host" else f"[{s.get('anchorHint')}] {s.get('camera','')}"
        print(f"{DIM}    #{s.get('index')} {k:5} {str(line)[:70]}{RESET}")
    # assertions
    kinds = [s.get("kind") for s in shots]
    (ok if all(k in ("host", "space") for k in kinds) else fail)("every shot has kind host|space")
    (ok if kinds and kinds[0] == "host" else fail)("first shot is host")
    (ok if kinds and kinds[-1] == "host" else fail)("last shot is host")
    (ok if any(k == "host" for k in kinds) and any(k == "space" for k in kinds) else fail)("has both host and space shots")
    # no two adjacent host shots without a space, and hosts are silent? hosts must have dialogue, spaces must not
    host_ok = all((s.get("dialogue") or "").strip() for s in shots if s.get("kind") == "host")
    (ok if host_ok else fail)("every host shot has a dialogue line")
    space_silent = all(not (s.get("dialogue") or "").strip() for s in shots if s.get("kind") == "space")
    (ok if space_silent else fail)("every space shot has empty dialogue (silent b-roll)")
    anchors = [s.get("anchorHint") for s in shots if s.get("kind") == "space"]
    matched = [a for a in anchors if any(lbl in str(a) or str(a) in lbl for lbl in LABELS)]
    (ok if anchors and len(matched) == len(anchors) else fail)(f"all space anchorHints match a label ({len(matched)}/{len(anchors)})")
    used = {lbl for lbl in LABELS if any(lbl in str(a) or str(a) in lbl for a in anchors)}
    (ok if len(used) >= max(1, len(LABELS) - 1) else fail)(f"most labels used ({len(used)}/{len(LABELS)})")
    return shots


def stage_b(shots):
    print("\n=== Stage B — orchestration dry-run (free) ===")
    if not shots:
        print(f"{DIM}  skipped (no shots from A){RESET}"); return
    # assign a fake frameUrl per space shot (dry-run doesn't fetch them)
    imgs = ["https://example.com/space1.jpg", "https://example.com/space2.jpg",
            "https://example.com/space3.jpg", "https://example.com/space4.jpg"]
    payload_shots, si = [], 0
    for s in shots:
        item = {"index": s["index"], "kind": s.get("kind"), "dialogue": s.get("dialogue"),
                "camera": s.get("camera"), "scene": s.get("scene"), "durationS": s.get("durationS")}
        if s.get("kind") == "space":
            item["frameUrl"] = imgs[si % len(imgs)]; si += 1
        payload_shots.append(item)
    code, events = sse_post("/api/hotel-promo/generate", {
        "ratio": "16:9", "avatarUrl": "https://fal.media/files/fake-host.jpg",
        "voiceId": "test-voice", "dryRun": True, "shots": payload_shots,
    })
    if code != 200:
        body = events[0] if events else {}
        if "isArkEnabled" in str(body) or "ARK" in str(body) or code == 400:
            print(f"{DIM}  dry-run returned {code} — likely ARK_VIDEO_ENABLED not set locally. "
                  f"Re-run dev with ARK_VIDEO_ENABLED=true to exercise this. Body: {body}{RESET}")
        fail(f"hotel-promo dry-run HTTP {code}: {body}"); return
    done = next((e for e in events if e.get("event") == "done"), None)
    plans = [e for e in events if e.get("event") == "plan"]
    (ok if done and done.get("dryRun") else fail)("dry-run completed without charging")
    (ok if plans else fail)(f"emitted per-shot plans ({len(plans)})")
    (ok if done and isinstance(done.get("cost"), (int, float)) else fail)(f"computed a cost ({done.get('cost') if done else '?'})")
    print(f"{DIM}  cost={done.get('cost') if done else '?'} nHost={done.get('nHost') if done else '?'} "
          f"nSpace={done.get('nSpace') if done else '?'}{RESET}")


def main():
    print(f"Target: {BASE}  (Stages A+B are free; C/D paid, --live)")
    try:
        requests.get(BASE + "/", timeout=10)
    except Exception as e:
        print(f"{RED}dev server not reachable at {BASE}: {e}{RESET}"); sys.exit(2)
    shots = stage_a()
    stage_b(shots)
    print("\n" + ("=" * 40))
    if FAILURES:
        print(f"{RED}{len(FAILURES)} check(s) failed:{RESET}")
        for f in FAILURES:
            print("  -", f)
        sys.exit(1)
    print(f"{GREEN}All free-stage checks passed.{RESET}")


if __name__ == "__main__":
    main()
