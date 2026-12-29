import { Archivo } from "next/font/google";

/**
 * Tipografía del sitio público de MG Barber: una sola familia, Archivo, con eje
 * de ancho (`wdth`) para marca y títulos anchos. Se aplica en `.bs-root`.
 */
export const barbershopSiteFont = Archivo({
  subsets: ["latin"],
  axes: ["wdth"],
  display: "swap",
  variable: "--font-bs",
});
