import "@/styles/globals.css";
import { Analytics } from "@vercel/analytics/next";
import { Libre_Franklin, Newsreader } from "next/font/google";

// Písmo se při sestavení uloží na náš web, stránka na Google nečeká.
// Volně dostupná písma nejbližší těm z jic.cz (GT America, GT Super jsou placená).
const sans = Libre_Franklin({ subsets: ["latin", "latin-ext"], display: "swap" });
const serif = Newsreader({ subsets: ["latin", "latin-ext"], axes: ["opsz"], display: "swap" });

export default function App({ Component, pageProps }) {
  return (
    <>
      <style jsx global>{`
        :root {
          --font-sans: ${sans.style.fontFamily};
          --font-serif: ${serif.style.fontFamily};
        }
      `}</style>
      <Component {...pageProps} />
      <Analytics />
    </>
  );
}
