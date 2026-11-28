/** @type {import('tailwindcss').Config} */
module.exports = {
  content: ["./app/templates/**/*.html", "./app/static/js/**/*.js"],
  theme: {
    extend: {
      colors: {
        ink: {
          bg: "#08080F",
          surface: "#0F0F1A",
          card: "#13131F",
          line: "#23233A",
          fg: "#E2E8F0",
          muted: "#9AA6B8",
        },
        brand: {
          purple: "#7C3AED",
          violet: "#8B5CF6",
          glow: "#A78BFA",
          blue: "#3B82F6",
          green: "#10B981",
        },
      },
      fontFamily: {
        sans: ["ui-sans-serif", "system-ui", "-apple-system", "Segoe UI", "Roboto", "Helvetica Neue", "Arial", "sans-serif"],
        mono: ["ui-monospace", "SFMono-Regular", "Menlo", "Consolas", "monospace"],
      },
    },
  },
  plugins: [],
};
