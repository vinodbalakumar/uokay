import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { resolveViteBase } from "./src/vite-base.ts";

export default defineConfig({
  base: resolveViteBase(process.env.VITE_BASE),
  plugins: [react()],
  server: { port: 5173, strictPort: true },
});
