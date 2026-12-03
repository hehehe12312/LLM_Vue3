import { defineConfig } from "vite";
import vue from "@vitejs/plugin-vue";

export default defineConfig({
  plugins: [vue()],
  server: {
    port: 5173,
    strictPort: true,
    proxy: {
      "/health": "http://127.0.0.1:8000",
      "/chat": "http://127.0.0.1:8000",
      "/knowledge": "http://127.0.0.1:8000",
      "/speech": "http://127.0.0.1:8000",
    },
  },
});
