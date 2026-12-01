import type { NextConfig } from "next";
import path from 'path';

const nextConfig: NextConfig = {
  turbopack: {
    root: path.resolve('.'),
  },
  async headers() {
    return [
      {
        source: '/validar',
        headers: [
          {
            key: 'Content-Security-Policy',
            value: "frame-ancestors 'self' https://*.monday.com https://monday.com",
          },
        ],
      },
    ];
  },
};

export default nextConfig;
