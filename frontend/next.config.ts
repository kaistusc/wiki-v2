import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  basePath: process.env.NEXT_PUBLIC_KAI_DEV === '1' ? '/dev' : '',
};

export default nextConfig;
