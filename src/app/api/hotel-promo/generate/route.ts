// ── /api/hotel-promo/generate — 数字人主播宣传片 编排成片（SSE）────────────────────
//
// 把「主播口播镜(host)」与「空间空镜 b-roll(space)」交织拼成一条 16:9 酒店/空间宣传片:
//   · host  → synthesizeSpeech(台词→配音) → HeyGen submitImageToVideo(头像图+音轨,口播出片)
//   · space → Ark submitArkTask(首帧+运镜提示词,无口播无字幕的静音空镜)
// 全部并行提交 → 轮询全部完成 → ffmpeg 硬切拼接(可叠 BGM 垫乐)→ 成片。
//
// 计费:一次性预扣 hotelPromoCost(nHost,nSpace);零片成功则全额退款。脚本步(/api/video-storyboard)免费。
//
// ⚠️ 直接调库,绝不走 /api/tts 或 /api/generate-video 这两个会自计费的 HTTP 路由(否则双重扣费)。
//    所有喂给 HeyGen/Ark 的 url 均由服务端产出且受控(头像= fal via /api/upload,音轨= fal via
//    synthesizeSpeech,首帧= fal via /api/upload),因此绕过 /api/generate-video 仅限 fal 的 SSRF
//    白名单是有意且安全的 —— 这里没有任何用户可注入的任意外链。
//
// prod 在 ECS,无 60s 函数上限。已在 proxy.ts 注册(/api/hotel-promo 受 szyqai_auth cookie 保护)。

import { NextRequest } from "next/server";
import { randomUUID } from "node:crypto";
import path from "node:path";
import { submitImageToVideo, getHeyGenStatus } from "@/lib/heygen";
import { submitArkTask, getArkTask, clampArkDuration, isArkEnabled } from "@/lib/ark-video";
import { synthesizeSpeech, translateScript, needsTranslation, isAllowedTargetLang } from "@/lib/spokesperson";
import { stitchVideos } from "@/lib/video-stitch";
import { resolveUserId, chargeForGeneration, GuardInsufficient, type ChargeHandle } from "@/lib/credit-guard";
import { refundCredits } from "@/lib/credits";
import { hotelPromoCost } from "@/lib/credit-costs";
import { createPending, markDone, markFailed } from "@/lib/generated-assets";

export const maxDuration = 600;

const SSE_HEADERS = {
  "Content-Type": "text/event-stream",
  "Cache-Control": "no-cache, no-transform",
  Connection: "keep-alive",
  "X-Accel-Buffering": "no",
};

const MAX_SHOTS = 12;
const POLL_INTERVAL_MS = 8_000;
const POLL_CAP_MS = 8 * 60_000; // 全部片段轮询总上限

// 可选 BGM 垫乐 allowlist:仅这几个 id 映射到 public/audio/bgm 下的本地文件,其余/空 → 不加垫乐。
const BGM_ALLOWLIST = new Set(["calm", "uplift", "elegant"]);
function resolveBgmPath(id?: string): string | undefined {
  const key = asStr(id);
  if (!key || !BGM_ALLOWLIST.has(key)) return undefined;
  return path.join(process.cwd(), "public/audio/bgm", `${key}.mp3`);
}

type ShotKind = "host" | "space";
interface ShotIn {
  index: number;
  kind?: string;
  dialogue?: string;
  frameUrl?: string;
  camera?: string;
  scene?: string;
  durationS?: number;
}

const asStr = (v: unknown): string => (typeof v === "string" ? v.trim() : "");
const asNum = (v: unknown): number | undefined => (typeof v === "number" && Number.isFinite(v) ? v : undefined);
const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

// kind 归一化:非 "host" 一律当 "space"(与 normalizeShots 的向后兼容口径一致)。
const normKind = (k: unknown): ShotKind => (k === "host" ? "host" : "space");

// 空间空镜 b-roll 提示词:首帧已定画面,这里只驱动运镜,明确无人物口播、无旁白、无字幕。
function buildSpacePrompt(shot: ShotIn): string {
  const cam = asStr(shot.camera) ? `运镜:${asStr(shot.camera)}。` : "";
  const scene = asStr(shot.scene) || "延续首帧画面的自然运动";
  return `${scene}。${cam}电影感空间空镜 b-roll,无人物口播、无旁白。真实实拍质感、自然光影、画面稳定不变形,镜头克制不乱晃,无字幕无文字。`;
}

