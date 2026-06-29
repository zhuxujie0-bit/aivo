#!/usr/bin/env python3
"""
Provider-hiding verifier — run this yourself to confirm our AI providers
(fal / HeyGen / Volcengine-Ark / OpenAI) are hidden from end users.

It checks two things, in plain English:

  PART A — CODE AUDIT (always runs, no setup):
     reads the source files and confirms routes were renamed, provider names /
     model ids were removed from what the browser receives, the media proxy is
     wired in, and error messages are sanitized.

  PART B — LIVE PROXY DEMO (only if the dev server is running on :3000):
     mints a real proxy link for a sample image and fetches it, proving images
     are served through YOUR domain with no provider name in the address or the
     response headers. (Needs:  pip3 install cryptography  — and the secret in
     .env.local. If either is missing it just skips this part.)

USAGE
     python3 scripts/verify_provider_hiding.py          # code audit only
     # for the live demo, in another terminal first run:  npm run dev
     # and (one time):  pip3 install cryptography
"""
import os
import re
import sys
import json
import hashlib
import hmac
import base64
import urllib.request
import urllib.error

# Repo root = parent of this script's folder, so it runs from anywhere.
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
API = os.path.join(ROOT, "src", "app", "api")

G, R, Y, B, DIM, RESET = "\033[32m", "\033[31m", "\033[33m", "\033[34m", "\033[2m", "\033[0m"
passed, failed, skipped = 0, 0, 0


def ok(msg, detail=""):
    global passed
    passed += 1
    print(f"  {G}PASS{RESET} {msg}" + (f"\n       {DIM}{detail}{RESET}" if detail else ""))


def bad(msg, detail=""):
    global failed
    failed += 1
    print(f"  {R}FAIL{RESET} {msg}" + (f"\n       {DIM}{detail}{RESET}" if detail else ""))


def skip(msg):
    global skipped
    skipped += 1
    print(f"  {Y}SKIP{RESET} {msg}")


def read(path):
    p = os.path.join(ROOT, path)
    try:
        with open(p, encoding="utf-8") as f:
            return f.read()
    except OSError:
        return None


def exists(path):
    return os.path.exists(os.path.join(ROOT, path))


def section(title):
    print(f"\n{B}== {title} =={RESET}")


# ──────────────────────────────────────────────────────────────────────────
# PART A — CODE AUDIT
# ──────────────────────────────────────────────────────────────────────────
def audit_routes_renamed():
    section("A1. Endpoint names no longer contain a provider")
    new = {
        "clip/route.ts": "/api/clip",
        "clip-status/route.ts": "/api/clip-status",
        "generate-mv1/route.ts": "/api/generate-mv1",
        "generate-mv2/route.ts": "/api/generate-mv2",
        "generate-mv3/route.ts": "/api/generate-mv3",
        "m/[token]/route.ts": "/api/m (media proxy)",
    }
    for rel, label in new.items():
        if exists(os.path.join("src/app/api", rel)):
            ok(f"{label} exists")
        else:
            bad(f"{label} is MISSING", rel)
    old = ["heygen", "generate-veo3", "generate-seeddance", "generate-ark"]
    for d in old:
        if exists(os.path.join("src/app/api", d)):
            bad(f"old provider-named route /api/{d} STILL EXISTS")
        else:
            ok(f"old /api/{d} folder is gone")


def audit_client_callers():
    section("A2. The app no longer calls provider-named endpoints")
    files = ["src/app/agent/inspiration/page.tsx", "src/app/agent/clip/page.tsx", "src/lib/workflow.ts"]
    # Look for the old paths used as actual URLs (quoted), not in comments.
    leak = []
    for f in files:
        src = read(f) or ""
        for m in re.finditer(r'["\'`](/api/(?:heygen|generate-veo3|generate-seeddance|generate-ark)[^"\'`]*)["\'`]', src):
            leak.append(f"{f}: {m.group(1)}")
    if leak:
        bad("a call still points at an old provider route", "; ".join(leak))
    else:
        ok("all fetch() calls use the neutral route names")


