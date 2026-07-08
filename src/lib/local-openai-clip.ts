import { spawn } from "node:child_process";
import { promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";
import { randomUUID } from "node:crypto";
import type { ClipResult } from "@/lib/heygen";
import { uploadFileToFal } from "@/lib/ffmpeg-core";

export const LOCAL_OPENAI_CLIP_MODEL = "local-openai-clip";

type ClipAspect = "portrait" | "landscape" | "square";
type TransitionStyle = "classic" | "slide" | "camera";

interface PipelineClipResult {
  title?: string;
  score?: number;
  reason?: string;
  source_index?: number;
  start?: number;
  end?: number;
  duration_seconds?: number;
  output_path?: string;
}

interface PipelineOutput {
  ok: boolean;
  error?: string;
  clips?: PipelineClipResult[];
  storyboard?: Record<string, unknown>;
}

interface PipelineProgressEvent {
  type: "progress";
  phase: string;
  progress: number;
  message: string;
  [key: string]: unknown;
}

interface BaseArgs {
  clipCount: number;
  durationType: string;
  aspectRatio: ClipAspect;
  transitionStyle?: TransitionStyle;
  title?: string;
  prompt?: string;
  language?: string;
  onProgress?: (event: PipelineProgressEvent) => Promise<void> | void;
}

export interface LongHighlightArgs extends BaseArgs {
  sourceUrl: string;
}

export interface MultiRemixArgs extends BaseArgs {
  sourceUrls: string[];
}

async function writeSpec(spec: Record<string, unknown>): Promise<string> {
  const file = path.join(os.tmpdir(), `local-clip-spec-${randomUUID()}.json`);
  await fs.writeFile(file, JSON.stringify(spec), "utf8");
  return file;
}

async function runPipeline(
  spec: Record<string, unknown>,
  onProgress?: (event: PipelineProgressEvent) => Promise<void> | void,
): Promise<PipelineOutput> {
  const specPath = await writeSpec(spec);
  try {
    const stdout = await new Promise<string>((resolve, reject) => {
      const script = path.join(process.cwd(), "scripts", "local_clip_pipeline.py");
      const child = spawn("python3", [script, "--spec", specPath], {
        cwd: process.cwd(),
        env: process.env,
        stdio: ["ignore", "pipe", "pipe"],
      });
      let out = "";
      let err = "";
      let lineBuffer = "";
      let finalResult: string | null = null;
      const flushLine = async (line: string) => {
        const trimmed = line.trim();
        if (!trimmed) return;
        try {
          const parsed = JSON.parse(trimmed) as PipelineOutput | PipelineProgressEvent;
          if ((parsed as PipelineProgressEvent).type === "progress") {
            if (onProgress) await onProgress(parsed as PipelineProgressEvent);
            return;
          }
          if (typeof parsed === "object" && parsed && "ok" in parsed) {
            finalResult = trimmed;
            return;
          }
        } catch {}
        out += `${trimmed}\n`;
      };
      child.stdout.on("data", (chunk) => {
        const text = chunk.toString();
        lineBuffer += text;
        const lines = lineBuffer.split(/\r?\n/);
        lineBuffer = lines.pop() || "";
        void Promise.all(lines.map((line) => flushLine(line)));
      });
      child.stderr.on("data", (chunk) => {
        err += chunk.toString();
      });
      child.on("error", reject);
      child.on("close", async (code) => {
        if (lineBuffer.trim()) await flushLine(lineBuffer);
        if (code === 0) {
          resolve((finalResult || out).trim());
        } else {
          let message = err.trim() || finalResult || out.trim() || `pipeline exited with code ${code}`;
          try {
            const parsed = JSON.parse(finalResult || out || "{}") as { error?: string; message?: string };
            message = parsed.error || parsed.message || message;
          } catch {}
          reject(new Error(message));
        }
      });
    });
    const parsed = JSON.parse(stdout) as PipelineOutput;
    if (!parsed.ok) {
      throw new Error(parsed.error || "local clip pipeline failed");
    }
    return parsed;
  } finally {
    await fs.unlink(specPath).catch(() => {});
  }
}

async function uploadClips(
  clips: PipelineClipResult[],
  aspectRatio: ClipAspect,
): Promise<ClipResult[]> {
  const uploaded = await Promise.all(
    clips.map(async (clip, index) => {
      if (!clip.output_path) {
        throw new Error(`clip ${index + 1} is missing output_path`);
      }
      const videoUrl = await uploadFileToFal(clip.output_path, "video/mp4");
      const rawScore = Number(clip.score || 0) || 0;
      const viralityScore = Math.max(60, Math.min(96, 60 + Math.round(rawScore * 6)));
      return {
        id: `local-openai-${index + 1}`,
        status: "completed" as const,
        durationSeconds: Math.max(1, Math.round(Number(clip.duration_seconds || 0) || 0)),
        aspectRatio,
        title: (clip.title || `本地高光 ${index + 1}`).slice(0, 120),
        viralityScore,
        thumbnailUrl: "",
        videoUrl,
      };
    }),
  );
  return uploaded;
}

export async function generateOpenAIHighlightClips(args: LongHighlightArgs): Promise<ClipResult[]> {
  const output = await runPipeline({
    mode: "long",
    inputs: [args.sourceUrl],
    clip_count: args.clipCount,
    duration_type: args.durationType,
    aspect_ratio: args.aspectRatio,
    transition_style: args.transitionStyle || "classic",
    title: args.title || "",
    prompt: args.prompt || "",
    language: args.language || "",
  }, args.onProgress);
  return uploadClips(output.clips || [], args.aspectRatio);
}

export async function generateOpenAIMultiRemixClips(args: MultiRemixArgs): Promise<ClipResult[]> {
  const output = await runPipeline({
    mode: "multi",
    inputs: args.sourceUrls,
    clip_count: args.clipCount,
    duration_type: args.durationType,
    aspect_ratio: args.aspectRatio,
    transition_style: args.transitionStyle || "classic",
    title: args.title || "",
    prompt: args.prompt || "",
    language: args.language || "",
  }, args.onProgress);
  return uploadClips(output.clips || [], args.aspectRatio);
}
