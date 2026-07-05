import type { NextConfig } from "next";
import path from "node:path";

const config: NextConfig = {
  // P3 v1: client components fetch the API directly.
  reactStrictMode: true,
  // Monorepo: this package lives under platform/, which holds the lockfile.
  // Tell Next where the real workspace root is so file tracing is correct.
  outputFileTracingRoot: path.resolve(process.cwd(), "..", ".."),
};

export default config;
