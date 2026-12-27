import "@/styles/globals.css";
import { Analytics } from "@vercel/analytics/next";
import { Outfit } from "next/font/google";

// Písmo se při sestavení uloží na náš web, stránka na Google nečeká.
const outfit = Outfit({ subsets: ["latin", "latin-ext"], display: "swap" });

export default function App({ Component, pageProps }) {
  return (
    <>
      <style jsx global>{`
        :root {
          --font-outfit: ${outfit.style.fontFamily};
        }
      `}</style>
      <Component {...pageProps} />
      <Analytics />
    </>
  );
}
