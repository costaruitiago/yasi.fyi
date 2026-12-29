// Builds the site and serves it on this computer, for development.
import './build.mjs';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';

const TYPES = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript', '.json': 'application/json', '.svg': 'image/svg+xml', '.xml': 'application/xml', '.csv': 'text/csv', '.woff2': 'font/woff2' };
const root = path.resolve('dist');
const port = Number(process.env.PORT ?? 4321);

http.createServer((request, response) => {
  const { pathname } = new URL(request.url, 'http://localhost');
  let file = path.join(root, path.normalize(pathname));
  if (pathname.endsWith('/')) file = path.join(file, 'index.html');
  const found = file.startsWith(root + path.sep) && fs.existsSync(file) && fs.statSync(file).isFile();
  if (!found) file = path.join(root, '404.html');
  response.writeHead(found ? 200 : 404, { 'Content-Type': TYPES[path.extname(file)] ?? 'application/octet-stream' });
  fs.createReadStream(file).pipe(response);
}).listen(port, '127.0.0.1', () => console.log(`http://localhost:${port}`));
