import type { Metadata } from "next";
import { Albert_Sans } from "next/font/google";
import JalHero from "./JalHero";

const albert = Albert_Sans({ subsets: ["latin"] });

export const metadata: Metadata = {
  title: "JAL Bath Fittings: Precision in every drop",
  description: "Open the tap and fill the page. An interactive concept for JAL Bath Fittings.",
  // Internal concept: keep it out of search results if it is ever deployed.
  robots: { index: false, follow: false },
};

export default function JalPage() {
  return (
    <main className={albert.className}>
      <JalHero />
    </main>
  );
}
