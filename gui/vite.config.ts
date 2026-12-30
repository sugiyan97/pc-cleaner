import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

export default defineConfig({
  plugins: [react(), tailwindcss()],
  // Rust のエラーを流さない。
  clearScreen: false,
  // tauri.conf.json の devUrl と揃える。
  server: { port: 1430, strictPort: true, watch: { ignored: ["**/src-tauri/**"] } },
  // Tailwind CSS v4 が必要とする WebKit の版に合わせる。
  build: { target: ["safari16.4", "chrome111"] },
  test: { environment: "jsdom", setupFiles: ["./src/test/setup.ts"], include: ["src/**/*.test.*"] },
});
