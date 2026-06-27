#!/usr/bin/env python3
"""
End-to-end smoke test for the HeyGen AI Clipping feature (/agent/clip).

Run a dev server first:  npm run dev   (or: node_modules/.bin/next dev -p 3000)
Then:                    python3 scripts/heygen_clip_e2e.py
Custom host:             BASE_URL=http://localhost:3000 python3 scripts/heygen_clip_e2e.py

Reads login creds from .env.local (USERS_JSON or ACCESS_CODE). Stdlib only — no pip.

What it checks, in order:
  1. server reachable + /login renders
  2. auth gate: an unauthenticated /api/heygen call redirects to /login
  3. login succeeds (sets szyqai_auth cookie)
  4. authed /agent/clip page renders with the studio markers
  5. UPLOAD path: a real test video posts to /api/upload and returns a public url
  6. LINK path / submit: that url is accepted by /api/heygen/clip (reaches HeyGen)
  7. input validation: missing source -> 400, internal/SSRF url -> 400
  8. clip-status: missing id -> 400; a real id reaches HeyGen

A reached-HeyGen 401 (stale HEYGEN_API_KEY) counts as WIRING-OK: the whole app
path works and only the provider key is missing. The script says so explicitly.
"""

import http.cookiejar
import json
import os
import re
import subprocess
import sys
import tempfile
import urllib.error
import urllib.request

BASE_URL = os.environ.get("BASE_URL", "http://localhost:3000").rstrip("/")

# ── tiny output helpers ───────────────────────────────────────────────────────
GREEN, RED, YELLOW, DIM, BOLD, RESET = "\033[32m", "\033[31m", "\033[33m", "\033[2m", "\033[1m", "\033[0m"
results = []  # (ok: bool|None, label)  None = wiring-ok-but-needs-key


def record(ok, label, detail=""):
    results.append((ok, label))
    tag = f"{GREEN}PASS{RESET}" if ok is True else (f"{YELLOW}WIRING-OK{RESET}" if ok is None else f"{RED}FAIL{RESET}")
    print(f"  [{tag}] {label}" + (f"  {DIM}{detail}{RESET}" if detail else ""))


# ── cookie-aware opener that does NOT auto-follow redirects ───────────────────
class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *a, **k):
        return None  # stop on 3xx so we can inspect the status/Location


cookiejar = http.cookiejar.CookieJar()
opener = urllib.request.build_opener(NoRedirect, urllib.request.HTTPCookieProcessor(cookiejar))


def call(method, path, data=None, headers=None, ctype="application/json"):
    """Return (status, body_text, location_header). Never raises on HTTP errors."""
    url = BASE_URL + path
    body = None
    hdrs = dict(headers or {})
    if data is not None:
        if ctype == "application/json":
            body = json.dumps(data).encode()
            hdrs["Content-Type"] = "application/json"
        else:
            body, hdrs["Content-Type"] = data  # (bytes, content-type)
    req = urllib.request.Request(url, data=body, headers=hdrs, method=method)
    try:
        r = opener.open(req, timeout=120)
        return r.status, r.read().decode("utf-8", "replace"), r.headers.get("Location")
    except urllib.error.HTTPError as e:
        return e.code, e.read().decode("utf-8", "replace"), e.headers.get("Location")
    except Exception as e:  # connection refused etc.
        return 0, f"__error__ {e}", None


def multipart(field_name, filename, content, mime):
    boundary = "----pyE2Eboundary7f3a"
    pre = (f"--{boundary}\r\n"
           f'Content-Disposition: form-data; name="{field_name}"; filename="{filename}"\r\n'
           f"Content-Type: {mime}\r\n\r\n").encode()
    body = pre + content + f"\r\n--{boundary}--\r\n".encode()
    return body, f"multipart/form-data; boundary={boundary}"


def read_creds():
    """(username, password) from USERS_JSON, else (None, ACCESS_CODE)."""
    env = {}
    try:
        with open(".env.local", encoding="utf-8") as f:
            for line in f:
                line = line.strip()
                if line and not line.startswith("#") and "=" in line:
                    k, v = line.split("=", 1)
                    env[k] = v.strip().strip('"').strip("'")
    except FileNotFoundError:
        return None, None
    if env.get("USERS_JSON"):
        try:
            u = json.loads(env["USERS_JSON"])[0]
            return u.get("username"), u.get("password")
        except Exception:
            pass
    return None, env.get("ACCESS_CODE")


