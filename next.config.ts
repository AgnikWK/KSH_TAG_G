import type { NextConfig } from 'next';

/**
 * Phase 2 runs on a server (API routes, login, database). Upload CSV (/upload) still works fully in
 * the browser. The print-job routes read the DejaVu fonts from public/fonts to render PDFs, so those
 * files are traced into the serverless functions.
 */
const nextConfig: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  images: { unoptimized: true },
  // The floating dev badge covers the drop zone in the bottom-left corner.
  devIndicators: false,
  outputFileTracingIncludes: {
    '/api/print-jobs/**': ['./public/fonts/DejaVuSans.ttf', './public/fonts/DejaVuSans-Bold.ttf'],
  },
  async headers() {
    return [
      {
        source: '/:path*',
        headers: [
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'Referrer-Policy', value: 'same-origin' },
          { key: 'X-Frame-Options', value: 'DENY' },
          { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=()' },
        ],
      },
    ];
  },
};

export default nextConfig;
