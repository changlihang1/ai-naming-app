// 本地开发服务器：不装 Vercel CLI 也能跑，行为和 vercel dev 基本一致
// 用法：npm run dev  然后打开 http://localhost:3000
import 'dotenv/config';
import http from 'node:http';
import path from 'node:path';
import { readFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const root = path.dirname(fileURLToPath(import.meta.url));
const port = Number(process.env.PORT) || 3000;

const apiRoutes = {};
for (const name of ['name', 'history', 'models']) {
  apiRoutes[`/api/${name}`] = (await import(`./api/${name}.js`)).default;
}

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.png': 'image/png'
};

async function readBody(req) {
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  return Buffer.concat(chunks).toString('utf8');
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://localhost:${port}`);

  const handler = apiRoutes[url.pathname];
  if (handler) {
    const raw = await readBody(req);
    let parsed = {};
    if (raw) {
      try {
        parsed = JSON.parse(raw);
      } catch {
        parsed = {};
      }
    }
    req.body = parsed;
    req.query = Object.fromEntries(url.searchParams.entries());

    // 补上 Vercel 里才有的两个便捷方法
    res.status = (code) => {
      res.statusCode = code;
      return res;
    };
    res.json = (obj) => {
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.end(JSON.stringify(obj));
      return res;
    };

    try {
      await handler(req, res);
    } catch (error) {
      if (!res.headersSent) {
        res.statusCode = 500;
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        res.end(JSON.stringify({ ok: false, error: String(error?.message || error) }));
      } else {
        res.end();
      }
    }
    return;
  }

  const relative = url.pathname === '/' ? 'index.html' : decodeURIComponent(url.pathname).replace(/^\/+/, '');
  const filePath = path.join(root, relative);
  if (!filePath.startsWith(root) || !existsSync(filePath)) {
    res.statusCode = 404;
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.end('404 Not Found');
    return;
  }
  const content = await readFile(filePath);
  res.setHeader('Content-Type', MIME[path.extname(filePath)] || 'application/octet-stream');
  res.end(content);
});

server.listen(port, () => {
  console.log(`AI 起名平台已启动：http://localhost:${port}`);
  if (process.env.MOCK_AI === '1') console.log('MOCK_AI=1：当前为无密钥模拟模式');
});
