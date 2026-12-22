import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // 全部頁面在建置時產生成靜態檔，由 Cloudflare 直接送出；API 在 worker/
  output: "export",
  images: { unoptimized: true },
  experimental: { globalNotFound: true },
};

export default nextConfig;
