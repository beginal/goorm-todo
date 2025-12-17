/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {
      colors: {
        primary: {
          DEFAULT: "rgb(var(--color-primary) / <alpha-value>)",
          foreground: "rgb(var(--color-primary-foreground) / <alpha-value>)",
        },
        danger: "rgb(var(--color-danger) / <alpha-value>)",
        success: "rgb(var(--color-success) / <alpha-value>)",
        warning: "rgb(var(--color-warning) / <alpha-value>)",
        
        background: "rgb(var(--color-background) / <alpha-value>)",
        surface: "rgb(var(--color-surface) / <alpha-value>)",
        border: "rgb(var(--color-border) / <alpha-value>)",
        
        text: {
          DEFAULT: "rgb(var(--color-text-primary) / <alpha-value>)",
          primary: "rgb(var(--color-text-primary) / <alpha-value>)",
          secondary: "rgb(var(--color-text-secondary) / <alpha-value>)",
          tertiary: "rgb(var(--color-text-tertiary) / <alpha-value>)",
          muted: "rgb(var(--color-text-secondary) / <alpha-value>)", // Alias for compatibility
        },

        // Legacy/Direct mappings if needed, or migration
        sidebar: "rgb(var(--color-surface) / <alpha-value>)",
        
        // Tags can remain hardcoded or moved to vars if strictly needed, keeping hardcoded for now for vibrancy
        "tag-0": "#ef4444", "tag-1": "#f97316", "tag-2": "#f59e0b", "tag-3": "#84cc16",
        "tag-4": "#10b981", "tag-5": "#06b6d4", "tag-6": "#3b82f6", "tag-7": "#6366f1",
        "tag-8": "#8b5cf6", "tag-9": "#d946ef",
      }
    },
  },
  plugins: [],
}
