"use client";

import SwaggerUI from "swagger-ui-react";
import "swagger-ui-react/swagger-ui.css";

/**
 * Swagger only calls the same AIVO origin. Authorization is entered by the
 * approved operator for a session and is deliberately not persisted.
 */
export function SwaggerClient() {
  return (
    <main className="min-h-screen bg-slate-100 px-4 py-6 text-slate-950 sm:px-8">
      <div className="mx-auto max-w-[1440px] overflow-hidden rounded-xl bg-white shadow-sm">
        <SwaggerUI
          url="/api/v1/openapi.json"
          persistAuthorization={false}
          docExpansion="list"
          defaultModelsExpandDepth={-1}
          displayRequestDuration
        />
      </div>
    </main>
  );
}
