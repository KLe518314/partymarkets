/** @type {import('next').NextConfig} */
const nextConfig = {
  // @pm-amm/sdk + @anchor-lang/core are CJS; Next bundles them fine.
  // Keep the build strict so a broken on-chain call fails here, not in front of a judge.
  reactStrictMode: true,
  webpack: (config) => {
    config.resolve.fallback = { ...config.resolve.fallback, fs: false };
    return config;
  },
};
module.exports = nextConfig;
