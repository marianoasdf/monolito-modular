import type { Config } from "tailwindcss";

/**
 * Tailwind se adopta de forma gradual. Lo usan el panel de plataforma
 * (`src/app/platform` y `Shell`, acotado a `.mm-root`) y el sitio rediseñado de
 * rotisería (`src/app/[tenantSlug]/rotisserie/site`, acotado a `.rs-root`).
 * Preflight queda desactivado para no alterar los sitios de barbería, la carta
 * clásica ni los paneles admin, que siguen con el CSS de `globals.css`.
 */
const config: Config = {
  content: ["./src/**/*.{ts,tsx}"],
  corePlugins: {
    preflight: false,
  },
  theme: {
    extend: {
      fontFamily: {
        platform: ["var(--font-platform)", "ui-sans-serif", "system-ui", "sans-serif"],
        "site-display": ["var(--font-site-display)", "Georgia", "Times New Roman", "serif"],
        "site-body": ["var(--font-site-body)", "ui-sans-serif", "system-ui", "sans-serif"],
      },
    },
  },
  plugins: [],
};

export default config;
