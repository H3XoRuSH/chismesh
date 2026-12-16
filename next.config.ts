import type { NextConfig } from "next";

const basePath = process.env.NEXT_PUBLIC_BASE_PATH || "";

const config: NextConfig = {
  output: "export",
  trailingSlash: true,
  devIndicators: false,
  ...(basePath ? { basePath } : {}),
};

export default config;
