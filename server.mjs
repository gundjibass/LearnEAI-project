import { createServer } from 'node:http';
import { access, readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { PUBLIC_FILES } from './scripts/site-files.mjs';

const projectRoot = fileURLToPath(new URL('./', import.meta.url));
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml' };

// Development/preview convenience only. The published dist/ has no Node code.
export function createStaticServer({ root = projectRoot, basePath = '/' } = {}) {
  if (!basePath.startsWith('/') || !basePath.endsWith('/') ||
      new URL(basePath, 'http://localhost').pathname !== basePath) {
    throw new Error('The preview base path must start and end with /, for example /LearnEAI-project/.');
  }
  return createServer(async (req, res) => {
    if (!['GET', 'HEAD'].includes(req.method)) {
      res.writeHead(405, { Allow: 'GET, HEAD' });
      return res.end('Method not allowed');
    }
    try {
      const pathname = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
      if (basePath !== '/' && (pathname === '/' || pathname === basePath.slice(0, -1))) {
        res.writeHead(308, { Location: basePath });
        return res.end();
      }
      if (!pathname.startsWith(basePath)) { res.writeHead(404); return res.end('Not found'); }
      const relativePath = pathname.slice(basePath.length) || 'index.html';
      if (!PUBLIC_FILES.includes(relativePath)) { res.writeHead(404); return res.end('Not found'); }
      const body = await readFile(path.join(root, relativePath));
      res.writeHead(200, {
        'Content-Type': `${types[path.extname(relativePath)]}; charset=utf-8`,
        'Cache-Control': 'no-store',
        'X-Content-Type-Options': 'nosniff',
      });
      res.end(req.method === 'HEAD' ? undefined : body);
    } catch { res.writeHead(404); res.end('Not found'); }
  });
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const serveDist = process.argv.includes('--dist');
  const root = serveDist ? path.join(projectRoot, 'dist') : projectRoot;
  const basePath = process.argv.find(arg => arg.startsWith('--base='))?.slice(7) || '/';
  if (serveDist) await access(path.join(root, 'index.html')).catch(() => {
    throw new Error('No static build found. Run npm run build (or node scripts/build.mjs) first.');
  });
  const port = Number(process.env.PORT || 5173);
  createStaticServer({ root, basePath }).listen(port, '127.0.0.1', () => {
    console.log(`Roomform ${serveDist ? 'static preview' : 'development server'}: http://localhost:${port}${basePath}`);
  });
}
