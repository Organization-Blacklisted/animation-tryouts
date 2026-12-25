import type { Metadata } from "next";
import { Albert_Sans } from "next/font/google";
import { preload } from "react-dom";
import JalDrop from "./JalDrop";

const albert = Albert_Sans({ subsets: ["latin"] });

export const metadata: Metadata = {
  title: "JAL Bath Fittings: One drop",
  description: "Scroll to turn a single drop of water into a tap. A concept for JAL Bath Fittings.",
  // Internal concept: keep it out of search results if it is ever deployed.
  robots: { index: false, follow: false },
};

export default function Page() {
  preload("/jal/galio.bin", { as: "fetch", crossOrigin: "anonymous" }); // start the model before the scripts are ready
  return (
    <main className={albert.className}>
      <JalDrop />
    </main>
  );
}
