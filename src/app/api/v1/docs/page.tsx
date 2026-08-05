import { notFound } from "next/navigation";
import { SwaggerClient } from "./swagger-client";

export const dynamic = "force-dynamic";

export default function ServiceMediaDocsPage() {
  if (process.env.AIVO_OPENAPI_DOCS_ENABLED !== "true") {
    notFound();
  }

  return <SwaggerClient />;
}