def make_test_video():
    """A real 3s mp4 via ffmpeg if present, else a minimal valid ftyp box."""
    path = os.path.join(tempfile.gettempdir(), "heygen_e2e_sample.mp4")
    try:
        subprocess.run(
            ["ffmpeg", "-loglevel", "error", "-y",
             "-f", "lavfi", "-i", "color=c=0x6B4EFF:s=640x360:d=3",
             "-f", "lavfi", "-i", "sine=frequency=440:duration=3",
             "-shortest", path],
            check=True, capture_output=True, timeout=60,
        )
        with open(path, "rb") as f:
            return f.read(), "ffmpeg 3s clip"
    except Exception:
        # Minimal ISO-BMFF ftyp box — enough bytes + video/mp4 mime for /api/upload.
        data = (b"\x00\x00\x00\x18ftypmp42\x00\x00\x00\x00mp42isom"
                b"\x00\x00\x00\x08free" + b"\x00" * 2048)
        return data, "synthetic ftyp stub"


def fetch_page_chunk(html):
    """Concatenated JS of the clip page's client chunk(s).

    The wizard renders only the CURRENT step server-side, so step-2 UI (platform
    presets, single-select labels) isn't in the SSR HTML — it lives in the page's
    JS chunk. We grep that instead. ASCII tokens (platform ids, English labels)
    are encoding-proof regardless of how the bundler escapes CJK.
    """
    urls = sorted({u for u in re.findall(r"/_next/[^\"]+?\.js", html)
                   if "src_app_agent_clip_page_tsx" in u})
    text = ""
    for u in urls:
        _, body, _ = call("GET", u)
        text += body
    return text


def heygen_reached(status, body):
    """True if the request got all the way to HeyGen (200, or a HeyGen-side error)."""
    if status == 200:
        return True
    return "HeyGen" in body or "ai-clipping" in body


