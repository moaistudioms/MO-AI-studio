import express from "express";
import { api } from "./api.mjs";
import { fileURLToPath } from "node:url";
const app = express();
app.disable("x-powered-by");
app.use((req, res, next) => {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Referrer-Policy", "same-origin");
  if (req.path.startsWith("/api/")) return api(req, res);
  next();
});
if (process.argv.includes("--dev")) {
  const { createServer } =
    await import("./سایت/node_modules/vite/dist/node/index.js");
  const vite = await createServer({
    root: fileURLToPath(new URL("./سایت/", import.meta.url)),
    server: { middlewareMode: true, hmr: { port: 24681 } },
  });
  app.use(vite.middlewares);
} else
  app.use(
    express.static(fileURLToPath(new URL("./سایت/dist/", import.meta.url))),
  );
app.use((err, req, res, next) => res.status(500).json({ error: "server" }));
app.listen(Number(process.env.PORT || 4010), process.env.HOST || "127.0.0.1");
