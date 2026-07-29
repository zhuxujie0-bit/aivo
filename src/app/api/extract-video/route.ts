import { NextRequest, NextResponse } from "next/server";
import { fal } from "@fal-ai/client";
import { isAllowedImageHost } from "@/lib/fal-media";
import { safeClientMessage } from "@/lib/client-error";
import { inactiveSessionResponse, resolveActiveUserSession } from "@/lib/user-session";
import { bindSpokespersonSourceMedia } from "@/lib/spokesperson-jobs";

export const runtime = "nodejs";
export const maxDuration = 120; // resolve + download + re-host can take a bit

fal.config({ credentials: process.env.FAL_KEY });

// Stage 2 (front half): a 抖音/小红书 share link → a fal-hosted, no-watermark
// video URL that ASR (/api/extract-script) and the render step can consume.
//
//   POST { url } → { videoUrl, audioUrl?, title?, desc? }
//
// 抖音 is fully wired (pure HTML scrape — no msToken/X-Bogus signing, verified
// live). 小红书 needs an xsec_token + cookies we don't have → 501 for now (a
// paid 3rd-party parse API is the planned fallback). A fal CDN url passes
// straight through (manual "upload video" path). See
// `.team/research/wanyi-watermark-findings.md`.

// Mobile UA — the guest SSR page only ships _ROUTER_DATA to a mobile client.
const DOUYIN_UA =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 17_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) EdgiOS/121.0.2277.107 Version/17.0 Mobile/15E148 Safari/604.1";

interface ExtractVideoBody {
  url?: string;
  jobId?: string;
}

export interface ExtractVideoResult {
  videoUrl: string;
  audioUrl?: string;
  title?: string;
  desc?: string;
}

const isDouyin = (u: string) => /douyin\.com/i.test(u);
const isXhs = (u: string) => /xiaohongshu\.com|xhslink\.com/i.test(u);

/**
 * 抖音 share link → no-watermark direct play URL + caption.
 * Ported verbatim from the wanyi-watermark research (Apache-2.0) and verified
 * on a real link: short link → canonical url (→ video id) → guest detail page
 * `iesdouyin.com/share/video/{id}` → `window._ROUTER_DATA` JSON →
 * `play_addr.url_list[0]` with the classic `playwm`→`play` de-watermark swap.
 */
async function resolveDouyin(shareUrl: string): Promise<{ playUrl: string; desc: string }> {
  const headers = { "User-Agent": DOUYIN_UA };

  // 1) follow the v.douyin.com short link to its canonical url → numeric video id
  const r1 = await fetch(shareUrl, { headers, redirect: "follow" });
  const videoId = r1.url.split("?")[0].replace(/\/+$/, "").split("/").pop();
  if (!videoId || !/^\d+$/.test(videoId)) {
    throw new Error("无法从链接解析视频 ID（请确认是有效的抖音分享链接）");
  }

  // 2) guest SSR detail page → _ROUTER_DATA
  const r2 = await fetch(`https://www.iesdouyin.com/share/video/${videoId}`, { headers });
  const html = await r2.text();
  const m = html.match(/window\._ROUTER_DATA\s*=\s*([\s\S]*?)<\/script>/);
  if (!m || !m[1]) throw new Error("解析视频页面失败（抖音页面结构可能已变化）");

  const json = JSON.parse(m[1].trim());
  const ld = json?.loaderData;
  const page = ld?.["video_(id)/page"] ?? ld?.["note_(id)/page"];
  const data = page?.videoInfoRes?.item_list?.[0];
  if (!data) throw new Error("未能从页面读取视频信息");
  if (Array.isArray(data.images) && data.images.length) {
    throw new Error("这是图文笔记，暂不支持，请换一个视频链接");
  }
  // We re-host this only for ASR (audio→text), so prefer the SMALLEST variant.
  // 抖音 lists multiple bitrates in `video.bit_rate`; the lowest is often 1/5–1/8
  // the size of the default HD `play_addr`, and the audio track is identical
  // across qualities — so transcription is unaffected. This is the real win:
  // it slashes the download + cross-border upload-to-fal time (the bottleneck),
  // not the link parse (already ~2s). Falls back to the HD default if absent.
  const video = data?.video;
  const gears: Array<{ bit_rate?: number; play_addr?: { data_size?: number; url_list?: string[] } }> =
    Array.isArray(video?.bit_rate) ? video.bit_rate : [];
  const smallest = gears
    .filter((g) => g?.play_addr?.url_list?.[0])
    .sort(
      (a, b) =>
        (a.play_addr?.data_size ?? a.bit_rate ?? Infinity) -
        (b.play_addr?.data_size ?? b.bit_rate ?? Infinity),
    )[0];
  const playUrl: string | undefined =
    smallest?.play_addr?.url_list?.[0] ?? video?.play_addr?.url_list?.[0];
  if (!playUrl) throw new Error("未找到视频播放地址");

  const hdSize = video?.play_addr?.data_size;
  const pickSize = smallest?.play_addr?.data_size;
  console.log(
    `[extract-video] re-host variant: ${pickSize ? Math.round(pickSize / 1e6) + "MB" : "default"}` +
      (hdSize ? ` (HD default was ${Math.round(hdSize / 1e6)}MB)` : ""),
  );

  return { playUrl: playUrl.replace("playwm", "play"), desc: String(data.desc ?? "").trim() };
}

