import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  transpilePackages: ['@work-quiz/shared'],
  poweredByHeader: false,
  experimental: {
    proxyClientMaxBodySize: '32mb',
  },
};

export default nextConfig;
