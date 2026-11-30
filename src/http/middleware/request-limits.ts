/**
 * Request size limiting and rate limiting middleware.
 */

import type { Request, Response, NextFunction } from 'express';
import { rateLimit } from 'express-rate-limit';
import { getEnvConfig } from '../../config/env.js';
import { PayloadTooLargeError, RateLimitExceededError } from '../../shared/errors.js';

/**
 * Request body size limit middleware.
 * Express.json() has a limit option but we also add a custom check for clarity.
 */
export function requestSizeLimitMiddleware(): (req: Request, res: Response, next: NextFunction) => void {
  const env = getEnvConfig();

  return (req: Request, res: Response, next: NextFunction): void => {
    const contentLength = req.headers['content-length'];
    if (contentLength) {
      const length = parseInt(contentLength, 10);
      if (length > env.MAX_REQUEST_BYTES) {
        throw new PayloadTooLargeError(env.MAX_REQUEST_BYTES);
      }
    }
    next();
  };
}

/**
 * Rate limiting middleware.
 */
export function createRateLimiter() {
  const env = getEnvConfig();

  return rateLimit({
    windowMs: env.RATE_LIMIT_WINDOW_MS,
    max: env.RATE_LIMIT_MAX_REQUESTS,
    message: {
      error: {
        code: 'RATE_LIMIT_EXCEEDED',
        message: `Rate limit exceeded. Maximum ${env.RATE_LIMIT_MAX_REQUESTS} requests per ${env.RATE_LIMIT_WINDOW_MS}ms`,
      },
    },
    standardHeaders: true,
    legacyHeaders: false,
    keyGenerator: (req: Request) => req.ip || 'unknown',
    handler: (_req: Request, res: Response, _next: NextFunction, options: { message: unknown }) => {
      res.status(429).json(options.message);
    },
    skip: (req: Request) => {
      // Skip rate limiting for health checks
      return req.path === '/health';
    },
  });
}

/**
 * Request ID middleware - adds unique request ID to each request.
 */
export function requestIdMiddleware(): (req: Request, res: Response, next: NextFunction) => void {
  return (req: Request, res: Response, next: NextFunction): void => {
    const requestId = req.headers['x-request-id'] as string ||
      `req_${Date.now()}_${Math.random().toString(36).slice(2, 11)}`;

    (req as any).requestId = requestId;
    res.setHeader('X-Request-ID', requestId);
    next();
  };
}