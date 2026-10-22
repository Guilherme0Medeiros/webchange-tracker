import type { Config } from "tailwindcss";

export default {
  content: ["./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        background: "hsl(var(--background))",
        foreground: "hsl(var(--foreground))",
        muted: "hsl(var(--muted))",
        border: "hsl(var(--border))",
        primary: "hsl(var(--primary))",
        surface: "hsl(var(--surface))",
        elevated: "hsl(var(--elevated))",
        signal: "hsl(var(--signal))",
        success: "hsl(var(--success))",
        danger: "hsl(var(--danger))",
        control: "hsl(var(--control))",
      },
    },
  },
  plugins: [],
} satisfies Config;
