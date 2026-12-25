"use client";

import { useEffect, useRef, useState, type PointerEvent } from "react";
import { createWaterEngine, type WaterEngine } from "./water-engine";

const NAV = ["Faucets", "Showers", "Wellness", "Sanitaryware"];

const FINISHES = [
  { name: "Chrome", src: "/jal/galio-chrome.webp", swatch: "linear-gradient(135deg,#fff,#8d979c 55%,#dfe5e8)" },
  { name: "Black", src: "/jal/galio-black.webp", swatch: "linear-gradient(135deg,#7d8082,#2f3133)" },
  { name: "Gold", src: "/jal/galio-gold.webp", swatch: "linear-gradient(135deg,#dccb96,#8f7a42)" },
  { name: "Rose gold", src: "/jal/galio-rose.webp", swatch: "linear-gradient(135deg,#e2b48e,#99663f)" },
];

// Anything marked data-float turns white once the water line passes it.
const FLOAT = "transition-colors duration-500 text-[#09304c] data-[wet=true]:text-white";

export default function JalHero() {
  const sectionRef = useRef<HTMLElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const titleRef = useRef<HTMLHeadingElement | null>(null);
  const leverRef = useRef<HTMLButtonElement | null>(null);
  const engineRef = useRef<WaterEngine | null>(null);
  const [status, setStatus] = useState<"loading" | "ready" | "static">("loading");
  const [open, setOpen] = useState(false);
  const [sound, setSound] = useState(false);
  const [finish, setFinish] = useState(0);

  useEffect(() => {
    const section = sectionRef.current;
    const canvas = canvasRef.current;
    const title = titleRef.current;
    if (!section || !canvas || !title) return;

    let cancelled = false;
    let floats: { el: HTMLElement; y: number }[] = [];
    const measure = () => {
      const top = section.getBoundingClientRect().top;
      floats = [...section.querySelectorAll<HTMLElement>("[data-float]")].map((el) => {
        const r = el.getBoundingClientRect();
        return { el, y: r.top - top + r.height * 0.4 };
      });
    };

    createWaterEngine({
      canvas,
      finishes: FINISHES.map((f) => f.src),
      fontFamily: getComputedStyle(title).fontFamily,
      reducedMotion: window.matchMedia("(prefers-reduced-motion: reduce)").matches,
      onLayout: ({ tapX, tapY, tapSize }) => {
        measure();
        const lever = leverRef.current;
        if (!lever) return;
        lever.style.left = `${tapX + tapSize * 0.23}px`;
        lever.style.top = `${tapY + tapSize * 0.06}px`;
        lever.style.width = `${tapSize * 0.57}px`;
        lever.style.height = `${tapSize * 0.2}px`;
      },
      onLevel: (y) => {
        for (const f of floats) {
          const wet = String(f.y > y);
          if (f.el.dataset.wet !== wet) f.el.dataset.wet = wet;
        }
      },
    }).then(
      (engine) => {
        if (cancelled) return engine.destroy();
        engineRef.current = engine;
        setStatus("ready");
      },
      (error: unknown) => {
        console.error(error);
        if (!cancelled) setStatus("static");
      }
    );

    const observer = new ResizeObserver(() => engineRef.current?.resize());
    observer.observe(canvas);
    return () => {
      cancelled = true;
      observer.disconnect();
      engineRef.current?.destroy();
      engineRef.current = null;
    };
  }, []);

  const toggleTap = () => {
    engineRef.current?.setOpen(!open);
    setOpen(!open);
  };
  const toggleSound = () => {
    engineRef.current?.setSound(!sound);
    setSound(!sound);
  };
  const pickFinish = (i: number) => {
    engineRef.current?.setFinish(i);
    setFinish(i);
  };
  const handlePointer = (e: PointerEvent<HTMLElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    engineRef.current?.pointer(e.clientX - r.left, e.clientY - r.top);
  };

  const isStatic = status === "static";

  return (
    <section
      ref={sectionRef}
      onPointerMove={handlePointer}
      className="relative isolate h-svh min-h-[600px] w-full overflow-hidden bg-[#dbe6e9]"
    >
      <canvas
        ref={canvasRef}
        aria-hidden
        className={`absolute inset-0 h-full w-full transition-opacity duration-700 ${
          status === "ready" ? "opacity-100" : "opacity-0"
        }`}
      />

      {/* The canvas draws the headline so it can refract; this one is for readers and the fallback. */}
      <h1
        ref={titleRef}
        className={
          isStatic
            ? "absolute top-24 left-5 z-10 text-[clamp(64px,11.6vw,180px)] leading-[0.93] font-semibold tracking-[-0.045em] text-[#09304c] lg:left-9"
            : "sr-only"
        }
      >
        Precision
        <br /> in every
        <br /> drop
      </h1>
      {isStatic && (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={FINISHES[finish].src}
          alt={`Galio tall basin mixer in ${FINISHES[finish].name}`}
          className="absolute right-0 -bottom-[5%] h-[70%] lg:h-full"
        />
      )}

      <header className="absolute inset-x-0 top-0 z-20 flex h-20 items-center justify-between px-5 text-[#09304c] lg:px-9">
        <a href="#" aria-label="JAL Bath Fittings">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/jal/logo.svg" alt="" width={76} height={31} />
        </a>
        <nav className="hidden gap-9 text-[15px] font-medium md:flex">
          {NAV.map((item) => (
            <a key={item} href="#" className="underline-offset-[6px] hover:underline">
              {item}
            </a>
          ))}
        </nav>
        <a href="#" className="text-[15px] font-semibold underline-offset-[6px] hover:underline">
          Find a dealer
        </a>
      </header>

      {!isStatic && (
        <button
          ref={leverRef}
          type="button"
          tabIndex={-1}
          aria-hidden
          onClick={toggleTap}
          className="absolute z-10 cursor-pointer"
        />
      )}

      <div className="absolute inset-x-5 bottom-6 z-20 flex flex-wrap items-end justify-between gap-x-10 gap-y-5 lg:inset-x-9 lg:bottom-9">
        <div className="flex items-center gap-6">
          {!isStatic && (
            <button
              type="button"
              onClick={toggleTap}
              aria-pressed={open}
              disabled={status !== "ready"}
              data-float
              className="h-14 min-w-[164px] cursor-pointer rounded-full bg-[#09304c] px-7 text-base font-semibold text-white transition-colors duration-500 hover:bg-[#007f8d] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-current data-[wet=true]:bg-white data-[wet=true]:text-[#09304c] data-[wet=true]:hover:bg-[#d3f1f4]"
            >
              {open ? "Close the tap" : "Open the tap"}
            </button>
          )}
          <p data-float className={`hidden max-w-[250px] text-[15px] leading-snug lg:block ${FLOAT}`}>
            Galio tall basin mixer. Bathroom fittings made in India since 1989.
          </p>
        </div>

        <div data-float className={`flex items-center gap-5 ${FLOAT}`}>
          <div role="radiogroup" aria-label="Finish" className="flex items-center gap-1">
            {FINISHES.map((f, i) => (
              <button
                key={f.name}
                type="button"
                role="radio"
                aria-checked={finish === i}
                aria-label={f.name}
                onClick={() => pickFinish(i)}
                className={`grid size-11 cursor-pointer place-items-center rounded-full border-2 transition-colors ${
                  finish === i ? "border-current" : "border-transparent hover:border-current/40"
                }`}
              >
                <span className="size-7 rounded-full" style={{ background: f.swatch }} />
              </button>
            ))}
          </div>
          <span className="hidden w-[74px] text-[15px] font-medium sm:block">{FINISHES[finish].name}</span>
          {!isStatic && (
            <button
              type="button"
              onClick={toggleSound}
              aria-pressed={sound}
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
