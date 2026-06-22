"use client";

/**
 * AmbientScene — DEPRECATED / neutralized.
 *
 * The landing background ("AI circuit-board world") now lives inline in
 * src/app/EnterpriseHome.tsx as <CircuitBackdrop/> — a dependency-free SVG with
 * no external module to delete/404. This file no longer imports the old WebGL
 * Scene3D (which required uninstalled @react-three/* packages) and renders
 * nothing; it is kept only so any stale import path resolves without error.
 */

export function AmbientScene() {
  return null;
}
