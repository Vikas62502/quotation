/** @type {import('next').NextConfig} */
const bundledApp = process.env.CAPACITOR_BUNDLE === "1"

const nextConfig = {
  // Keep TypeScript relaxed for build
  typescript: {
    ignoreBuildErrors: true,
  },

  // Required when deploying without Next image optimizer
  images: {
    unoptimized: true,
  },

  poweredByHeader: false,

  env: {
    NEXT_PUBLIC_BUNDLED_APP: bundledApp ? "1" : "0",
  },

  // Smaller client bundles for icon and chart imports.
  experimental: {
    optimizePackageImports: ["lucide-react", "recharts", "date-fns"],
  },

  // Docker keeps the Next server. The Android app ships the static export inside the APK.
  output: bundledApp ? "export" : "standalone",
  trailingSlash: bundledApp,
  async rewrites() {
    return [
      {
        source: "/:token([A-Za-z0-9_-]{32})",
        destination: "/dealer-statement/:token",
      },
    ]
  },
};

export default nextConfig;
