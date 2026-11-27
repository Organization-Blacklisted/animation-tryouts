import Image from "next/image";
import SpotlightReveal from "./SpotlightReveal";
import CountUp from "./CountUp";

// Native pixel size of /Animate_this_living_rock_while.mp4
const VIDEO_WIDTH = 1280;
const VIDEO_HEIGHT = 720;

const NAV = ["Platform", "Method", "Company"];

const STATS = [
  { label: "Species mapped", value: 128, decimals: 0, prefix: "", suffix: "" },
  { label: "Signals / sec", value: 8.4, decimals: 1, prefix: "", suffix: "M" },
  { label: "Growth lift", value: 17.8, decimals: 1, prefix: "+", suffix: "%" },
];

/** Staggered, masked word reveal — `delay` is in seconds. */
function Rise({ children, delay = 0 }: { children: React.ReactNode; delay?: number }) {
  return (
    <span className="block overflow-hidden pb-[0.08em]">
      <span className="hero-rise" style={{ animationDelay: `${delay}s` }}>
        {children}
      </span>
    </span>
  );
}

export default function Hero() {
  return (
    <section className="relative isolate flex min-h-screen w-full flex-col overflow-hidden bg-white text-[#111] lg:block lg:h-screen lg:min-h-[640px]">
      {/* Thin editorial grid lines */}
      <div aria-hidden className="pointer-events-none absolute inset-0 z-[1] hidden lg:block">
        {["22%", "53%", "83%"].map((left, i) => (
          <div
            key={left}
            className="hero-line absolute top-0 bottom-0 w-px bg-black/10"
            style={{ left, animationDelay: `${0.1 + i * 0.15}s` }}
          />
        ))}
      </div>

      {/* Nav */}
      <header className="hero-fade relative z-20 flex h-16 w-full items-center justify-between border-b border-black/10 px-6 lg:absolute lg:inset-x-0 lg:top-0 lg:px-8">
        <a href="#" className="flex items-center gap-2 text-[15px] font-semibold tracking-tight">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden>
            <circle cx="12" cy="12" r="3.2" fill="currentColor" />
            <circle cx="12" cy="3.5" r="2" fill="currentColor" />
            <circle cx="20" cy="15" r="2" fill="currentColor" />
            <circle cx="4" cy="15" r="2" fill="currentColor" />
            <path d="M12 5.5V9M18.5 14l-3.5-1.5M5.5 14l3.5-1.5" stroke="currentColor" strokeWidth="1.4" />
          </svg>
          NODAL
        </a>
        <nav className="hidden gap-12 text-[10px] font-medium uppercase tracking-[0.18em] text-black/40 md:flex">
          {NAV.map((item) => (
            <a key={item} href="#" className="transition-colors hover:text-black">
              {item}
            </a>
          ))}
        </nav>
        <a
          href="#"
          className="group flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-[0.18em]"
        >
          Let&apos;s talk
          <span className="transition-transform duration-300 group-hover:translate-x-0.5 group-hover:-translate-y-0.5">
            ↗
          </span>
        </a>
      </header>

      {/* Top-left label + dot matrix */}
      <div
        className="hero-fade relative z-10 px-6 pt-8 lg:absolute lg:top-28 lg:left-8 lg:p-0"
        style={{ animationDelay: "0.5s" }}
      >
        <p className="text-[9px] font-medium uppercase tracking-[0.2em] text-black/70">
          Living model / 001
        </p>
        <div aria-hidden className="mt-5 grid w-fit grid-cols-4 gap-1.5">
          {Array.from({ length: 12 }).map((_, i) => (
            <span
              key={i}
              className="h-1 w-1 rounded-full bg-[#1f4d2e]"
              style={{ opacity: [0.12, 0.25, 0.5, 0.9][i % 4] }}
            />
          ))}
        </div>
      </div>

      {/* Right column blurb + CTA */}
      <div
        className="hero-fade relative z-10 px-6 pt-8 lg:absolute lg:top-28 lg:right-8 lg:left-[83%] lg:p-0 lg:pl-6"
        style={{ animationDelay: "0.7s" }}
      >
        <p className="max-w-[260px] text-[11px] leading-relaxed text-black/45">
          We reveal the patterns, opportunities and decisions hidden inside complex living systems.
        </p>
        <a
          href="#"
          className="mt-5 inline-block bg-black px-4 py-2 text-[10px] font-semibold uppercase tracking-[0.14em] text-white transition-colors hover:bg-[#1f4d2e]"
        >
          Enquire
        </a>
      </div>

      {/* Centrepiece: grey stone that wakes up under the cursor */}
      <div className="pointer-events-none relative flex w-full items-center justify-center py-8 lg:absolute lg:inset-0 lg:py-0 lg:pt-10">
        <SpotlightReveal
          className="hero-rock pointer-events-auto"
          base={
            <Image
              src="/rock-lifeless.jpg"
              alt="A bare, lifeless rock"
              fill
              priority
              sizes="(min-width: 1024px) 1100px, 100vw"
              className="object-cover"
              style={{ filter: "grayscale(1) contrast(1.15)" }}
            />
          }
          reveal={
            <video
              className="h-full w-full object-cover"
              src="/Animate_this_living_rock_while.mp4"
              autoPlay
              muted
              loop
              playsInline
              preload="auto"
            />
          }
          shape="circle"
          // 170px at the stone's full 1120px width (your original size); scales down on small screens.
          radiusRatio={170 / 1120}
          feather={0.28}
          revealOpacity={100}
          revealMode="hover"
          restingPosition="center"
          followSpeed={0.22}
          enterDuration={200}
          exitDuration={320}
          touchBehavior="follow"
          edgeRing={{ enabled: true, color: "#ffffff", thickness: 1, opacity: 45 }}
          style={{
            width: "min(100%, 1120px)",
            height: "auto",
            aspectRatio: `${VIDEO_WIDTH} / ${VIDEO_HEIGHT}`,
          }}
        />
      </div>

      {/* Headline — overlaps the stone, like the reference */}
      <h1 className="pointer-events-none relative z-10 mt-auto px-6 pb-8 text-[clamp(60px,15vw,96px)] leading-[0.9] tracking-[-0.045em] lg:absolute lg:bottom-6 lg:left-8 lg:mt-0 lg:p-0 lg:text-[clamp(72px,8.6vw,160px)]">
        <Rise delay={0.35}>Still stone</Rise>
        <Rise delay={0.5}>
          <span className="font-serif text-[#1f4d2e] tracking-[-0.03em]">Living world</span>
        </Rise>
      </h1>

      {/* Stats */}
      <dl
        className="hero-fade relative z-10 grid grid-cols-3 gap-4 px-6 pb-8 lg:absolute lg:right-8 lg:bottom-10 lg:left-[58%] lg:gap-8 lg:p-0 lg:pl-6"
        style={{ animationDelay: "0.9s" }}
      >
        {STATS.map((s) => (
          <div key={s.label}>
            <dt className="text-[9px] font-medium uppercase tracking-[0.16em] text-black/40">
              {s.label}
            </dt>
            <dd className="mt-1.5 text-2xl font-medium tracking-tight tabular-nums sm:text-[28px]">
              <CountUp to={s.value} decimals={s.decimals} prefix={s.prefix} suffix={s.suffix} />
            </dd>
          </div>
        ))}
      </dl>

      {/* Interaction hint */}
      <div
        className="hero-fade pointer-events-none relative z-10 hidden items-center justify-center gap-2.5 text-[9px] font-medium uppercase tracking-[0.2em] text-black/45 lg:absolute lg:bottom-5 lg:left-1/2 lg:flex lg:-translate-x-1/2"
        style={{ animationDelay: "1.4s" }}
      >
        <span className="relative flex h-2 w-2">
          <span className="hero-pulse absolute inset-0 rounded-full bg-[#1f4d2e]" />
          <span className="relative h-2 w-2 rounded-full bg-[#1f4d2e]" />
        </span>
        Move your cursor over the stone
      </div>
    </section>
  );
}
