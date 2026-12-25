"use client";

import { useEffect, useRef, useState } from "react";

interface SceneHandle {
  resize(): void;
  destroy(): void;
}

/** Mounts a WebGL scene into a host element and reports whether it could run. */
export function useScene<T extends SceneHandle>(create: (canvas: HTMLCanvasElement, fontFamily: string, reducedMotion: boolean) => Promise<T>) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const sceneRef = useRef<T | null>(null);
  const createRef = useRef(create);
  const [status, setStatus] = useState<"loading" | "ready" | "static">("loading");

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    let cancelled = false;
    // A fresh canvas per mount: a disposed WebGL context can't be reused.
    const canvas = document.createElement("canvas");
    canvas.style.cssText = "display:block;width:100%;height:100%";
    host.appendChild(canvas);
    createRef.current(canvas, getComputedStyle(host).fontFamily, window.matchMedia("(prefers-reduced-motion: reduce)").matches).then(
      (scene) => {
        if (cancelled) return scene.destroy();
        sceneRef.current = scene;
        setStatus("ready");
      },
      (error: unknown) => {
        console.error(error);
        if (!cancelled) setStatus("static");
      }
    );
    const observer = new ResizeObserver(() => sceneRef.current?.resize());
    observer.observe(host);
    return () => {
      cancelled = true;
      observer.disconnect();
      sceneRef.current?.destroy();
      sceneRef.current = null;
      canvas.remove();
    };
  }, []);

  return { hostRef, sceneRef, status };
}
