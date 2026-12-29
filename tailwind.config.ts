import type { Config } from "tailwindcss";

/**
 * Tailwind se adopta de forma gradual. Lo usan el panel de plataforma
 * (`src/app/platform` y `Shell`, acotado a `.mm-root`) y el sitio rediseñado de
 * rotisería (`src/app/[tenantSlug]/rotisserie/site`, acotado a `.rs-root`).
 * Preflight queda desactivado para no alterar los sitios de barbería, la carta
 * clásica ni los paneles admin, que siguen con el CSS de `globals.css`.
 * El sitio rediseñado de MG Barber (`src/app/[tenantSlug]/barbershop/site`) se
 * acota a `.bs-root` y usa la paleta `mg-*`.
 */
const config: Config = {
  content: ["./src/**/*.{ts,tsx}"],
  corePlugins: {
    preflight: false,
  },
  theme: {
    extend: {
      colors: {
        mg: {
          pared: "#F4F3F0",
          piso: "#0E0F11",
          goma: "#1C1E22",
          grafito: "#5B6068",
          cromo: "#8A8F96",
          linea: "#DEDCD7",
          calida: "#F2C39B",
          fria: "#C9DCEA",
          ambar: "#A9501C",
          error: "#B3261E",
        },
      },
      fontFamily: {
        bs: ["var(--font-bs)", "ui-sans-serif", "system-ui", "sans-serif"],
        platform: ["var(--font-platform)", "ui-sans-serif", "system-ui", "sans-serif"],
        "site-display": ["var(--font-site-display)", "Georgia", "Times New Roman", "serif"],
        "site-body": ["var(--font-site-body)", "ui-sans-serif", "system-ui", "sans-serif"],
      },
    },
  },
  plugins: [],
};

export default config;
