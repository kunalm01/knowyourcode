import { defineConfig, loadEnv, type Plugin } from "vite";
import react from "@vitejs/plugin-react";
import { csp } from "./csp.ts";

function cspMeta(api: string, build: boolean): Plugin {
  return {
    name: "csp-meta",
    transformIndexHtml: () => [
      { tag: "meta", attrs: { "http-equiv": "Content-Security-Policy", content: csp(api, build) }, injectTo: "head-prepend" },
    ],
  };
}

export default defineConfig(({ mode, command }) => {
  const env = loadEnv(mode, process.cwd(), "VITE_");
  return {
    base: "./",
    build: { assetsInlineLimit: 0 }, // fonts stay files, so the CSP needs no data: exception
    plugins: [react(), cspMeta(env.VITE_API_URL || "http://127.0.0.1:8000", command === "build")],
  };
});
