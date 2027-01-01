// A tiny local server. Location works on http://localhost, but not on a phone over plain http.
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
const PUBLIC = /^(index\.html|(js|css|fonts|vendor)\/[\w.-]+)$/;
const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css", ".woff2": "font/woff2" };

export const serve = (port) => new Promise((ok) => {
  const server = createServer(async (req, res) => {
    const path = new URL(req.url, "http://x").pathname.slice(1) || "index.html";
    if (!PUBLIC.test(path)) return res.writeHead(404).end();
    try {
      const body = await readFile(join(root, path));
      res.writeHead(200, { "content-type": TYPES[extname(path)] || "text/plain" }).end(body);
    } catch { res.writeHead(404).end(); }
  });
  server.listen(port, "127.0.0.1", () => ok(server));
});

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const port = Number(process.env.PORT) || 8080;
  await serve(port);
  console.log(`Deedwalk is at http://localhost:${port}`);
}
