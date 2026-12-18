import type { NextConfig } from 'next';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const nextConfig: NextConfig = {
  // Image autonome pour Docker / Coolify sur le VPS.
  output: 'standalone',
  outputFileTracingRoot: path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..'),
  poweredByHeader: false,
  // Photo de profil jusqu'à 10 Mo (comme le site actuel), envoyée par une action serveur.
  experimental: { serverActions: { bodySizeLimit: '11mb' } },
};

export default nextConfig;
