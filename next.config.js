// next.config.js
const paymentOcrFiles = [
  "./node_modules/tesseract.js/**/*",
  "./node_modules/tesseract.js-core/**/*",
  "./node_modules/.pnpm/tesseract.js@*/node_modules/tesseract.js/**/*",
  "./node_modules/.pnpm/tesseract.js-core@*/node_modules/tesseract.js-core/**/*",
];

module.exports = {
  // Enable the user-selected environment only on the WIP branch deployment.
  // Vercel supplies this at build time; main keeps its existing default.
  env: {
    NEXT_PUBLIC_GULLYVERSE_WIP_DEFAULT: process.env.VERCEL_GIT_COMMIT_REF === 'work-in-progress-2027' ? '1' : '0',
  },
  serverExternalPackages: ['pdf-parse', 'pdfjs-dist', '@napi-rs/canvas', 'tesseract.js', 'tesseract.js-core'],
  outputFileTracingIncludes: {
    '/api/breeze-admin/payments/statements': [
      './node_modules/pdf-parse/**/*',
      './node_modules/pdfjs-dist/legacy/build/**/*',
      './node_modules/.pnpm/pdfjs-dist@*/node_modules/pdfjs-dist/legacy/build/**/*',
      './node_modules/@napi-rs/**/*',
      './node_modules/.pnpm/@napi-rs+*/**/*',
      ...paymentOcrFiles,
    ],
    '/api/breeze-admin/payments/receipt-check': paymentOcrFiles,
    '/api/payments/proof-preview': paymentOcrFiles,
    '/api/pay': paymentOcrFiles,
  },
  experimental: {
    serverActions: {
      bodySizeLimit: '5mb',
    },
  },
  webpack(config, { dev }) {
    config.module.rules.push({
      test: /\.svg$/,
      use: ['@svgr/webpack'],
    });

    // Dev-only: webpack's on-disk cache repeatedly corrupts on Windows here
    // (PackFileCacheStrategy rename ENOENT → "Unexpected token" runtime
    // errors from mangled chunks). Memory cache trades warm-restart speed for
    // builds that can't rot mid-session. Production builds are unaffected.
    if (dev) {
      config.cache = { type: 'memory' };
    }

    return config;
  },
  images: {
    remotePatterns: [
      {
        protocol: 'https',
        hostname: '**.supabase.co',
        port: '',
        pathname: '/**',
      },
      {
        protocol: 'https',
        hostname: '**.breezesnu.com',
        port: '',
        pathname: '/**',
      },
      {
        protocol: 'https',
        hostname: 'images.unsplash.com',
        port: '',
        pathname: '/**',
      },
      {
        protocol: 'https',
        hostname: 'via.placeholder.com',
        port: '',
        pathname: '/**',
      },
      {
        protocol: 'https',
        hostname: 'img.youtube.com',
        port: '',
        pathname: '/**',
      },
    ],
  },
};
