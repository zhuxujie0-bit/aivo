import type { Config } from "tailwindcss";

const config: Config = {
  content: [
    "./src/pages/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/components/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/app/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      colors: {
        "page-bg": "#0d0d1a",
        "sidebar-bg": "#111118",
        "card-bg": "#1a1a2e",
        "card-alt": "#1e1e2d",
        "purple-primary": "#6B4EFF",
        "purple-light": "#9B6BFF",
        "text-muted": "#9ca3af",
      },
      backgroundImage: {
        "purple-grad": "linear-gradient(135deg, #6B4EFF, #9B6BFF)",
        "teal-grad": "linear-gradient(135deg, #5FDFDF, #3B82F6)",
      },
    },
  },
  plugins: [],
};

export default config;