// 主播口播镜:HeyGen 照片数字人(image+audio)。优先按 16:9 出片;但 HeyGen 的照片数字人
// 对竖版正脸头像常拒绝强制 16:9(422 Unprocessable),所以一旦遇 4xx 就退一次"自然比例"
// 重试 —— 拼接阶段每段都会缩放补边进 1920×1080,所以即便头像出竖版也照样落进 16:9 成片,
// 不影响最终画幅。两次都失败才抛错(多半是头像非清晰正脸)。
async function submitHostClip(avatarUrl: string, audioUrl: string): Promise<string> {
  try {
    return await submitImageToVideo({ imageUrl: avatarUrl, audioUrl, ratio: "16:9", resolution: "720p" });
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    // 仅对【422 无法处理】退化重试(多为强制 16:9 + 竖版头像被拒)。401/403 等鉴权错误重试无意义,
    // 直接抛出 —— 否则会把"key 无效"误当成"比例问题"白白多打一次。
    if (/\b422\b|unprocessable/i.test(msg)) {
      // 退化:不强制比例(heygenAspect → "auto"),让 HeyGen 按头像自然比例出片。
      return await submitImageToVideo({ imageUrl: avatarUrl, audioUrl, resolution: "720p" });
    }
    throw e;
  }
}

export async function POST(req: NextRequest) {
  let body: Record<string, unknown> = {};
  try { body = (await req.json()) as Record<string, unknown>; } catch { /* 空 body → 400 */ }

  // ── 预流校验(免费,硬 400)──────────────────────────────────────────────────
  const rawShots = Array.isArray(body.shots) ? (body.shots as ShotIn[]) : [];
  if (!rawShots.length) {
    return json400("没有镜头(shots 为空)");
  }
  if (!isArkEnabled()) {
    return json400("火山 Ark 未启用(ARK_API_KEY / ARK_VIDEO_ENABLED)");
  }
  const targetLang = asStr(body.targetLang);
  if (!isAllowedTargetLang(targetLang)) {
    return json400(`不支持的配音语言: ${targetLang}`);
  }

  // ① 截断 → 按 index 排序。首尾应为 host(主播开场/收尾,由编剧 prompt 铁律保证),
  //   但这里【只在该镜确有口播台词时】才确认为 host —— 绝不把"无台词的空镜"强转成 host,
  //   否则该镜会因缺 dialogue 必然失败(付费换空)。编剧若偶尔违例,首/尾退化为空镜即可,不崩。
  const shots = rawShots
    .slice(0, MAX_SHOTS)
    .map((s, i) => ({ ...s, index: asNum(s.index) ?? i, kind: normKind(s.kind) as ShotKind }))
    .sort((a, b) => a.index - b.index);
  if (asStr(shots[0].dialogue)) shots[0].kind = "host";
  const lastShot = shots[shots.length - 1];
  if (asStr(lastShot.dialogue)) lastShot.kind = "host";
  const nHost = shots.filter((s) => s.kind === "host").length;
  const nSpace = shots.length - nHost;
  const cost = hotelPromoCost(nHost, nSpace);

  const dryRun = body.dryRun === true;
  const avatarUrl = asStr(body.avatarUrl);
  const voiceId = asStr(body.voiceId);
  const speed = asNum(body.speed);
  const bgmPath = resolveBgmPath(asStr(body.bgm));
  const jobId = asStr(body.jobId);
  const chargeRef = jobId || randomUUID();
  const userId = resolveUserId(req);

  const encoder = new TextEncoder();
  const stream = new ReadableStream({
    async start(controller) {
      const send = (data: object) => {
        try { controller.enqueue(encoder.encode(`data: ${JSON.stringify(data)}\n\n`)); } catch { /* client gone */ }
      };
      // SSE 心跳:拼接/轮询期服务端会长时间静默(下载+重编码 9 段可达数分钟),中间若无任何字节,
      // 前置 nginx 的 idle 读超时会掐断连接 → 前端报 "terminated"(成片其实可能已落库)。每 15s 发一个
      // SSE 注释行 `: ping`(前端只认 `data:` 开头,注释被无视)保活,不改前端、不污染事件流。
      const ping = () => { try { controller.enqueue(encoder.encode(`: ping\n\n`)); } catch { /* client gone */ } };

      // ── ② dryRun:仅回放「逐镜提示词 + 镜→图(头像/首帧)指派 + 预估算力」,不提交、不扣费。──
      if (dryRun) {
        send({ event: "start", count: shots.length, dryRun: true });
        for (const shot of shots) {
          const isHost = shot.kind === "host";
          send({
            event: "plan",
            index: shot.index,
            kind: shot.kind,
            prompt: isHost ? asStr(shot.dialogue) : buildSpacePrompt(shot),
            image: isHost ? avatarUrl : asStr(shot.frameUrl), // 镜→图指派
            durationS: asNum(shot.durationS) ?? null,
          });
        }
        send({ event: "done", dryRun: true, cost, nHost, nSpace });
        try { controller.close(); } catch { /* already closed */ }
        return;
      }

      // 非 dryRun:头像/音色是出片必需(已过免费校验,这里发错误帧而非 400)。
      if (!avatarUrl || !voiceId) {
        send({ event: "error", message: "缺少头像(avatarUrl)或音色(voiceId)" });
        try { controller.close(); } catch { /* already closed */ }
        return;
      }

      // ── ③ 一次性预扣费(失败回滚用句柄);余额不足 → 错误帧 + 关流。──────────────
      let charge: ChargeHandle;
      try {
        charge = await chargeForGeneration(userId, cost, "hotel-promo", chargeRef);
      } catch (e) {
        if (e instanceof GuardInsufficient) {
          send({ event: "error", code: "insufficient_credits", message: "算力不足", balance: e.balance, needed: e.needed });
        } else {
          send({ event: "error", message: e instanceof Error ? e.message : String(e) });
        }
        try { controller.close(); } catch { /* already closed */ }
        return;
      }

      // 持久化:成片永不丢(掉线后台仍可取)。DB 不可用 → asset 为 null,后续 markDone/markFailed 自动降级。
      const asset = await createPending({
        userId,
        kind: "video",
        provider: "fal", // 最终成片上传到 fal.storage
        model: "hotel-promo",
        cost,
        chargeRef,
        chargeReason: "hotel-promo",
        promptPreview: asStr(shots.find((s) => s.kind === "host")?.dialogue).slice(0, 200) || null,
        context: "hotel-promo",
        // requestId 故意留空:这是多片编排,不希望后台 sweeper(按单 request_id 捕获)介入。
      });

      // 已交付标记:成片产出后置 true。任何在交付前抛错的路径都要整单退款(付费必须有成片)。
      let delivered = false;
      const heartbeat = setInterval(ping, 15_000); // 全程保活,finally 里清掉
      try {
        send({ event: "start", count: shots.length });

        // ── ④ 全部镜头并行提交(host→TTS→HeyGen;space→Ark 静音空镜)。──────────────
        // 按「排序后位置」存片段,与拼接顺序一致;id→{pos,provider} 路由轮询。
        const clips: (string | null)[] = new Array(shots.length).fill(null);
        const meta = new Map<string, { pos: number; provider: "heygen" | "ark" }>();
        await Promise.all(
          shots.map(async (shot, pos) => {
            try {
              if (shot.kind === "host") {
                let line = asStr(shot.dialogue);
                if (!line) throw new Error("主播镜缺少口播台词(dialogue)");
                if (needsTranslation(targetLang)) line = await translateScript(line, targetLang);
                const { audioUrl } = await synthesizeSpeech(line, voiceId, speed);
                const id = await submitHostClip(avatarUrl, audioUrl);
                meta.set(id, { pos, provider: "heygen" });
              } else {
                const frame = asStr(shot.frameUrl);
                if (!frame) throw new Error("空间镜缺少首帧(frameUrl)");
                const id = await submitArkTask({
                  prompt: buildSpacePrompt(shot),
                  images: [frame],
                  ratio: "16:9",
                  duration: clampArkDuration(asNum(shot.durationS)),
                  generateAudio: false, // 静音 b-roll(成片统一叠 BGM,不要各段自带声)
                });
                meta.set(id, { pos, provider: "ark" });
              }
              send({ event: "clip", index: shot.index, status: "submitted" });
            } catch (e) {
              let message = e instanceof Error ? e.message : String(e);
              // 主播镜 422 多为头像不合规(HeyGen 找不到清晰人脸)→ 给可执行提示。
              // 注意:【只】对 422 改写;401/403 是 key 鉴权问题,必须原样透出,绝不误导成"换头像"。
              if (shot.kind === "host" && /\b422\b|unprocessable/i.test(message)) {
                message = "主播头像无法生成口播(HeyGen 未识别到清晰人脸)。请换一张清晰正脸、单人、光线充足的头像照片,或改用预置主播。";
              } else if (shot.kind === "host" && /\b401\b|unauthorized/i.test(message)) {
                message = "口播生成失败:HeyGen 密钥无效或未授权(401)。请检查服务器 HEYGEN_API_KEY。";
              }
              send({ event: "clip", index: shot.index, status: "failed", message });
            }
          }),
        );

        // ── ⑤ 轮询全部至完成/失败/超时(heygen→getHeyGenStatus,ark→getArkTask)。────
        const t0 = Date.now();
        const pending = new Set(meta.keys());
        while (pending.size > 0 && Date.now() - t0 < POLL_CAP_MS) {
          await sleep(POLL_INTERVAL_MS);
          for (const id of [...pending]) {
            const m = meta.get(id)!;
            let r;
            try {
              r = m.provider === "heygen" ? await getHeyGenStatus(id, "image") : await getArkTask(id);
            } catch { continue; }
            const idx = shots[m.pos].index;
            if (r.status === "COMPLETED") {
              clips[m.pos] = r.videoUrl ?? null;
              pending.delete(id);
              send({ event: "clip", index: idx, status: "done", url: r.videoUrl ?? null });
            } else if (r.status === "FAILED") {
              pending.delete(id);
              send({ event: "clip", index: idx, status: "failed", message: r.error || "生成失败" });
            }
          }
        }

        // ── ⑥ 拼接 + 可选 BGM(保序、跳过失败镜)。零片成功 → 退款。──────────────────
        const ordered = clips.filter((u): u is string => !!u);
        if (ordered.length === 0) {
          await charge.refund(); // 全员失败:整单退回
          if (asset?.id) await markFailed(asset.id, "所有镜头片段都没生成成功");
          send({ event: "error", message: "所有镜头片段都没生成成功" });
        } else {
          send({ event: "stitching", clips: ordered.length });
          const videoUrl = await stitchVideos(ordered, { width: 1920, height: 1080, fps: 30, bgm: bgmPath });
          delivered = true; // 成片已产出:此后异常不再整单退款
          // 部分失败按比例退款:只为真正出片的镜头计费,失败镜头的算力退回。
          let dHost = 0, dSpace = 0;
          clips.forEach((u, pos) => { if (u) { if (shots[pos].kind === "host") dHost++; else dSpace++; } });
          const refundAmount = cost - hotelPromoCost(dHost, dSpace);
          if (charge.charged && userId && refundAmount > 0) {
            try {
              await refundCredits(userId, refundAmount, "refund:hotel-promo-partial", `refund:partial:${chargeRef}`);
            } catch (e) { console.error("[hotel-promo] 部分退款失败", e); } // 退款失败不阻断交付
          }
          // 海报:用第一张空间照片(没有就用主播头像)当「我的作品」封面,避免拿 mp4 当封面图。
          // markDone 会把成片 + 海报一并 rehost 到对象存储(OBJECT_STORAGE_* 配好时),否则原样落库。
          const poster = asStr(shots.find((s) => s.kind === "space" && asStr(s.frameUrl))?.frameUrl) || avatarUrl || undefined;
          if (asset?.id) await markDone(asset.id, [videoUrl], poster ? { thumbnailUrl: poster } : undefined); // 先落库再发 done:掉线也有持久结果
          send({ event: "done", videoUrl, clips: ordered.length, total: shots.length });
        }
      } catch (err) {
        // 已扣费但未交付成片(下载/拼接/上传抛错)→ 整单退款,杜绝“付费无成片”。
        if (!delivered) await charge.refund();
        if (asset?.id) await markFailed(asset.id, err instanceof Error ? err.message : String(err));
        send({ event: "error", message: err instanceof Error ? err.message : String(err) });
      } finally {
        clearInterval(heartbeat);
        try { controller.close(); } catch { /* already closed */ }
      }
    },
  });

  return new Response(stream, { headers: SSE_HEADERS });
}

function json400(error: string): Response {
  return new Response(JSON.stringify({ error }), { status: 400, headers: { "Content-Type": "application/json" } });
}
