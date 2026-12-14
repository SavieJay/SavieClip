import { Anton, Fira_Sans, Inter, Montserrat, Noto_Sans } from "next/font/google";

/*
 * The same families the worker burns into videos, so the brand kit preview matches the
 * render. Imported only by the brand page; nowhere else pays for them.
 */
const inter = Inter({ subsets: ["latin", "latin-ext"], weight: "800", preload: false });
const montserrat = Montserrat({ subsets: ["latin", "latin-ext"], weight: "800", preload: false });
const noto = Noto_Sans({ subsets: ["latin", "latin-ext"], weight: "700", preload: false });
const anton = Anton({ subsets: ["latin", "latin-ext"], weight: "400", preload: false });
const fira = Fira_Sans({ subsets: ["latin", "latin-ext"], weight: "800", preload: false });

export const BRAND_FONT_FAMILIES: Record<string, string> = {
  inter: inter.style.fontFamily,
  montserrat: montserrat.style.fontFamily,
  noto: noto.style.fontFamily,
  anton: anton.style.fontFamily,
  fira: fira.style.fontFamily,
};
