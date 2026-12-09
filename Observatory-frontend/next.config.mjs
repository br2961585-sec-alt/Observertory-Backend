import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

function resolveAssemblyPath() {
  const candidates = [
    process.env.OBSERVATORY_BACKEND_DIR &&
      path.join(process.env.OBSERVATORY_BACKEND_DIR, 'assembly.js'),
    path.resolve(__dirname, '../assembly.js'),
    path.resolve(__dirname, 'observatory-backend/assembly.js'),
    path.resolve(__dirname, '../../backend-v2/assembly.js'),
  ].filter(Boolean);

  return candidates.find((candidate) => fs.existsSync(candidate)) || candidates[0];
}

/** @type {import('next').NextConfig} */
const nextConfig = {
  outputFileTracingRoot: path.resolve(__dirname, '..'),
  experimental: {
    externalDir: true,
  },
  webpack: (config) => {
    config.resolve.alias['@observatory-assembly'] = resolveAssemblyPath();
    return config;
  },
};

export default nextConfig;
