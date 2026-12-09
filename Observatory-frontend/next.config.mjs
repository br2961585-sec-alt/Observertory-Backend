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

function excludeAssemblyFromLoaders(rules, assemblyAbs) {
  if (!Array.isArray(rules)) return;

  const matchesPrevExclude = (prevExclude, filePath) => {
    if (!prevExclude) return false;
    if (typeof prevExclude === 'function') return prevExclude(filePath);
    if (prevExclude instanceof RegExp) return prevExclude.test(filePath);
    if (Array.isArray(prevExclude)) {
      return prevExclude.some((item) => matchesPrevExclude(item, filePath));
    }
    return false;
  };

  for (const rule of rules) {
    if (!rule || typeof rule !== 'object') continue;

    if (Array.isArray(rule.oneOf)) {
      excludeAssemblyFromLoaders(rule.oneOf, assemblyAbs);
    }

    const uses = Array.isArray(rule.use) ? rule.use : rule.use ? [rule.use] : [];
    const shouldExclude = uses.some((entry) => {
      const loader = typeof entry === 'string' ? entry : entry?.loader;
      return (
        typeof loader === 'string' &&
        (loader.includes('react-refresh') || loader.includes('next-swc-loader'))
      );
    });

    if (shouldExclude) {
      const prevExclude = rule.exclude;
      rule.exclude = (filePath) => {
        if (filePath && path.resolve(filePath) === assemblyAbs) {
          return true;
        }
        return matchesPrevExclude(prevExclude, filePath);
      };
    }
  }
}

/** @type {import('next').NextConfig} */
const nextConfig = {
  outputFileTracingRoot: path.resolve(__dirname, '..'),
  experimental: {
    externalDir: true,
  },
  webpack: (config) => {
    const assemblyAbs = path.resolve(resolveAssemblyPath());
    config.resolve.alias['@observatory-assembly'] = assemblyAbs;
    excludeAssemblyFromLoaders(config.module.rules, assemblyAbs);
    return config;
  },
};

export default nextConfig;
