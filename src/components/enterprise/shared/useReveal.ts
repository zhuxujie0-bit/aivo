"use client";

import { useEffect, useRef } from "react";

/**
 * useReveal — adds `is-in` to the element once it scrolls into view, driving the
 * `.et-reveal` CSS transition (fade + rise). One-shot (unobserves after reveal)
 * so the scroll narrative reads as a deliberate entrance, not a flicker on every
 * pass. Honors prefers-reduced-motion via the CSS rule (element stays visible).
 *
 * The landing scrolls inside <body> (globals.css sets html,body{height:100%}),
 * so window-rooted observers fire fine since IntersectionObserver uses the
 * viewport regardless of which element is the scroll container.
 */
export function useReveal<T extends HTMLElement = HTMLDivElement>(options?: {
  threshold?: number;
  rootMargin?: string;
  delay?: number;
}) {
  const ref = useRef<T>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;

    if (typeof IntersectionObserver === "undefined") {
      el.classList.add("is-in");
      return;
    }

    const io = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            if (options?.delay) {
              el.style.transitionDelay = `${options.delay}ms`;
            }
            el.classList.add("is-in");
            io.unobserve(el);
          }
        });
      },
      {
        threshold: options?.threshold ?? 0.16,
        rootMargin: options?.rootMargin ?? "0px 0px -8% 0px",
      }
    );

    io.observe(el);
    return () => io.disconnect();
  }, [options?.threshold, options?.rootMargin, options?.delay]);

  return ref;
}
