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
import { open } from "@/lib/seal";

type FalImageOutput = {
  images?: Array<{ url?: string; content_type?: string }>;
  image?: { url?: string; content_type?: string };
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
  data: FalImageOutput | undefined,
  model: string,
): { outputUrls: string[]; mimeType?: string; model: string } {
  const images = data?.images ?? (data?.image ? [data.image] : []);
  const outputUrls = images
    .map((image) => image.url?.trim() ?? "")
    .filter((url) => isAllowedOutputUrl(url));
  if (!outputUrls.length) {
    throw new Error("Provider returned no allowed output URLs");
  }
  const mimeType = images.find((image) => image.content_type)?.content_type;
  return { outputUrls, ...(mimeType ? { mimeType } : {}), model };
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
      const output = await getFalQueueResult<FalImageOutput>(
        existing.providerModel,
        existing.providerRequestId,
        credentials,
      );
      let result: ReturnType<typeof normalizeOutput>;
      try {
        result = normalizeOutput(output.data, existing.providerModel);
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
