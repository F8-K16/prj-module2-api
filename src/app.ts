import cors from "cors";
import express from "express";
import helmet from "helmet";
import rateLimit from "express-rate-limit";
import { env } from "./env";
import { errorHandler, notFound } from "./middleware/auth";
import { authRoutes } from "./routes/auth.routes";
import { catalogRoutes } from "./routes/catalog.routes";
import { eventRoutes } from "./routes/events.routes";
import { libraryRoutes } from "./routes/library.routes";
import { searchRoutes } from "./routes/search.routes";

export function createApp() {
  const app = express();
  app.disable("x-powered-by");
  app.use(
    helmet({
      crossOriginResourcePolicy: { policy: "cross-origin" },
    }),
  );
  app.use(
    cors({
      origin(origin, callback) {
        if (!origin || env.corsOrigins.includes(origin)) {
          callback(null, true);
          return;
        }
        callback(null, false);
      },
    }),
  );
  app.use(express.json({ limit: "100kb" }));

  const authLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 60,
    standardHeaders: true,
    legacyHeaders: false,
    message: { message: "Too many requests" },
  });

  app.get("/health", (_req, res) => {
    res.json({ ok: true });
  });
  app.use("/auth", authLimiter, authRoutes);
  app.use(catalogRoutes);
  app.use(searchRoutes);
  app.use(eventRoutes);
  app.use(libraryRoutes);
  app.use(notFound);
  app.use(errorHandler);
  return app;
}