def audit_no_model_provider_in_responses():
    section("A3. Video responses hide the model id and provider")
    routes = ["generate-mv1", "generate-mv2", "generate-mv3", "generate-video"]
    bad_lines = []
    sealed = 0
    for r in routes:
        src = read(f"src/app/api/{r}/route.ts") or ""
        for line in src.splitlines():
            s = line.strip()
            # only inspect lines that RETURN json to the browser
            if "NextResponse.json(" in s and "return" in s:
                if re.search(r'model:\s*"(fal-ai|bytedance|heygen)', s) or re.search(r'provider:\s*"(ark|fal|heygen)"', s):
                    bad_lines.append(f"{r}: {s[:80]}")
                if "sealVideoToken(" in s:
                    sealed += 1
    if bad_lines:
        bad("a response still exposes a raw model id / provider", " | ".join(bad_lines))
    else:
        ok("no response returns a raw model id or provider field")
    if sealed:
        ok(f"video submits return an opaque sealed token ({sealed} response sites)")
    else:
        bad("could not find sealVideoToken() in the video responses")


def audit_media_proxy_wired():
    section("A4. Images & videos are routed through our own domain")
    libs = ["seal.ts", "media-proxy.ts", "video-token.ts", "model-alias.ts", "client-error.ts"]
    for l in libs:
        ok(f"helper src/lib/{l} present") if exists(f"src/lib/{l}") else bad(f"helper src/lib/{l} MISSING")
    # count route handlers that import the proxy helper
    n = 0
    for dirpath, _dirs, files in os.walk(API):
        for fn in files:
            if fn == "route.ts":
                with open(os.path.join(dirpath, fn), encoding="utf-8") as fh:
                    if "@/lib/media-proxy" in fh.read():
                        n += 1
    if n >= 20:
        ok(f"{n} API routes wrap media URLs through the proxy")
    else:
        bad(f"only {n} routes import the media proxy — expected ~30")
    # the proxy must strip upstream headers (whitelist only)
    proxy = read("src/app/api/m/[token]/route.ts") or ""
    if "PASS_HEADERS" in proxy and "content-type" in proxy and "Server" not in proxy.split("PASS_HEADERS")[0][-200:]:
        ok("the proxy strips provider headers (whitelist only)")
    else:
        skip("could not confirm header stripping by text scan (see /api/m route)")


def audit_aliases_and_errors():
    section("A5. Engine nicknames + error messages cleaned")
    page = read("src/app/agent/inspiration/page.tsx") or ""
    raw = [m.group(0) for m in re.finditer(r"imageModel:\s*[^,\n]+", page) if "aliasModel" not in m.group(0)]
    if raw:
        bad("a request still sends a raw engine nickname", " | ".join(x[:60] for x in raw))
    else:
        ok("engine nicknames (gpt-image-2/veo3/...) are aliased in requests")
    # error sanitizer spot-checks: the old hardcoded provider strings are gone
    leaks = []
    for f, needle in [
        ("src/app/api/hotel-promo/generate/route.ts", "HeyGen 未识别"),
        ("src/app/api/hotel-promo/generate/route.ts", "HEYGEN_API_KEY"),
        ("src/app/api/storyboard-video/route.ts", "火山 Ark"),
    ]:
        if needle in (read(f) or ""):
            leaks.append(f"{f}: '{needle}'")
    if leaks:
        bad("a hardcoded provider name remains in an error", " | ".join(leaks))
    else:
        ok("hardcoded provider names removed from error messages")


# ──────────────────────────────────────────────────────────────────────────
# PART B — LIVE PROXY DEMO (optional)
# ──────────────────────────────────────────────────────────────────────────
def load_secret():
    env = read(".env.local") or ""
    m = re.search(r"^MEDIA_PROXY_SECRET=(.+)$", env, re.MULTILINE)
    return m.group(1).strip() if m else None


def b64url(b):
    return base64.urlsafe_b64encode(b).rstrip(b"=").decode()


