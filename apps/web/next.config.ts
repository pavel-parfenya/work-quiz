import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  transpilePackages: ['@work-quiz/shared'],
  poweredByHeader: false,
  experimental: {
    proxyClientMaxBodySize: '30mb',
  },
};

export default nextConfig;
