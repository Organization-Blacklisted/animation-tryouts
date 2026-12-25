import type { Metadata } from "next";
import { Albert_Sans } from "next/font/google";
import { preload } from "react-dom";
import JalHero3D from "./JalHero3D";

const albert = Albert_Sans({ subsets: ["latin"] });

export const metadata: Metadata = {
  title: "JAL Bath Fittings: Precision in every drop",
  description: "Open the tap and fill the page. An interactive concept for JAL Bath Fittings.",
  // Internal concept: keep it out of search results if it is ever deployed.
  robots: { index: false, follow: false },
};

export default function JalPage() {
  preload("/jal/galio.bin", { as: "fetch", crossOrigin: "anonymous" }); // start the model before the scripts are ready
  return (
    <main className={albert.className}>
      <JalHero3D />
    </main>
  );
}
