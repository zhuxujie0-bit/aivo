"use client";
// ──────────────────────────────────────────────────────────────────────────
// tour-bus — a tiny global signal for "is the guided tour running right now".
//
// The full-site tour spans routes and needs unrelated components (the WeChat QR
// popup, the version modal, the first-time hint, …) to hide themselves while it
// runs, without threading props through the whole tree. A module-level flag +
// a window event does that: the tour calls setTourActive(true/false); any
// component reads it live via useTourActive().
// ──────────────────────────────────────────────────────────────────────────
import { useEffect, useState } from "react";

let _active = false;
const EVT = "engintel:tour-active";

/** Called by the tour controller on start/finish/skip. */
export function setTourActive(active: boolean): void {
  _active = active;
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent(EVT, { detail: active }));
  }
}

/** Imperative read (for non-React call sites). */
export function isTourActive(): boolean {
  return _active;
}

/** React hook — re-renders when the tour starts/stops. */
export function useTourActive(): boolean {
  const [active, setActive] = useState(_active);
  useEffect(() => {
    const onChange = (e: Event) => setActive(Boolean((e as CustomEvent).detail));
    window.addEventListener(EVT, onChange);
    setActive(_active); // sync in case it changed before mount
    return () => window.removeEventListener(EVT, onChange);
  }, []);
  return active;
}
