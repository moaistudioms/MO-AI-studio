import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwind from "@tailwindcss/vite";
const proxy = { "/api": "http://127.0.0.1:4010" };
export default defineConfig({
  base: "./",
  plugins: [react(), tailwind()],
  server: { proxy },
  preview: { proxy },
});
