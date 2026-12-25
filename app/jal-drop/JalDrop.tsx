"use client";

import { useEffect, useRef, type PointerEvent } from "react";
import JalHeader from "../jal-shared/JalHeader";
import { useScene } from "../jal-shared/useScene";

const load = (...args: Parameters<typeof import("./drop-scene").createDropScene>) => import("./drop-scene").then((m) => m.createDropScene(...args));

// Each caption shows between two scroll positions (0..1).
const CAPTIONS = [
  { from: 0.45, to: 0.57, title: "Water gave it the shape", body: "Galio, a tall basin mixer with the bend of a falling stream." },
  { from: 0.62, to: 0.765, title: "A line that never breaks", body: "Lever, shoulder and spout read as one piece of poured metal." },
  { from: 0.83, to: 1.01, title: "One form, four finishes", body: "Chrome, black, gold and rose gold. From JAL, making bathroom fittings in India since 1989." },
];

export default function JalDrop() {
  const { hostRef, sceneRef, status } = useScene(load);
  const rootRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    const captions = [...root.querySelectorAll<HTMLElement>("[data-from]")];
    const update = () => {
      const p = Math.min(1, Math.max(0, -root.getBoundingClientRect().top / Math.max(1, root.offsetHeight - window.innerHeight)));
      sceneRef.current?.scroll(p);
      for (const el of captions) el.dataset.on = String(p >= Number(el.dataset.from) && p <= Number(el.dataset.to));
    };
    update();
    window.addEventListener("scroll", update, { passive: true });
    window.addEventListener("resize", update);
    return () => {
      window.removeEventListener("scroll", update);
      window.removeEventListener("resize", update);
    };
  }, [sceneRef, status]);

  const handleMove = (e: PointerEvent<HTMLElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    sceneRef.current?.pointer(e.clientX - r.left, e.clientY - r.top);
  };

  if (status === "static") {
    return (
      <div className="relative min-h-svh bg-[#e4eef1] px-5 pt-28 pb-16 text-[#09304c] lg:px-9">
        <JalHeader current="/jal-drop" />
        <h1 className="text-[clamp(64px,12vw,180px)] leading-[0.95] font-semibold tracking-[-0.045em]">One drop</h1>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/jal/galio-chrome.webp" alt="Galio tall basin mixer in chrome" className="mx-auto w-full max-w-xl" />
        {CAPTIONS.map((c) => (
          <div key={c.title} className="mt-10 max-w-md">
            <h2 className="text-3xl font-semibold tracking-tight">{c.title}</h2>
            <p className="mt-3 text-lg leading-snug">{c.body}</p>
          </div>
        ))}
      </div>
    );
  }

  return (
    <div ref={rootRef} className="relative h-[720svh] bg-[#e4eef1] text-[#09304c]">
      <section onPointerMove={handleMove} className="sticky top-0 h-svh min-h-[560px] overflow-hidden">
        <div ref={hostRef} aria-hidden className={`absolute inset-0 transition-opacity duration-700 ${status === "ready" ? "opacity-100" : "opacity-0"}`} />
        <div aria-hidden className="pointer-events-none absolute inset-x-0 top-0 h-28 bg-gradient-to-b from-[#e4eef1] via-[#e4eef1]/70 to-transparent" />
        <JalHeader current="/jal-drop" />
        <h1 className="sr-only">One drop</h1>

        <p data-from="-1" data-to="0.05" data-on="true" className="absolute inset-x-5 bottom-10 text-center text-[17px] font-medium transition-opacity duration-500 data-[on=false]:opacity-0">
          Scroll to see what it becomes
        </p>
        {CAPTIONS.map((c, i) => (
          <div
            key={c.title}
            data-from={c.from}
            data-to={c.to}
            data-on="false"
            className={`absolute transition-[opacity,translate] duration-700 data-[on=false]:translate-y-6 data-[on=false]:opacity-0 ${
              i === 2
                ? "inset-x-5 top-24 max-lg:[@media(max-height:720px)]:top-[84px] mx-auto max-w-[640px] text-center lg:top-[104px]"
                : "right-5 left-5 max-lg:top-24 max-lg:[@media(max-height:720px)]:top-[84px] lg:top-1/2 lg:right-9 lg:left-auto lg:w-[400px] lg:-translate-y-1/2 lg:data-[on=false]:-translate-y-[42%]"
            }`}
          >
            <h2 className="max-lg:[@media(max-height:720px)]:text-[29px] text-[clamp(34px,4.3vw,62px)] leading-[1.02] font-semibold tracking-[-0.035em] text-balance">{c.title}</h2>
            <p className={`mt-4 max-lg:[@media(max-height:720px)]:mt-2 max-lg:[@media(max-height:720px)]:text-[15px] text-balance text-[17px] leading-snug lg:text-lg ${i === 2 ? "mx-auto max-w-[430px]" : "max-w-[340px]"}`}>{c.body}</p>
          </div>
        ))}
      </section>
    </div>
  );
}
