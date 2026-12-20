// A local copy of the deployed setup: the same Lambda handler, served over
// plain HTTP, plus the static files. No AWS account, no credentials, no Docker.
//
//   node local/dev-server.mjs
//   open http://localhost:3000
//
// With CACHE_TABLE set and DynamoDB Local running, the cache path is exercised
// too; without it the handler skips the cache and still answers.

import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";
import { handler } from "../lambda/api.mjs";

const root = fileURLToPath(new URL("../", import.meta.url));
const port = Number(process.env.PORT || 3000);

const types = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".svg": "image/svg+xml",
  ".json": "application/json",
  ".md": "text/markdown; charset=utf-8",
};

const server = createServer(async (req, res) => {
  const url = new URL(req.url, `http://localhost:${port}`);

  if (url.pathname.startsWith("/forecast") || url.pathname === "/health") {
    const event = {
      rawPath: url.pathname,
      queryStringParameters: Object.fromEntries(url.searchParams),
    };
    const out = await handler(event);
    res.writeHead(out.statusCode, out.headers);
    res.end(out.body);
    return;
  }

  const rel = url.pathname === "/" ? "/index.html" : url.pathname;
  const file = join(root, normalize(rel).replace(/^(\.\.[/\\])+/, ""));
  try {
    const body = await readFile(file);
    res.writeHead(200, { "content-type": types[extname(file)] || "application/octet-stream" });
    res.end(body);
  } catch {
    res.writeHead(404, { "content-type": "text/plain" });
    res.end("not here");
  }
});

server.listen(port, () => {
  console.log(`frostline on http://localhost:${port}  (cache: ${process.env.CACHE_TABLE ? "dynamodb" : "off"})`);
});
