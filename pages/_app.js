import "@/styles/globals.css";
import { Analytics } from "@vercel/analytics/next";
import { Libre_Franklin } from "next/font/google";

// Písmo se při sestavení uloží na náš web, stránka na Google nečeká.
// Jediné písmo webu: volně dostupné, nejbližší GT America z jic.cz (to je placené a licence na jicobedy.cz není).
const sans = Libre_Franklin({ subsets: ["latin", "latin-ext"], display: "swap" });

export default function App({ Component, pageProps }) {
  return (
    <>
      <style jsx global>{`
        :root {
          --font-sans: ${sans.style.fontFamily};
        }
      `}</style>
      <Component {...pageProps} />
      <Analytics />
    </>
  );
}
