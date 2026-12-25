"use client";

import { useEffect, useRef } from "react";

const log: string[] = [];
let hooked = false;

/** Adding ?check to the address shows what this device is doing. Nothing is sent anywhere. */
export default function DeviceCheck() {
  const boxRef = useRef<HTMLPreElement | null>(null);

  useEffect(() => {
    const box = boxRef.current;
    if (!box || !new URLSearchParams(window.location.search).has("check")) return;
    box.hidden = false;
    if (!hooked) {
      hooked = true;
      const add = (...args: unknown[]) => log.push(args.map((a) => (a instanceof Error ? `${a.name}: ${a.message}` : String(a))).join(" ").slice(0, 400));
      for (const kind of ["error", "warn"] as const) {
        const original = console[kind];
        console[kind] = (...args: unknown[]) => {
          add(...args);
          original.apply(console, args);
        };
      }
      window.addEventListener("error", (e) => add("Page error:", e.message));
      window.addEventListener("unhandledrejection", (e) => add("Rejected:", e.reason));
    }
    const began = performance.now();
    let raf = 0, frames = 0, shown = 0;
    const count = () => {
      frames++;
      raf = requestAnimationFrame(count);
    };
    raf = requestAnimationFrame(count);
    const timer = window.setInterval(() => {
      const canvas = document.querySelector("canvas"), gl = canvas?.getContext("webgl2"), info = gl?.getExtension("WEBGL_debug_renderer_info");
      box.textContent = [
        `CHECK 1  ${Math.round((performance.now() - began) / 1000)}s  ${window.location.pathname}`,
        `scene: ${!canvas ? "no canvas" : canvas.parentElement?.classList.contains("opacity-100") ? "running" : "NOT STARTED"}  fps: ${frames - shown}`,
        `3D: ${!gl ? "NONE" : gl.isContextLost() ? "LOST" : `ok, code ${gl.getError()}`}  draw size: ${canvas ? `${canvas.width}x${canvas.height}` : "-"}`,
        `graphics: ${gl && info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : "unknown"}`,
        `reduce motion: ${window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "ON" : "off"}  screen: ${window.innerWidth}x${window.innerHeight} @${window.devicePixelRatio}`,
        `browser: ${navigator.userAgent.match(/(SamsungBrowser|Chrome|Firefox|Version)\/[\d.]+/g)?.join(" ") ?? "unknown"}`,
        `messages: ${log.length}`,
        ...log.slice(0, 5),
      ].join("\n");
      shown = frames;
    }, 1000);
    return () => {
      cancelAnimationFrame(raf);
      window.clearInterval(timer);
    };
  }, []);

  return <pre ref={boxRef} hidden className="pointer-events-none fixed inset-x-2 top-20 z-50 rounded-lg bg-black/85 p-3 font-mono text-xs leading-normal break-words whitespace-pre-wrap text-white" />;
}