export async function POST(req: NextRequest) {
  try {
    const session = await resolveActiveUserSession(req);
    if (!session.ok || !session.userId) return inactiveSessionResponse(session);

    const body = (await req.json()) as ExtractVideoBody;
    const raw = body.url?.trim();
    const jobId = body.jobId?.trim();
    if (!raw) {
      return NextResponse.json({ error: "url is required" }, { status: 400 });
    }
    if (!jobId) {
      return NextResponse.json({ error: "jobId is required" }, { status: 400 });
    }
    // Users paste the whole 抖音 share blob ("7.48 复制打开抖音…【…】… https://v.douyin.com/xxx/ aAG:/ …").
    // Pull the first http(s) URL out of it; fall back to the raw input if none.
    const url = raw.match(/https?:\/\/[^\s]+/)?.[0] ?? raw;

    // Manual fallback: a fal CDN video url passes straight through.
    if (isAllowedImageHost(url)) {
      const bound = await bindSpokespersonSourceMedia(jobId, session.userId, raw, url);
      if (!bound) {
        return NextResponse.json({ error: "spokesperson job not found" }, { status: 404 });
      }
      const result: ExtractVideoResult = { videoUrl: url };
      return NextResponse.json(result);
    }

    // 小红书 — not wired yet (needs xsec_token + cookies).
    if (isXhs(url)) {
      return NextResponse.json(
        {
          error: "not_implemented",
          message: "小红书解析即将上线。请先用抖音链接，或「直接粘贴文案 / 上传视频」。",
        },
        { status: 501 },
      );
    }

    // 抖音 — full path.
    if (isDouyin(url)) {
      // 1) resolve the no-watermark direct url (+ caption for rewrite context)
      const { playUrl, desc } = await resolveDouyin(url);

      // 2) re-host on fal.storage. The 抖音 CDN url is short-lived/signed and
      //    geo-gated to CN — download it server-side (with the 防盗链 Referer),
      //    then upload so fal's ASR/render can reach it and it won't expire.
      const vr = await fetch(playUrl, {
        headers: { "User-Agent": DOUYIN_UA, Referer: "https://www.douyin.com/" },
      });
      if (!vr.ok) throw new Error(`下载无水印视频失败: HTTP ${vr.status}`);
      const blob = await vr.blob();
      const videoUrl = await fal.storage.upload(blob);

      const bound = await bindSpokespersonSourceMedia(jobId, session.userId, raw, videoUrl);
      if (!bound) {
        return NextResponse.json({ error: "spokesperson job not found" }, { status: 404 });
      }

      const result: ExtractVideoResult = { videoUrl, title: desc || undefined, desc: desc || undefined };
      return NextResponse.json(result);
    }

    return NextResponse.json(
      {
        error: "not_implemented",
        message: "暂不支持该链接，请使用抖音分享链接，或「直接粘贴文案 / 上传视频」。",
      },
      { status: 501 },
    );
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    console.error("[extract-video] error:", message);
    return NextResponse.json({ error: "提取失败", message: safeClientMessage(err) }, { status: 502 });
  }
}