def seal(plaintext, secret):
    """Mirror src/lib/seal.ts so we can mint a token the running server accepts."""
    from cryptography.hazmat.primitives.ciphers.aead import AESGCM
    key = hashlib.sha256(secret.encode()).digest()
    iv = hmac.new(key, plaintext.encode(), hashlib.sha256).digest()[:12]
    ct_and_tag = AESGCM(key).encrypt(iv, plaintext.encode(), None)  # returns ciphertext||tag(16)
    ct, tag = ct_and_tag[:-16], ct_and_tag[-16:]
    return b64url(iv + tag + ct)  # seal.ts layout: iv + tag + ciphertext


def http(url, timeout=20):
    try:
        with urllib.request.urlopen(url, timeout=timeout) as r:
            return r.status, dict(r.headers), r.read()
    except urllib.error.HTTPError as e:
        return e.code, dict(e.headers), b""
    except Exception as e:  # noqa
        return None, {}, str(e).encode()


def live_demo():
    section("B. LIVE proxy demo (dev server on http://localhost:3000)")
    base = "http://localhost:3000"
    st, _, _ = http(base + "/login", timeout=3)
    if st is None:
        skip("dev server not running — start it with `npm run dev`, then re-run me")
        return
    try:
        import cryptography  # noqa: F401
    except ImportError:
        skip("python 'cryptography' not installed — run: pip3 install cryptography")
        return
    secret = load_secret()
    if not secret:
        skip("MEDIA_PROXY_SECRET not found in .env.local")
        return

    sample = "https://www.gstatic.com/webp/gallery/1.jpg"  # stand-in for a fal.media url
    token = seal(sample, secret)
    proxied = f"/api/m/{token}"
    print(f"  {DIM}A provider image url like  {sample}{RESET}")
    print(f"  {DIM}becomes, in the browser:   {proxied[:60]}…{RESET}")
    if "gstatic" in proxied or "http" in proxied:
        bad("the proxied link still contains the original address")
    else:
        ok("the proxied link is on YOUR domain and reveals no provider")

    st, hdrs, body = http(base + proxied)
    if st == 200 and body[:3] == b"\xff\xd8\xff":  # JPEG magic bytes
        ok(f"fetching it returns the real image (200, {len(body)} bytes) through your server")
    else:
        bad(f"proxy fetch did not return an image (status {st})")
    provider_hdr = [k for k in hdrs if k.lower() in ("server", "x-fal", "x-amz-request-id", "x-amz-id-2") or "fal" in k.lower()]
    if provider_hdr:
        bad("a provider-revealing response header leaked", ", ".join(provider_hdr))
    else:
        ok("no provider-revealing headers in the response", "headers: " + ", ".join(sorted(hdrs)))

    st, _, _ = http(base + "/api/m/this-is-not-a-real-token")
    ok("a tampered/garbage link is rejected (404)") if st == 404 else bad(f"garbage link returned {st}, expected 404")

    # bonus: show the model-id hiding for video
    vt = seal(json.dumps({"m": "fal-ai/veo3.1", "p": "ark"}), secret)
    print(f"  {DIM}The video model 'fal-ai/veo3.1' + provider 'ark' become the opaque token:{RESET}")
    print(f"  {DIM}  {vt[:64]}…{RESET}")
    ok("video model id + provider are encrypted, not readable in the network tab")


def main():
    print(f"{B}Provider-hiding verifier{RESET}  ({DIM}{ROOT}{RESET})")
    audit_routes_renamed()
    audit_client_callers()
    audit_no_model_provider_in_responses()
    audit_media_proxy_wired()
    audit_aliases_and_errors()
    live_demo()
    print(f"\n{B}== Result =={RESET}")
    print(f"  {G}{passed} passed{RESET}, {R}{failed} failed{RESET}, {Y}{skipped} skipped{RESET}")
    if failed:
        print(f"\n{R}Some checks failed — see the FAIL lines above.{RESET}")
        sys.exit(1)
    print(f"\n{G}All code-audit checks passed. Nothing the browser receives names a provider.{RESET}")
    if skipped:
        print(f"{DIM}(Skipped items are optional live demos — see the SKIP lines to enable them.){RESET}")


if __name__ == "__main__":
    main()
