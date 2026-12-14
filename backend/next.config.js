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
    // En-têtes de sécurité uniquement.
    // Le CORS est géré par `middleware.ts`, qui valide l'origine contre
    // une liste blanche et pose `Vary: Origin`. Avoir les deux sources
    // poser le même en-tête produisait un doublon invalide pour le
    // navigateur selon l'ordre d'application.
    return [
      {
        source: '/api/:path*',
        headers: [
          { key: 'X-Content-Type-Options',   value: 'nosniff' },
          { key: 'X-Frame-Options',           value: 'DENY' },
          { key: 'X-XSS-Protection',          value: '1; mode=block' },
          { key: 'Referrer-Policy',           value: 'strict-origin-when-cross-origin' },
        ],
      },
    ]
  },
}

module.exports = nextConfig
