/**
 * HTTP Server entry point.
 */

import { createApp } from "./app.js";
import { getEnvConfig } from "./config/env.js";
import { getLogger } from "./infrastructure/logger.js";

async function main(): Promise<void> {
  const env = getEnvConfig();
  const logger = getLogger();

  const app = createApp();

  const server = app.listen(env.PORT, "0.0.0.0", () => {
    logger.info(
      {
        event: "server_start",
        port: env.PORT,
        env: env.NODE_ENV,
        pid: process.pid,
      },
      `Server listening on port ${env.PORT}`,
    );
  });

  // Graceful shutdown
  const shutdown = (signal: string): void => {
    logger.info(
      { event: "server_shutdown", signal },
      `Received ${signal}, shutting down gracefully`,
    );

    server.close(() => {
      logger.info({ event: "server_stopped" }, "Server stopped");
      process.exit(0);
    });

    // Force close after 10 seconds
    setTimeout(() => {
      logger.error(
        { event: "server_force_stop" },
        "Forced shutdown after timeout",
      );
      process.exit(1);
    }, 10000);
  };

  process.on("SIGTERM", () => shutdown("SIGTERM"));
  process.on("SIGINT", () => shutdown("SIGINT"));

  // Handle uncaught errors
  process.on("uncaughtException", (err) => {
    logger.fatal(
      { event: "uncaught_exception", error: err.message, stack: err.stack },
      "Uncaught exception",
    );
    shutdown("uncaughtException");
  });

  process.on("unhandledRejection", (reason) => {
    logger.fatal(
      { event: "unhandled_rejection", reason: String(reason) },
      "Unhandled rejection",
    );
    shutdown("unhandledRejection");
  });
}

main().catch((err) => {
  console.error("Failed to start server:", err);
  process.exit(1);
});
