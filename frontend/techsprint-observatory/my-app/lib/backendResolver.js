import fs from 'fs';
import path from 'path';

/**
 * Resolves the active V2 backend directory containing collector.json and icons/.
 */
export function resolveBackendPaths() {
  const cwd = process.cwd();

  if (process.env.OBSERVATORY_COLLECTOR_PATH) {
    const collectorPath = path.resolve(process.env.OBSERVATORY_COLLECTOR_PATH);
    const backendDir = path.dirname(collectorPath);
    return {
      backendDir,
      collectorPath,
      iconsDir: path.join(backendDir, 'icons'),
      pidFile: path.join(backendDir, 'acquired.pid'),
    };
  }

  const candidateDirs = [
    process.env.OBSERVATORY_BACKEND_DIR
      ? path.resolve(process.env.OBSERVATORY_BACKEND_DIR)
      : null,
    path.resolve(cwd, '../../../backend-v2'),
    path.resolve(cwd, '../../backend-v2'),
    path.join(cwd, 'observatory-backend'),
    path.join(cwd, 'observatory-backend-backup'),
  ].filter(Boolean);

  for (const dir of candidateDirs) {
    const collectorPath = path.join(dir, 'collector.json');
    if (fs.existsSync(collectorPath)) {
      return {
        backendDir: dir,
        collectorPath,
        iconsDir: path.join(dir, 'icons'),
        pidFile: path.join(dir, 'acquired.pid'),
      };
    }
  }

  const fallbackDir = candidateDirs[0] || path.resolve(cwd, '../../backend-v2');
  return {
    backendDir: fallbackDir,
    collectorPath: path.join(fallbackDir, 'collector.json'),
    iconsDir: path.join(fallbackDir, 'icons'),
    pidFile: path.join(fallbackDir, 'acquired.pid'),
  };
}
