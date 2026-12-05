/* Tiny local dev server (no dependencies).
   Usage:  node scripts/serve.js [port]
   Serves the project folder and, like GitHub Pages, turns /adm into /adm/. */
const http = require("http");
const fs = require("fs");
const path = require("path");

const root = path.resolve(__dirname, "..");
const port = Number(process.argv[2]) || 5173;
const types = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".ico": "image/x-icon",
};

http
  .createServer((req, res) => {
    const url = decodeURIComponent(req.url.split("?")[0]);
    let file = path.join(root, url);
    if (!file.startsWith(root)) { res.writeHead(403); return res.end(); }

    fs.stat(file, (err, st) => {
      if (!err && st.isDirectory()) {
        if (!url.endsWith("/")) { res.writeHead(301, { Location: url + "/" }); return res.end(); }
        file = path.join(file, "index.html");
      }
      fs.readFile(file, (e, data) => {
        if (e) { res.writeHead(404); return res.end("404 Not found"); }
        res.writeHead(200, { "Content-Type": types[path.extname(file)] || "application/octet-stream", "Cache-Control": "no-store" });
        res.end(data);
      });
    });
  })
  .listen(port, () => console.log(`Portfolio running at http://localhost:${port}/  (admin: /adm)`));
