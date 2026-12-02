/** @type {import('next').NextConfig} */
const nextConfig = {
  // Backend API uniquement — pas d'UI
  // output standalone pour Render (réduit la taille du bundle)
  output: 'standalone',

  // Ignorer les erreurs TypeScript et ESLint au build (Render)
  // Les erreurs sont catchées en dev et en CI séparé
  typescript: {
    ignoreBuildErrors: false,
  },
  eslint: {
    ignoreDuringBuilds: true,
  },

  async headers() {
    // CORS : autoriser le frontend Vercel + localhost en dev
    const frontendUrl =
      process.env.FRONTEND_URL ||
      process.env.NEXT_PUBLIC_APP_URL ||
      'http://localhost:3000'

    return [
      {
        source: '/api/:path*',
        headers: [
          { key: 'X-Content-Type-Options',   value: 'nosniff' },
          { key: 'X-Frame-Options',           value: 'DENY' },
          { key: 'X-XSS-Protection',          value: '1; mode=block' },
          { key: 'Referrer-Policy',           value: 'strict-origin-when-cross-origin' },
          { key: 'Access-Control-Allow-Origin',  value: frontendUrl },
          { key: 'Access-Control-Allow-Methods', value: 'GET, POST, PUT, DELETE, OPTIONS' },
          { key: 'Access-Control-Allow-Headers', value: 'Content-Type, Authorization' },
        ],
      },
    ]
  },
}

module.exports = nextConfig
