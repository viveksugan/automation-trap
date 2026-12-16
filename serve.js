// Minimal local web server (browsers will not load ES modules from file://). Run with: npm start
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";

const FILES = {
  "/": ["index.html", "text/html"],
  "/index.html": ["index.html", "text/html"],
  "/app.js": ["app.js", "text/javascript"],
  "/worker.js": ["worker.js", "text/javascript"],
  "/analysis.js": ["analysis.js", "text/javascript"],
  "/default-result.js": ["default-result.js", "text/javascript"],
  "/engine.js": ["engine.js", "text/javascript"],
  "/presets.js": ["presets.js", "text/javascript"],
};
const port = Number(process.env.PORT) || 5173;

createServer(async (req, res) => {
  const file = FILES[req.url.split("?")[0]];
  if (!file) return res.writeHead(404).end("Not found");
  const body = await readFile(new URL(file[0], import.meta.url));
  res.writeHead(200, { "Content-Type": `${file[1]}; charset=utf-8`, "Cache-Control": "no-store" }).end(body);
}).listen(port, "127.0.0.1", () => console.log(`Open http://localhost:${port}`));
