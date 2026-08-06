import { findServiceMediaJob, listServiceMediaEventsAfter, type ServiceMediaEvent } from "@/lib/service-media/store";
import type { AccountMediaPrincipal } from "@/lib/service-media/auth";
import { ServiceMediaError } from "@/lib/service-media/contracts";

const encoder = new TextEncoder();
const TERMINAL_STATES = new Set(["succeeded", "failed", "cancelled"]);

function serialize(event: ServiceMediaEvent): Uint8Array {
  const payload = {
    id: event.jobId,
    state: event.state,
    type: event.type,
    data: event.data,
    created_at: event.createdAt,
  };
  return encoder.encode(`id: ${event.id}\nevent: progress\ndata: ${JSON.stringify(payload)}\n\n`);
}

function pause(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    if (signal.aborted) return resolve();
    const timer = setTimeout(resolve, ms);
    signal.addEventListener("abort", () => {
      clearTimeout(timer);
      resolve();
    }, { once: true });
  });
}

/** A replayable, bounded-poll SSE stream. `lastEventId` maps to Last-Event-ID. */
export async function createServiceMediaEventStream(input: {
  principal: AccountMediaPrincipal;
  jobId: string;
  lastEventId: string | null;
  signal: AbortSignal;
}): Promise<ReadableStream<Uint8Array>> {
  const existing = await findServiceMediaJob(input.principal, input.jobId);
  if (!existing) throw new ServiceMediaError("JOB_NOT_FOUND", 404, "Media job was not found");

  return new ReadableStream<Uint8Array>({
    start(controller) {
      void (async () => {
        let lastEventId = input.lastEventId;
        let heartbeatAt = Date.now() + 15_000;
        try {
          while (!input.signal.aborted) {
            const events = await listServiceMediaEventsAfter(input.principal, input.jobId, lastEventId);
            for (const event of events) {
              controller.enqueue(serialize(event));
              lastEventId = event.id;
            }

            const job = await findServiceMediaJob(input.principal, input.jobId);
            if (!job) throw new ServiceMediaError("JOB_NOT_FOUND", 404, "Media job was not found");
            if (TERMINAL_STATES.has(job.state)) {
              controller.close();
              return;
            }

            if (Date.now() >= heartbeatAt) {
              controller.enqueue(encoder.encode(`: keepalive ${new Date().toISOString()}\n\n`));
              heartbeatAt = Date.now() + 15_000;
            }
            await pause(1_000, input.signal);
          }
          controller.close();
        } catch (error) {
          controller.error(error);
        }
      })();
    },
    cancel() {
      // Request.signal handles the polling loop; no provider task is cancelled
      // when an SSE client disconnects.
    },
  });
}
