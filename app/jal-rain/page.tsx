import type { Metadata } from "next";
import { Albert_Sans } from "next/font/google";
import JalRain from "./JalRain";

const albert = Albert_Sans({ subsets: ["latin"] });

export const metadata: Metadata = {
  title: "JAL Bath Fittings: Hold the rain",
  description: "Press and hold to stop a shower in mid-air. A concept for JAL Bath Fittings.",
  // Internal concept: keep it out of search results if it is ever deployed.
  robots: { index: false, follow: false },
};

export default function Page() {
  return (
    <main className={albert.className}>
      <JalRain />
    </main>
  );
}
