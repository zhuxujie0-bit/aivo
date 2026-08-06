import { ServiceMediaError } from "@/lib/service-media/contracts";

type JsonRequest = Pick<Request, "json">;

export type MediaJobRoute = "service-media" | "legacy-public-poster";

export async function withServiceMediaJsonBody<T>(
  request: JsonRequest,
  handleBody: (body: unknown) => Promise<T>,
): Promise<T> {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    throw new ServiceMediaError("VALIDATION_ERROR", 400, "Request body must be valid JSON");
  }
  return handleBody(body);
}

export function classifyMediaJobRoute(id: string, workspace: string | null): MediaJobRoute {
  const hasWorkspaceHeader = workspace !== null;
  if (!hasWorkspaceHeader && id.startsWith("smj_")) {
    throw new ServiceMediaError("VALIDATION_ERROR", 400, "X-AIVO-Workspace is required for service media jobs");
  }
  return hasWorkspaceHeader ? "service-media" : "legacy-public-poster";
}
