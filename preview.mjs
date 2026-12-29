// Development API middleware. Load lazily to keep Vite startup independent from Postgres.
export function attach(server) {
  process.env.MO_PREVIEW = "1";
  server.middlewares.use((req, res, next) => {
    if (!req.url?.startsWith("/api/")) return next();
    import("./api.mjs")
      .then(({ api }) => api(req, res))
      .catch(() => {
        res.statusCode = 500;
        res.end();
      });
  });
}
