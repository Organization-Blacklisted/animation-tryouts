import Link from "next/link";
import DeviceCheck from "./DeviceCheck";

const NAV = ["Faucets", "Showers", "Wellness", "Sanitaryware"];
const CONCEPTS = [
  { href: "/jal-3d", name: "Fill the room" },
  { href: "/jal-drop", name: "One drop" },
  { href: "/jal-rain", name: "Hold the rain" },
];

export default function JalHeader({ current, dark = false }: { current: string; dark?: boolean }) {
  return (
    <>
      <DeviceCheck />
      <header className={`absolute inset-x-0 top-0 z-20 flex h-20 items-center justify-between px-5 lg:px-9 ${dark ? "text-white" : "text-[#09304c]"}`}>
        <a href="#" aria-label="JAL Bath Fittings">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/jal/logo.svg" alt="" width={76} height={31} className={dark ? "brightness-0 invert" : ""} />
        </a>
        <nav aria-label="Main" className="hidden gap-9 text-[15px] font-medium md:flex">
          {NAV.map((item) => (
            <a key={item} href="#" className="underline-offset-[6px] hover:underline">{item}</a>
          ))}
        </nav>
        <nav aria-label="Concepts" className="flex items-center gap-1 text-[15px] font-semibold">
          <span className="mr-2 hidden font-medium sm:inline">Concept</span>
          {CONCEPTS.map((c, i) => (
            <Link
              key={c.href}
              href={c.href}
              title={c.name}
              aria-label={`Concept ${i + 1}: ${c.name}`}
              aria-current={c.href === current ? "page" : undefined}
              className={`grid size-10 place-items-center rounded-full border-2 transition-colors ${c.href === current ? "border-current" : "border-transparent hover:border-current/40"}`}
            >
              {i + 1}
            </Link>
          ))}
        </nav>
      </header>
    </>
  );
}
