import { Cinzel, Inter } from "next/font/google";

/**
 * Tipografía del sitio público de rotisería. Cinzel acompaña el isologo
 * (serif tipo Trajan) y se usa solo en marca y títulos; Inter para el resto.
 * Se aplican en el contenedor `.rs-root`, no en `body`.
 */
export const siteDisplayFont = Cinzel({
  subsets: ["latin"],
  weight: ["500", "600", "700"],
  display: "swap",
  variable: "--font-site-display",
});

export const siteBodyFont = Inter({
  subsets: ["latin"],
  display: "swap",
  variable: "--font-site-body",
});
