// Local preview without the database: serves the site on localhost and answers the lesson
// page's Supabase read from dev/fixtures/<id>.json, so the player can be tried with no keys.
//   node dev/serve.js [port]          then open http://localhost:4173/l/<fixture id>
// DEV_STORAGE=<supabase url> redirects /storage/* there (background music).
import http from "node:http";
import fs from "node:fs/promises";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..");
const port = Number(process.argv[2]) || 4173;
process.env.SUPABASE_URL = `http://localhost:${port}`;
process.env.SUPABASE_ANON_KEY = "dev";
const { default: lessonPage } = await import("../api/lesson.js");

const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".png": "image/png", ".svg": "image/svg+xml", ".webmanifest": "application/manifest+json" };

function shim(res) {
  return {
    status(code) { res.statusCode = code; return this; },
    setHeader(k, v) { res.setHeader(k, v); },
    send(body) { res.end(body); },
    json(obj) { res.setHeader("Content-Type", "application/json"); res.end(JSON.stringify(obj)); },
  };
}

http
  .createServer(async (req, res) => {
    const url = new URL(req.url, `http://localhost:${port}`);
    try {
      const l = url.pathname.match(/^\/l\/([0-9a-f-]{36})$/i);
      if (l) return await lessonPage({ query: { ...Object.fromEntries(url.searchParams), id: l[1] } }, shim(res));
      if (url.pathname === "/api/config") {
        res.setHeader("Content-Type", "application/json");
        return res.end(JSON.stringify({ url: `http://localhost:${port}`, anonKey: "dev" }));
      }
      if (url.pathname === "/rest/v1/lessons") {
        const id = (url.searchParams.get("id") || "").replace(/^eq\./, "");
        res.setHeader("Content-Type", "application/json");
        if (id) {
          const row = /^[0-9a-f-]{36}$/i.test(id) ? await fs.readFile(path.join(root, "dev/fixtures", `${id}.json`), "utf8").catch(() => null) : null;
          return res.end(row ? `[${row}]` : "[]");
        }
        // List queries (home page, projector): every fixture, filtered by eq.<value> params.
        const dir = path.join(root, "dev/fixtures");
        const rows = await Promise.all((await fs.readdir(dir)).filter((f) => f.endsWith(".json")).map(async (f) => ({ id: f.slice(0, -5), ...JSON.parse(await fs.readFile(path.join(dir, f), "utf8")) })));
        const eq = [...url.searchParams].filter(([, v]) => v.startsWith("eq.")).map(([k, v]) => [k, v.slice(3)]);
        return res.end(JSON.stringify(rows.filter((r) => eq.every(([k, v]) => String(r[k]) === v))));
      }
      if (url.pathname.startsWith("/storage/")) {
        if (!process.env.DEV_STORAGE) return res.writeHead(404).end();
        return res.writeHead(302, { Location: process.env.DEV_STORAGE + url.pathname }).end();
      }
      const file = path.join(root, url.pathname === "/" ? "index.html" : url.pathname);
      if (!file.startsWith(root + path.sep)) return res.writeHead(403).end();
      const body = await fs.readFile(file);
      res.writeHead(200, { "Content-Type": TYPES[path.extname(file)] || "application/octet-stream" }).end(body);
    } catch (err) {
      if (!res.headersSent) res.writeHead(err.code === "ENOENT" ? 404 : 500);
      res.end(String(err.code === "ENOENT" ? "not found" : err.message));
    }
  })
  .listen(port, "127.0.0.1", () => console.log(`http://localhost:${port}`));
