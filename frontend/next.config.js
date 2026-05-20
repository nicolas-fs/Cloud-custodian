/** @type {import('next').NextConfig} */
const nextConfig = {
  // Necesario para el Dockerfile multi-stage (producción)
  output: "standalone",
  images: {
    remotePatterns: [],
  },
  env: {
    NEXT_PUBLIC_API_URL: process.env.NEXT_PUBLIC_API_URL,
  },
};

module.exports = nextConfig;
