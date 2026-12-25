"use client";

import { useEffect, useRef, useState, type MouseEvent, type PointerEvent } from "react";
import JalHeader from "../jal-shared/JalHeader";
import type { TapScene } from "./tap-scene";

const FINISHES = [
  { name: "Chrome", src: "/jal/galio-chrome.webp", swatch: "linear-gradient(135deg,#fff,#8d979c 55%,#dfe5e8)" },
  { name: "Black", src: "/jal/galio-black.webp", swatch: "linear-gradient(135deg,#7d8082,#2f3133)" },
  { name: "Gold", src: "/jal/galio-gold.webp", swatch: "linear-gradient(135deg,#dccb96,#8f7a42)" },
  { name: "Rose gold", src: "/jal/galio-rose.webp", swatch: "linear-gradient(135deg,#e2b48e,#99663f)" },
];

export default function JalHero3D() {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const titleRef = useRef<HTMLHeadingElement | null>(null);
  const sceneRef = useRef<TapScene | null>(null);
  const [status, setStatus] = useState<"loading" | "ready" | "static">("loading");
  const [open, setOpen] = useState(false);
  const [sound, setSound] = useState(false);
  const [finish, setFinish] = useState(0);

  useEffect(() => {
    const host = hostRef.current;
    const title = titleRef.current;
    if (!host || !title) return;
    let cancelled = false;
    // A fresh canvas per mount: a disposed WebGL context can't be reused.
    const canvas = document.createElement("canvas");
    canvas.style.cssText = "display:block;width:100%;height:100%";
    host.appendChild(canvas);

    import("./tap-scene")
      .then((m) => m.createTapScene(canvas, getComputedStyle(title).fontFamily, window.matchMedia("(prefers-reduced-motion: reduce)").matches))
      .then(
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

  const toggleTap = () => {
    sceneRef.current?.setOpen(!open);
    setOpen(!open);
  };
  const local = (e: MouseEvent<HTMLElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    return [e.clientX - r.left, e.clientY - r.top] as const;
  };
  const handleMove = (e: PointerEvent<HTMLElement>) => {
    const [x, y] = local(e);
    sceneRef.current?.pointer(x, y);
    e.currentTarget.style.cursor = sceneRef.current?.hitsTap(x, y) ? "pointer" : "";
  };
  const handleClick = (e: MouseEvent<HTMLElement>) => {
    if ((e.target as HTMLElement).closest("a,button")) return;
    if (sceneRef.current?.hitsTap(...local(e))) toggleTap();
  };
  const isStatic = status === "static";

  return (
    <section onPointerMove={handleMove} onClick={handleClick} className="relative isolate h-svh min-h-[600px] w-full overflow-hidden bg-[#041a24] text-white">
      <div ref={hostRef} aria-hidden className={`absolute inset-0 transition-opacity duration-1000 ${status === "ready" ? "opacity-100" : "opacity-0"}`} />

      {/* The scene draws the headline so the water can reflect it; this one is for readers and the fallback. */}
      <h1 ref={titleRef} className={isStatic ? "absolute top-24 left-5 text-[clamp(60px,11vw,170px)] leading-[0.92] font-semibold tracking-[-0.045em] lg:left-9" : "sr-only"}>
        Precision
        <br /> in every
        <br /> drop
      </h1>
      {isStatic && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={FINISHES[finish].src} alt={`Galio tall basin mixer in ${FINISHES[finish].name}`} className="absolute right-0 -bottom-[5%] h-[70%] lg:h-full" />
      )}

      <JalHeader current="/jal-3d" dark />

      <div aria-hidden className="pointer-events-none absolute inset-x-0 bottom-0 h-52 bg-gradient-to-t from-[#021019]/85 to-transparent" />
      <div className="pointer-events-none absolute inset-x-5 bottom-6 flex flex-wrap items-end justify-between gap-x-10 gap-y-5 lg:inset-x-9 lg:bottom-9 [&_button]:pointer-events-auto">
        <div className="flex items-center gap-6">
          {!isStatic && (
            <button
              type="button"
              onClick={toggleTap}
              aria-pressed={open}
              disabled={status !== "ready"}
              className="h-14 min-w-[164px] cursor-pointer rounded-full bg-white px-7 text-base font-semibold text-[#09304c] transition-colors hover:bg-[#c9f0f4] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-white"
            >
              {open ? "Close the tap" : "Open the tap"}
            </button>
          )}
          <p className="hidden max-w-[250px] text-[15px] leading-snug lg:block">Galio tall basin mixer. Bathroom fittings made in India since 1989.</p>
        </div>
        <div className="flex items-center gap-5">
          <div role="radiogroup" aria-label="Finish" className="flex items-center gap-1">
            {FINISHES.map((f, i) => (
              <button
                key={f.name}
                type="button"
                role="radio"
                aria-checked={finish === i}
                aria-label={f.name}
                onClick={() => {
                  sceneRef.current?.setFinish(i);
                  setFinish(i);
                }}
                className={`grid size-11 cursor-pointer place-items-center rounded-full border-2 transition-colors ${finish === i ? "border-white" : "border-transparent hover:border-white/40"}`}
              >
                <span className="size-7 rounded-full" style={{ background: f.swatch }} />
              </button>
            ))}
          </div>
          <span className="hidden w-[74px] text-[15px] font-medium sm:block">{FINISHES[finish].name}</span>
          {!isStatic && (
            <button
              type="button"
              aria-pressed={sound}
              onClick={() => {
                sceneRef.current?.setSound(!sound);
                setSound(!sound);
              }}
              className="h-11 cursor-pointer text-[15px] font-medium underline-offset-[6px] hover:underline"
            >
              {sound ? "Sound on" : "Sound off"}
            </button>
          )}
        </div>
      </div>
    </section>
  );
}