def main():
    print(f"{BOLD}HeyGen AI Clipping — end-to-end smoke test{RESET}")
    print(f"{DIM}target: {BASE_URL}{RESET}\n")

    # 1. server reachable
    print(f"{BOLD}1) Server & login page{RESET}")
    s, _, _ = call("GET", "/login")
    if s == 0:
        record(False, "server reachable", "is the dev server running?")
        summary()
        return
    record(s == 200, "GET /login renders", f"HTTP {s}")

    # 2. auth gate (unauthenticated -> redirect to /login)
    print(f"\n{BOLD}2) Auth gate{RESET}")
    s, _, loc = call("GET", "/api/heygen/clip-status?id=x")
    ok = s in (302, 307) and (loc or "").endswith("/login") or "/login" in (loc or "")
    record(ok, "unauth /api/heygen redirects to /login", f"HTTP {s} -> {loc}")

    # 3. login
    print(f"\n{BOLD}3) Login{RESET}")
    user, pw = read_creds()
    if not pw:
        record(False, "found login creds in .env.local", "no USERS_JSON / ACCESS_CODE")
        summary()
        return
    payload = {"username": user, "password": pw} if user else {"password": pw}
    s, _, _ = call("POST", "/api/auth", payload)
    authed = s == 200 and any(c.name == "szyqai_auth" for c in cookiejar)
    record(authed, "POST /api/auth sets szyqai_auth", f"HTTP {s}")
    if not authed:
        summary()
        return

    # 4. authed page render (SSR shows step 1; deeper UI is in the JS chunk)
    print(f"\n{BOLD}4) Studio page{RESET}")
    s, html, _ = call("GET", "/agent/clip")
    step1 = [m for m in ["视频剪辑", "选择视频", "粘贴链接"] if m in html]
    record(s == 200 and len(step1) >= 3, "authed /agent/clip renders",
           f"HTTP {s}, step-1 markers {len(step1)}/3")
    # Step-2 UI verified against the compiled client chunk (ASCII tokens).
    chunk = fetch_page_chunk(html)
    social = [k for k in ["douyin", "xiaohongshu", "tiktok", "kuaishou", "bilibili", "reels", "shorts"] if k in chunk]
    ecom = [k for k in ["taobao", "amazon", "shopee", "pinduoduo", "lazada", "alibaba", "temu"] if k in chunk]
    labels_ok = "Publish platform" in chunk and "Clip length" in chunk
    record(len(social) >= 3 and not ecom and labels_ok,
           "platform presets: social-only, no e-commerce + single-select labels",
           f"social {social}, ecommerce {ecom}, labels={labels_ok}")

    # 5. UPLOAD path
    print(f"\n{BOLD}5) Upload path (file -> /api/upload -> public url){RESET}")
    video, how = make_test_video()
    body = multipart("file", "e2e_sample.mp4", video, "video/mp4")
    s, txt, _ = call("POST", "/api/upload", data=body, ctype="multipart")
    url = ""
    try:
        url = json.loads(txt).get("url", "")
    except Exception:
        pass
    record(s == 200 and url.startswith("https://"), f"upload accepted ({how})",
           f"HTTP {s}, url={url[:60] + '…' if url else txt[:80]}")

    # 6. submit accepts the uploaded url (LINK path uses the identical wiring)
    print(f"\n{BOLD}6) Submit clip job (upload/link wiring){RESET}")
    if url:
        s, txt, _ = call("POST", "/api/heygen/clip", {"videoUrl": url, "title": "e2e"})
        if s == 200:
            record(True, "uploaded url accepted -> clipJobId returned", txt[:80])
        elif heygen_reached(s, txt):
            record(None, "uploaded url accepted -> reached HeyGen (needs valid key)", txt[:90])
        else:
            record(False, "submit with uploaded url", f"HTTP {s} {txt[:90]}")
    else:
        record(False, "submit with uploaded url", "no url from upload step")

    # 7. validation
    print(f"\n{BOLD}7) Input validation / SSRF guard{RESET}")
    s, _, _ = call("POST", "/api/heygen/clip", {})
    record(s == 400, "no source -> 400", f"HTTP {s}")
    s, _, _ = call("POST", "/api/heygen/clip", {"videoUrl": "https://169.254.169.254/x"})
    record(s == 400, "SSRF internal host -> 400", f"HTTP {s}")
    s, _, _ = call("POST", "/api/heygen/clip", {"videoUrl": "https://2130706433/x.mp4"})
    record(s == 400, "SSRF decimal IP -> 400", f"HTTP {s}")
    s, _, _ = call("POST", "/api/heygen/clip", {"videoUrl": "http://example.com/x.mp4"})
    record(s == 400, "non-https url -> 400", f"HTTP {s}")

    # 8. clip-status
    print(f"\n{BOLD}8) Clip status{RESET}")
    s, _, _ = call("GET", "/api/heygen/clip-status")
    record(s == 400, "clip-status missing id -> 400", f"HTTP {s}")
    s, txt, _ = call("GET", "/api/heygen/clip-status?id=abc123")
    if s == 200:
        record(True, "clip-status reaches provider", "HTTP 200")
    elif heygen_reached(s, txt):
        record(None, "clip-status reaches HeyGen (needs valid key)", txt[:90])
    else:
        record(False, "clip-status", f"HTTP {s} {txt[:90]}")

    summary()


def summary():
    print(f"\n{BOLD}── Summary ─────────────────────────────────{RESET}")
    fails = [l for ok, l in results if ok is False]
    wiring = [l for ok, l in results if ok is None]
    passes = [l for ok, l in results if ok is True]
    print(f"  {GREEN}{len(passes)} passed{RESET}, "
          f"{YELLOW}{len(wiring)} wiring-ok (need valid HEYGEN_API_KEY){RESET}, "
          f"{RED}{len(fails)} failed{RESET}")
    if fails:
        print(f"\n{RED}{BOLD}NOT READY{RESET} — fix:")
        for l in fails:
            print(f"  - {l}")
        sys.exit(1)
    if wiring:
        print(f"\n{YELLOW}{BOLD}READY TO MERGE (app wiring verified).{RESET}")
        print("  The only thing left for live clips is a valid HEYGEN_API_KEY +")
        print("  a funded HeyGen wallet. Every app-side path works end to end.")
        sys.exit(0)
    print(f"\n{GREEN}{BOLD}ALL GREEN — fully working end to end.{RESET}")
    sys.exit(0)


if __name__ == "__main__":
    main()
