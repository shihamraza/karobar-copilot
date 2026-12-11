import path from "node:path";
import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { tanstackRouter } from "@tanstack/router-plugin/vite";

// Optional CCTV module: relays live table states between the camera page and waiter screens on other
// devices (a phone on the same Wi-Fi with `npm run dev -- --host`). Dev server only; only small JSON
// messages (table ids, counts, times), never video. Harmless if src/lib/cctv/ is removed.
const cctvRelay: Plugin = {
  name: "kc-cctv-relay",
  apply: "serve",
  configureServer(server) {
    server.ws.on("kc:cctv", (data: unknown) => {
      if (JSON.stringify(data ?? null).length < 20_000) server.ws.send("kc:cctv", data as Record<string, unknown>);
    });
  },
};

// Plain Vite SPA (no SSR). Dev server on :5173 because the backend's CORS allows it.
// `--mode demo` builds a self-contained static demo with relative asset paths.
export default defineConfig(({ mode }) => ({
  base: mode === "demo" ? "./" : "/",
  plugins: [tanstackRouter({ target: "react", autoCodeSplitting: true }), react(), tailwindcss(), cctvRelay],
  resolve: { alias: { "@": path.resolve(__dirname, "src") } },
  server: { port: 5173, strictPort: true },
}));
