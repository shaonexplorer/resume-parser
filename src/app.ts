/**
 * Express application factory.
 * Separates app creation from server listening for testability.
 */

import express from "express";
import type { Request, Response } from "express";
import { getEnvConfig } from "./config/env.js";
import {
  requestIdMiddleware,
  requestSizeLimitMiddleware,
  createRateLimiter,
} from "./http/middleware/request-limits.js";
import {
  errorHandlerMiddleware,
  notFoundHandler,
} from "./http/middleware/error-handler.js";
import scoreResumeRouter from "./http/routes/score-resume.route.js";
import { getLogger } from "./infrastructure/logger.js";
import { HealthResponseSchema } from "./shared/schemas.js";

export function createApp(): express.Express {
  const env = getEnvConfig();
  const logger = getLogger();

  const app = express();

  // Trust proxy for rate limiting behind reverse proxy
  app.set("trust proxy", 1);

  // Request ID (must be first)
  app.use(requestIdMiddleware());

  // Body parsing with size limit
  app.use(express.json({ limit: env.MAX_REQUEST_BYTES }));
  app.use(express.urlencoded({ extended: true, limit: env.MAX_REQUEST_BYTES }));

  // Request size limit check
  app.use(requestSizeLimitMiddleware());

  // Rate limiting
  // app.use(createRateLimiter());

  // CORS (configure for production)
  app.use((_req: Request, res: Response, next: () => void) => {
    res.setHeader("Access-Control-Allow-Origin", "*");
    res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
    res.setHeader("Access-Control-Allow-Headers", "Content-Type, X-Request-ID");
    res.setHeader("Access-Control-Max-Age", "86400");
    next();
  });

  // Health check endpoint (no rate limiting)
  app.get("/health", (_req: Request, res: Response) => {
    const response = HealthResponseSchema.parse({
      status: "ok" as const,
      version: process.env["npm_package_version"] || "1.0.0",
      uptime: process.uptime(),
    });
    res.json(response);
  });

  // API routes
  app.use("/", scoreResumeRouter);

  // 404 handler
  app.use(notFoundHandler());

  // Error handler (must be last)
  app.use(errorHandlerMiddleware());

  return app;
}
