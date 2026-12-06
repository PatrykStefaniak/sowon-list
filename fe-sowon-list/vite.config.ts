import tailwindcss from "@tailwindcss/vite";
import { tanstackRouter } from "@tanstack/router-plugin/vite";
import react from "@vitejs/plugin-react";
import { defineConfig, loadEnv } from "vite";

export default defineConfig(({ mode }) => {
  const { SOWON_BACKEND_ORIGIN } = loadEnv(mode, process.cwd(), "SOWON_");

  return {
    plugins: [tanstackRouter({ target: "react" }), react(), tailwindcss()],
    resolve: { tsconfigPaths: true },
    server: {
      port: 5173,
      proxy: {
        "/api/": { target: SOWON_BACKEND_ORIGIN || "http://localhost:8080" },
      },
    },
  };
});
