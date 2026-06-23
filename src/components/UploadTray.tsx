"use client";

import React from "react";
import type { UploadedFile, UploadKind } from "./videoRouting";
import { UPLOAD_CAPS } from "./videoRouting";

const FONT = "'Noto Sans SC', sans-serif";

const KIND_LABEL: Record<UploadKind, string> = {
  image: "图片",
  audio: "音频",
  video: "视频",
};

/**
 * Horizontal thumbnail strip for the multi-modal composer.
 * - image: shows the thumbnail
 * - video: shows the thumbnail (poster frame via <video>) with a play glyph
 * - audio: shows a waveform-ish chip with the file name
 * Each item has a per-item remove ✕ and a per-kind counter is shown at the end.
 * Brand-locked palette only (cards #1a1a2e, purple var(--et-accent)).
 */
export default function UploadTray({
  files,
  onRemove,
}: {
  files: UploadedFile[];
  onRemove: (id: string) => void;
}) {
  if (files.length === 0) return null;

  const counts = files.reduce(
    (acc, f) => {
      acc[f.kind] = (acc[f.kind] ?? 0) + 1;
      return acc;
    },
    {} as Record<UploadKind, number>
  );

  return (
    <div
      style={{
        display: "flex",
        gap: 8,
        alignItems: "center",
        flexWrap: "wrap",
        padding: "6px 12px 2px",
      }}
    >
      {files.map((f) => (
        <div
          key={f.id}
          style={{
            position: "relative",
            width: f.kind === "audio" ? "auto" : 48,
            height: 48,
            flexShrink: 0,
            borderRadius: 8,
            overflow: "hidden",
            background: "rgba(var(--et-ink-rgb),0.05)",
            border: "1px solid rgba(var(--et-ink-rgb),0.1)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          {f.kind === "image" && (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={f.preview}
              alt={f.name}
              style={{ width: "100%", height: "100%", objectFit: "cover" }}
            />
          )}

          {f.kind === "video" && (
            <>
              <video
                src={f.preview}
                muted
                playsInline
                preload="metadata"
                style={{ width: "100%", height: "100%", objectFit: "cover" }}
              />
              <div
                style={{
                  position: "absolute",
                  inset: 0,
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  pointerEvents: "none",
                }}
              >
                <svg width="16" height="16" viewBox="0 0 24 24" fill="#fff" opacity={0.9}>
                  <polygon points="8 5 19 12 8 19 8 5" />
                </svg>
              </div>
            </>
          )}

          {f.kind === "audio" && (
            <div
              style={{
                display: "flex",
                alignItems: "center",
                gap: 6,
                padding: "0 10px",
                height: "100%",
                maxWidth: 130,
              }}
            >
              <svg width="14" height="14" fill="none" stroke="#b8a8ff" strokeWidth="1.8" viewBox="0 0 24 24">
                <path d="M9 18V5l12-2v13" />
                <circle cx="6" cy="18" r="3" />
                <circle cx="18" cy="16" r="3" />
              </svg>
              <span
                style={{
                  fontSize: 10,
                  color: "rgba(var(--et-ink-rgb),0.6)",
                  fontFamily: FONT,
                  whiteSpace: "nowrap",
                  overflow: "hidden",
                  textOverflow: "ellipsis",
                }}
              >
                {f.name}
              </span>
            </div>
          )}

          {/* per-item uploading spinner */}
          {f.uploading && (
            <div
              style={{
                position: "absolute",
                inset: 0,
                background: "rgba(0,0,0,0.55)",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                zIndex: 2,
              }}
            >
              <div
                style={{
                  width: 12,
                  height: 12,
                  border: "1.5px solid rgba(var(--et-ink-rgb),0.3)",
                  borderTopColor: "#fff",
                  borderRadius: "50%",
                  animation: "spin 0.7s linear infinite",
                }}
              />
            </div>
          )}

          {/* remove ✕ */}
          <button
            onClick={(e) => {
              e.stopPropagation();
              onRemove(f.id);
            }}
            aria-label="移除"
            style={{
              position: "absolute",
              top: 1,
              right: 1,
              width: 16,
              height: 16,
              borderRadius: "50%",
              border: "none",
              background: "rgba(0,0,0,0.65)",
              color: "#fff",
              fontSize: 10,
              lineHeight: 1,
              cursor: "pointer",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              zIndex: 3,
              padding: 0,
            }}
          >
            ✕
          </button>
        </div>
      ))}

      {/* per-kind counter */}
      <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
        {(Object.keys(counts) as UploadKind[]).map((k) => (
          <span
            key={k}
            style={{
              fontSize: 9,
              color: "rgba(var(--et-ink-rgb),0.4)",
              background: "rgba(var(--et-ink-rgb),0.05)",
              border: "1px solid rgba(var(--et-ink-rgb),0.08)",
              borderRadius: 999,
              padding: "2px 7px",
              fontFamily: FONT,
              whiteSpace: "nowrap",
            }}
          >
            {KIND_LABEL[k]} {counts[k]}/{UPLOAD_CAPS[k]}
          </span>
        ))}
      </div>
    </div>
  );
}
