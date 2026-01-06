import type { Config } from "tailwindcss";
import { setupInspiraUI } from "@inspira-ui/plugins";

export default {
  darkMode: "class",
  content: [
    "./app/**/*.{ts,tsx}",
    "./components/**/*.{ts,tsx}",
    "./lib/**/*.{ts,tsx}",
    "./src/**/*.{ts,tsx}",
  ],
  theme: {
    extend: {},
  },
  plugins: [setupInspiraUI],
} satisfies Config;