import { defineConfig, loadEnv } from "vite";

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), "VITE_");
  const api = String(process.env.VITE_API_BASE || env.VITE_API_BASE || "").trim();
  if (!api) {
    throw new Error("缺少 VITE_API_BASE：构建时没有注入接口地址");
  }
  return {
    base: "./",
    build: {
      outDir: "dist",
      assetsDir: "assets",
    },
  };
});
