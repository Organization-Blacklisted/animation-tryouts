"use client";

import { useEffect, useRef, useState, type PointerEvent } from "react";
import JalHeader from "../jal-shared/JalHeader";
import { useScene } from "../jal-shared/useScene";

const load = (...args: Parameters<typeof import("./rain-scene").createRainScene>) => import("./rain-scene").then((m) => m.createRainScene(...args));

export default function JalRain() {
  const { hostRef, sceneRef, status } = useScene(load);
  const [pinned, setPinned] = useState(false); // stopped with the button
  const [pressing, setPressing] = useState(false);
  const [sound, setSound] = useState(false);
  const lastX = useRef(0);
  const held = pinned || pressing;

  useEffect(() => {
    sceneRef.current?.hold(held);
  }, [held, sceneRef, status]);
  useEffect(() => {
    const up = (e: Event) => {
      setPressing(false);
      if (!(e instanceof window.PointerEvent) || e.pointerType !== "mouse") sceneRef.current?.leave();
    };
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", up);
    window.addEventListener("blur", up);
    return () => {
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", up);
      window.removeEventListener("blur", up);
    };
  }, [sceneRef]);

  const handleDown = (e: PointerEvent<HTMLElement>) => {
    if (e.button !== 0 || (e.target as HTMLElement).closest("a,button")) return;
    lastX.current = e.clientX;
    const r = e.currentTarget.getBoundingClientRect();
    sceneRef.current?.pointer(e.clientX - r.left, e.clientY - r.top);
    setPressing(true);
  };
  const handleMove = (e: PointerEvent<HTMLElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    sceneRef.current?.pointer(e.clientX - r.left, e.clientY - r.top);
    if (pressing) sceneRef.current?.drag(e.clientX - lastX.current);
    lastX.current = e.clientX;
  };
  const isStatic = status === "static";

  return (
    <section
      onPointerDown={handleDown}
      onPointerMove={handleMove}
      onPointerLeave={() => sceneRef.current?.leave()}
      onContextMenu={(e) => pressing && e.preventDefault()}
      className={`relative isolate h-svh min-h-[600px] w-full touch-pan-y overflow-hidden bg-[#04080b] text-white select-none ${pressing ? "cursor-grabbing" : "cursor-grab"}`}
    >
      <div ref={hostRef} aria-hidden className={`absolute inset-0 transition-opacity duration-1000 ${status === "ready" ? "opacity-100" : "opacity-0"}`} />
      <div aria-hidden className="pointer-events-none absolute inset-x-0 bottom-0 h-44 bg-gradient-to-t from-black/75 to-transparent" />
      <div aria-hidden className="pointer-events-none absolute inset-x-0 top-0 h-32 bg-gradient-to-b from-black/70 to-transparent" />
      <JalHeader current="/jal-rain" dark />
      <h1 className={isStatic ? "absolute top-28 left-5 text-[clamp(64px,13vw,200px)] leading-[0.93] font-semibold tracking-[-0.045em] lg:left-9" : "sr-only"}>
        Hold
        <br /> the rain
      </h1>

      <div className="pointer-events-none absolute inset-x-5 bottom-6 flex flex-wrap items-center justify-between gap-x-10 gap-y-4 lg:inset-x-9 lg:bottom-9 [&_button]:pointer-events-auto">
        <div className="flex items-center gap-6">
          {!isStatic && (
            <button
              type="button"
              aria-pressed={pinned}
              disabled={status !== "ready"}
              onClick={() => setPinned(!pinned)}
              className="h-14 min-w-[164px] cursor-pointer rounded-full bg-white px-7 text-base font-semibold text-[#09304c] transition-colors hover:bg-[#cdeaf6] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-white"
            >
              {pinned ? "Let it rain" : "Stop the rain"}
            </button>
          )}
          <p className="max-w-[270px] text-[15px] leading-snug max-sm:hidden">
            {isStatic ? "Slim Line overhead shower in stainless steel." : held ? "Drag left to send the water back up." : "Move through the rain to part it. Press and hold to stop time."}
          </p>
        </div>
        <div className="flex items-center gap-7 text-[15px] font-medium">
          <span className="hidden lg:inline">Slim Line overhead shower, stainless steel</span>
          {!isStatic && (
            <button
              type="button"
              aria-pressed={sound}
              onClick={() => {
                sceneRef.current?.setSound(!sound);
                setSound(!sound);
              }}
              className="h-11 cursor-pointer underline-offset-[6px] hover:underline"
            >
              {sound ? "Sound on" : "Sound off"}
            </button>
          )}
        </div>
        {!isStatic && <p className="w-full text-[15px] sm:hidden">{held ? "Drag left to send the water back up." : "Press and hold to stop time."}</p>}
      </div>
    </section>
  );
}
