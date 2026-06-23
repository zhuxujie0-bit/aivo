"use client";

import { useEffect, useRef, useState } from "react";

// Mux HLS stream + matching poster frame (no black flash before playback).
const PLAYBACK_ID = "Kec29dVyJgiPdtWaQtPuEiiGHkJIYQAVUJcNiIHUYeo";
const SRC = `https://stream.mux.com/${PLAYBACK_ID}.m3u8`;
const POSTER = `https://image.mux.com/${PLAYBACK_ID}/thumbnail.jpg?width=1920&fit_mode=preserve`;

/**
 * Ambient cinematic video backdrop for the hero.
 * - Native HLS on Safari, hls.js everywhere else (lazy-loaded, client only).
 * - Brand-tinted scrim + edge vignette + film grain keep it premium and text legible.
 * - Honors prefers-reduced-motion (holds on the poster frame, no playback).
 */
export function HeroVideoBackground() {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;

    const reduceMotion =
      typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

    if (reduceMotion) {
      // Hold on the poster frame — no autoplay, no library load.
      setReady(true);
      return;
    }

    const tryPlay = () => video.play().catch(() => {});

    // Safari / iOS play HLS natively.
    if (video.canPlayType("application/vnd.apple.mpegurl")) {
      video.src = SRC;
      video.addEventListener("loadeddata", () => setReady(true), { once: true });
      tryPlay();
      return;
    }

    // Everyone else: hls.js, loaded only on the client.
    let hls: import("hls.js").default | null = null;
    let cancelled = false;

    import("hls.js").then(({ default: Hls }) => {
      if (cancelled || !videoRef.current) return;
      if (Hls.isSupported()) {
        hls = new Hls({ enableWorker: true, lowLatencyMode: false, capLevelToPlayerSize: true });
        hls.loadSource(SRC);
        hls.attachMedia(videoRef.current);
        hls.on(Hls.Events.FRAG_BUFFERED, () => setReady(true));
        tryPlay();
      } else {
        // Last resort — let the browser try the URL directly.
        videoRef.current.src = SRC;
        setReady(true);
      }
    });

    return () => {
      cancelled = true;
      hls?.destroy();
    };
  }, []);

  return (
    <div
      aria-hidden
      className="hero-bg-stage"
      style={{
        position: "absolute",
        inset: 0,
        zIndex: 0,
        overflow: "hidden",
        pointerEvents: "none",
      }}
    >
      {/* The footage — slow ambient zoom so it feels alive, never busy */}
      <video
        ref={videoRef}
        poster={POSTER}
        muted
        loop
        playsInline
        autoPlay
        preload="auto"
        className="hero-bg-video"
        style={{
          position: "absolute",
          inset: 0,
          width: "100%",
          height: "100%",
          objectFit: "cover",
          opacity: ready ? 0.6 : 0.42,
          transition: "opacity 1.2s ease",
          filter: "saturate(1.05) contrast(1.02)",
        }}
      />

      {/* Brand tint — folds the footage into the AIVO purple identity */}
      <div
        style={{
          position: "absolute",
          inset: 0,
          background:
            "linear-gradient(180deg, rgba(var(--et-accent-rgb),0.18) 0%, rgba(var(--et-accent-rgb),0.04) 30%, rgba(6,6,18,0) 55%)",
          mixBlendMode: "screen",
        }}
      />

      {/* Legibility scrim — darker top (nav/headline) and bottom, clearer middle */}
      <div
        style={{
          position: "absolute",
          inset: 0,
          background:
            "linear-gradient(180deg, rgba(6,6,18,0.82) 0%, rgba(6,6,18,0.5) 30%, rgba(6,6,18,0.55) 58%, rgba(6,6,18,0.97) 100%)",
        }}
      />

      {/* Edge vignette — melts the rectangle into the page */}
      <div
        style={{
          position: "absolute",
          inset: 0,
          background:
            "radial-gradient(ellipse 85% 75% at 50% 38%, rgba(6,6,18,0) 35%, rgba(6,6,18,0.55) 78%, rgba(6,6,18,0.95) 100%)",
        }}
      />

      {/* Film grain — kills banding, adds an expensive cinematic texture */}
      <div className="hero-bg-grain" />

      <style>{`
        .hero-bg-grain {
          position: absolute;
          inset: -50%;
          width: 200%;
          height: 200%;
          opacity: 0.05;
          pointer-events: none;
          background-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='160' height='160'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.9' numOctaves='2' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23n)'/%3E%3C/svg%3E");
          animation: heroGrainShift 0.6s steps(3) infinite;
        }
        .hero-bg-video {
          animation: heroSlowZoom 36s ease-in-out infinite alternate;
          transform-origin: 50% 45%;
        }
        @keyframes heroSlowZoom {
          from { transform: scale(1.04); }
          to   { transform: scale(1.12); }
        }
        @keyframes heroGrainShift {
          0%   { transform: translate(0, 0); }
          33%  { transform: translate(-3%, 2%); }
          66%  { transform: translate(2%, -2%); }
          100% { transform: translate(-2%, 1%); }
        }
        @media (prefers-reduced-motion: reduce) {
          .hero-bg-video { animation: none; transform: scale(1.06); }
          .hero-bg-grain { animation: none; }
        }
      `}</style>
    </div>
  );
}
