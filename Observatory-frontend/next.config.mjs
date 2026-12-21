import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

function resolveAssemblyPath() {
  const walked = [];
  for (const root of [__dirname, process.cwd()]) {
    let cursor = path.resolve(root);
    for (let i = 0; i <= 4; i += 1) {
      walked.push(path.join(cursor, 'assembly.js'));
      const parent = path.dirname(cursor);
      if (!parent || parent === cursor) break;
      cursor = parent;
    }
  }

  const candidates = Array.from(
    new Set(
      [
        process.env.OBSERVATORY_BACKEND_DIR &&
          path.join(process.env.OBSERVATORY_BACKEND_DIR, 'assembly.js'),
        ...walked,
      ].filter(Boolean)
    )
  );

  const match = candidates.find((candidate) => fs.existsSync(candidate));
  if (!match) {
    throw new Error(
      '[Observatory] Could not locate backend assembly.js. Set OBSERVATORY_BACKEND_DIR or keep Observatory-frontend inside the backend workspace.'
    );
  }
  return match;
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

const assemblyPath = resolveAssemblyPath();
const backendRoot = path.dirname(assemblyPath);
const tracingRoot = path.relative(__dirname, backendRoot).startsWith('..')
  ? backendRoot
  : __dirname;

/** @type {import('next').NextConfig} */
const nextConfig = {
  outputFileTracingRoot: tracingRoot,
  experimental: {
    externalDir: true,
  },
  webpack: (config) => {
    const assemblyAbs = path.resolve(assemblyPath);
    config.resolve.alias['@observatory-assembly'] = assemblyAbs;
    excludeAssemblyFromLoaders(config.module.rules, assemblyAbs);
    return config;
  },
};

export default nextConfig;
