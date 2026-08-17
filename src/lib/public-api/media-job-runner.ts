import {
  cancelFalQueueRequest,
  getFalQueueResult,
  getFalQueueStatus,
} from "@/lib/fal-queue";
import { resolveMediaProviderForUseCase } from "@/lib/media-provider-config";
import { isSafePublicHttpsUrl } from "@/lib/url-guard";
import {
  findPublicMediaJob,
  setPublicMediaJobFailed,
  setPublicMediaJobSucceeded,
  touchPublicMediaJobPoll,
  withLockedPublicMediaJob,
  type PublicMediaJobRecord,
} from "@/lib/public-api/media-job-store";
import type { CreateVideoJobCommand } from "@/lib/public-api/contracts";
import { open } from "@/lib/seal";

type FalMediaOutput = {
  images?: Array<{ url?: string; content_type?: string }>;
  image?: { url?: string; content_type?: string };
  video?: { url?: string; content_type?: string } | string;
  videos?: Array<{ url?: string; content_type?: string } | string>;
  video_url?: string;
};

const MAX_PROVIDER_RUN_MS = 30 * 60 * 1000;

function allowedOutputHosts(): string[] {
  const configured = process.env.AIVO_PUBLIC_MEDIA_OUTPUT_HOSTS?.split(",")
    .map((host) => host.trim().toLowerCase())
    .filter(Boolean);
  return configured?.length ? configured : ["fal.media"];
}

function isAllowedOutputUrl(url: string): boolean {
  if (!isSafePublicHttpsUrl(url)) return false;
  const host = new URL(url).hostname.toLowerCase();
  return allowedOutputHosts().some(
    (allowed) => host === allowed || host.endsWith(`.${allowed}`),
  );
}

function normalizeOutput(
  data: FalMediaOutput | undefined,
  model: string,
  job: PublicMediaJobRecord,
): {
  outputUrls: string[];
  mimeType?: string;
  model: string;
  generationParameters?: Record<string, string | number>;
} {
  const outputs =
    job.operation === "poster"
      ? data?.images ?? (data?.image ? [data.image] : [])
      : [
          ...(data?.videos ?? []),
          ...(data?.video ? [data.video] : []),
          ...(data?.video_url ? [data.video_url] : []),
        ];
  const outputUrls = outputs
    .map((output) =>
      typeof output === "string" ? output.trim() : output.url?.trim() ?? "",
    )
    .filter((url) => isAllowedOutputUrl(url));
  if (!outputUrls.length) {
    throw new Error("Provider returned no allowed output URLs");
  }
  const mimeType = outputs.find(
    (output): output is { url?: string; content_type?: string } =>
      typeof output !== "string" && !!output.content_type,
  )?.content_type;
  const generationParameters =
    job.operation === "poster"
      ? undefined
      : (() => {
          const request = job.request as CreateVideoJobCommand;
          return {
            operation: request.operation,
            aspectRatio: request.request.aspectRatio,
            duration: request.request.duration,
          };
        })();
  return {
    outputUrls,
    ...(mimeType || job.operation !== "poster"
      ? { mimeType: mimeType ?? "video/mp4" }
      : {}),
    model,
    ...(generationParameters ? { generationParameters } : {}),
  };
}

export async function refreshPublicMediaJob(
  clientId: string,
  id: string,
): Promise<PublicMediaJobRecord | null> {
  const existing = await findPublicMediaJob(clientId, id);
  if (!existing || !existing.providerRequestId || !existing.providerModel) {
    return existing;
  }
  if (
    existing.state === "succeeded" ||
    existing.state === "failed" ||
    existing.state === "cancelled"
  ) {
    return existing;
  }

  try {
    let credentials: string | undefined;
    if (existing.providerCredentialToken) {
      credentials = open(existing.providerCredentialToken) ?? undefined;
      if (!credentials) {
        await withLockedPublicMediaJob(clientId, id, async (db, locked) => {
          if (locked.state === "queued" || locked.state === "running") {
            await setPublicMediaJobFailed(
              db,
              locked.id,
              "AIVO_PROVIDER_CREDENTIAL_UNAVAILABLE",
              "Provider credential could not be restored",
            );
          }
        });
        return findPublicMediaJob(clientId, id);
      }
    } else {
      // Compatibility path for jobs created before credentials were pinned.
      const provider = await resolveMediaProviderForUseCase(
        existing.request.request.imageUrls.length
          ? "ai-tool-image-edit"
          : "media-poster",
      );
      credentials = provider?.apiKey;
    }
    const status = await getFalQueueStatus(
      existing.providerModel,
      existing.providerRequestId,
      credentials,
    );
    await touchPublicMediaJobPoll(clientId, id);
    if (status.status === "FAILED") {
      await withLockedPublicMediaJob(clientId, id, async (db, locked) => {
        if (locked.state === "queued" || locked.state === "running") {
          await setPublicMediaJobFailed(
            db,
            locked.id,
            "PROVIDER_TASK_FAILED",
            "Provider task failed",
          );
        }
      });
    } else if (status.status === "COMPLETED") {
      const output = await getFalQueueResult<FalMediaOutput>(
        existing.providerModel,
        existing.providerRequestId,
        credentials,
      );
      let result: ReturnType<typeof normalizeOutput>;
      try {
        result = normalizeOutput(output.data, existing.providerModel, existing);
      } catch (error) {
        await withLockedPublicMediaJob(clientId, id, async (db, locked) => {
          if (locked.state === "queued" || locked.state === "running") {
            await setPublicMediaJobFailed(
              db,
              locked.id,
              "AIVO_PROVIDER_OUTPUT_INVALID",
              "Provider returned an invalid or unsupported output",
            );
          }
        });
        console.error("[public-media-api] provider output rejected", {
          id,
          error: error instanceof Error ? error.message : String(error),
        });
        return findPublicMediaJob(clientId, id);
      }
      await withLockedPublicMediaJob(clientId, id, async (db, locked) => {
        if (locked.state === "queued" || locked.state === "running") {
          await setPublicMediaJobSucceeded(db, locked.id, result);
        }
      });
    } else if (
      Date.now() - Date.parse(existing.createdAt) >= MAX_PROVIDER_RUN_MS
    ) {
      // A provider task is terminal locally only after cancellation succeeds.
      // Client polling frequency must never create a refundable timeout.
      await cancelFalQueueRequest(
        existing.providerModel,
        existing.providerRequestId,
        credentials,
      );
      await withLockedPublicMediaJob(clientId, id, async (db, locked) => {
        if (locked.state === "queued" || locked.state === "running") {
          await setPublicMediaJobFailed(
            db,
            locked.id,
            "AIVO_PROVIDER_TIMEOUT",
            "Provider task exceeded the maximum processing window",
          );
        }
      });
    }
  } catch (error) {
    await touchPublicMediaJobPoll(clientId, id).catch(() => undefined);
    console.error("[public-media-api] status refresh failed", {
      id,
      error: error instanceof Error ? error.message : String(error),
    });
  }
  return findPublicMediaJob(clientId, id);
}
