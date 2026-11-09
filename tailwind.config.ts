import type { Config } from "tailwindcss";

const config: Config = {
  content: [
    "./src/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      colors: {
        brand: {
          dark: "#F4F7F8",
          panel: "#FFFFFF",
          card: "#F8FAFA",
          hover: "#E9EFF1",
          surface3: "#EEF6F7",
          border: "#D5E0E3",
        },
        accent: {
          green: "#39745F",
          yellow: "#A65F16",
          red: "#8F2D3A",
          purple: "#2F6673",
          blue: "#356B82",
          pink: "#6F9B8B",
        },
        gray: {
          200: "#37474F",
          300: "#455A64",
          400: "#54656B",
          500: "#718087",
          600: "#60747A",
          700: "#455A64",
        },
      },
      fontFamily: {
        sans: ["DM Sans", "system-ui", "sans-serif"],
        display: ["var(--font-display)", "Copperplate", "Copperplate Gothic Light", "Georgia", "serif"],
        mono: ["Space Mono", "monospace"],
      },
      animation: {
        "pulse-dot": "pulseDot 2s ease-in-out infinite",
        "fade-in": "fadeIn 0.3s ease-out",
        "fade-in-up": "fadeInUp 0.3s ease-out",
        "scale-in": "scaleIn 0.25s ease-out",
        "count-pop": "countPop 0.35s ease-out",
      },
      keyframes: {
        pulseDot: {
          "0%, 100%": { boxShadow: "0 0 4px rgba(57,116,95,0.25)" },
          "50%": { boxShadow: "0 0 10px rgba(57,116,95,0.35)" },
        },
        fadeIn: {
          "0%": { opacity: "0" },
          "100%": { opacity: "1" },
        },
        fadeInUp: {
          "0%": { opacity: "0", transform: "translateY(6px)" },
          "100%": { opacity: "1", transform: "translateY(0)" },
        },
        scaleIn: {
          "0%": { opacity: "0", transform: "scale(0.85)" },
          "100%": { opacity: "1", transform: "scale(1)" },
        },
        countPop: {
          "0%": { transform: "scale(1)" },
          "40%": { transform: "scale(1.12)" },
          "100%": { transform: "scale(1)" },
        },
      },
    },
  },
  plugins: [],
};

export default config;
