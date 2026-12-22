"use client";

import { useEffect, useRef } from "react";

export function SiteBackground() {
  const layer = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const background = layer.current;
    if (!background) return;

    const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
    let frame = 0;
    let fade = 0;

    function hide() {
      window.cancelAnimationFrame(frame);
      window.clearTimeout(fade);
      background?.removeAttribute("data-active");
    }

    function follow(event: PointerEvent) {
      if (motion.matches || (event.type === "pointermove" && event.pointerType === "touch")) return;

      window.cancelAnimationFrame(frame);
      window.clearTimeout(fade);
      frame = window.requestAnimationFrame(() => {
        background?.style.setProperty("--glow-x", `${event.clientX}px`);
        background?.style.setProperty("--glow-y", `${event.clientY}px`);
        background?.setAttribute("data-active", "");
      });

      if (event.pointerType === "touch") fade = window.setTimeout(hide, 700);
    }

    function leave(event: PointerEvent) {
      if (event.pointerType !== "touch" && !event.relatedTarget) hide();
    }

    window.addEventListener("pointermove", follow, { passive: true });
    window.addEventListener("pointerdown", follow, { passive: true });
    window.addEventListener("pointerout", leave);
    window.addEventListener("blur", hide);
    motion.addEventListener("change", hide);

    return () => {
      hide();
      window.removeEventListener("pointermove", follow);
      window.removeEventListener("pointerdown", follow);
      window.removeEventListener("pointerout", leave);
      window.removeEventListener("blur", hide);
      motion.removeEventListener("change", hide);
    };
  }, []);

  return <div ref={layer} className="site-background" aria-hidden="true"><div className="site-background-glow" /></div>;
}
