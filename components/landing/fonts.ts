import {
  Bricolage_Grotesque,
  Figtree,
  Caveat,
  Instrument_Serif,
} from "next/font/google";

export const fontDisplay = Bricolage_Grotesque({
  subsets: ["latin"],
  weight: ["800"],
  variable: "--font-rq-display",
  display: "swap",
});

export const fontBody = Figtree({
  subsets: ["latin"],
  weight: ["600", "700"],
  variable: "--font-rq-body",
  display: "swap",
});

export const fontHand = Caveat({
  subsets: ["latin"],
  weight: ["600", "700"],
  variable: "--font-rq-hand",
  display: "swap",
});

export const fontSerif = Instrument_Serif({
  subsets: ["latin"],
  weight: "400",
  style: "italic",
  variable: "--font-rq-serif",
  display: "swap",
});

export const fontClassName = [
  fontDisplay.variable,
  fontBody.variable,
  fontHand.variable,
  fontSerif.variable,
].join(" ");
