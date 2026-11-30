/**
 * Centralized error handling middleware.
 * Maps errors to safe HTTP responses without leaking sensitive data.
 */

import type { Request, Response, NextFunction } from 'express';
import { ZodError } from 'zod';
import { getLogger } from '../../infrastructure/logger.js';
import {
  AppError,
  ValidationError,
  InvalidRequestBodyError,
  UnsupportedFormatError,
  PayloadTooLargeError,
  RateLimitExceededError,
  InternalError,
  PdfExtractionError,
  isAppError,
  isZodError,
  ErrorCode,
} from '../../shared/errors.js';
import { ErrorResponseSchema } from '../../shared/schemas.js';

/**
 * Global error handler middleware.
 */
export function errorHandlerMiddleware(): (err: Error, req: Request, res: Response, _next: NextFunction) => void {
  return (err: Error, req: Request, res: Response, _next: NextFunction): void => {
    const logger = getLogger();
    const requestId = (req as any).requestId || 'unknown';

    // Log error
    logError(logger, err, requestId, req.path);

    // Handle known error types
    if (isAppError(err)) {
      sendAppErrorResponse(res, err, requestId);
      return;
    }

    // Handle Zod validation errors
    if (err instanceof ZodError || isZodError(err)) {
      sendZodErrorResponse(res, err, requestId);
      return;
    }

    // Handle JSON parse errors
    if (err instanceof SyntaxError && 'status' in err && (err as any).status === 400 && 'body' in err) {
      sendJsonParseErrorResponse(res, requestId);
      return;
    }

    // Handle multer/file upload errors
    if (err.name === 'MulterError') {
      sendMulterErrorResponse(res, err as Error & { code: string }, requestId);
      return;
    }

    // Unknown error - generic 500
    sendInternalErrorResponse(res, requestId);
  };
}

function logError(logger: ReturnType<typeof getLogger>, err: Error, requestId: string, path: string): void {
  if (isAppError(err)) {
    logger.warn({
      event: 'request_error',
      request_id: requestId,
      path,
      error_code: err.code,
      error_message: err.message,
      status_code: err.statusCode,
    }, 'Application error');
  } else {
    logger.error({
      event: 'request_error',
      request_id: requestId,
      path,
      error_name: err.name,
      error_message: err.message,
      stack: process.env['NODE_ENV'] === 'development' ? err.stack : undefined,
    }, 'Unexpected error');
  }
}

function sendAppErrorResponse(res: Response, err: AppError, requestId: string): void {
  const response = ErrorResponseSchema.parse({
    error: {
      code: err.code,
      message: err.message,
      details: err.details,
      request_id: requestId,
    },
  });

  res.status(err.statusCode).json(response);
}

function sendZodErrorResponse(res: Response, err: ZodError | { errors: Array<{ path: (string | number)[]; message: string }> }, requestId: string): void {
  const zodError = err as ZodError;
  const details = zodError.errors.map((e) => ({
    field: e.path.join('.'),
    message: e.message,
    code: 'VALIDATION_ERROR',
  }));

  const validationError = new ValidationError('Request validation failed', details);

  const response = ErrorResponseSchema.parse({
    error: {
      code: validationError.code,
      message: validationError.message,
      details: validationError.details,
      request_id: requestId,
    },
  });

  res.status(400).json(response);
}

function sendJsonParseErrorResponse(res: Response, requestId: string): void {
  const error = new InvalidRequestBodyError('Invalid JSON in request body');

  const response = ErrorResponseSchema.parse({
    error: {
      code: error.code,
      message: error.message,
      request_id: requestId,
    },
  });

  res.status(400).json(response);
}

function sendMulterErrorResponse(res: Response, err: Error & { code: string }, requestId: string): void {
  let message = 'File upload error';
  let code = 'UPLOAD_ERROR';
  let statusCode = 400;

  switch (err.code) {
    case 'LIMIT_FILE_SIZE':
      message = 'File size exceeds maximum allowed';
      code = 'PAYLOAD_TOO_LARGE';
      statusCode = 413;
      break;
    case 'LIMIT_FILE_COUNT':
      message = 'Too many files uploaded';
      break;
    case 'LIMIT_UNEXPECTED_FILE':
      message = 'Unexpected file field';
      break;
    default:
      message = `Upload error: ${err.message}`;
  }

  const appError = new AppError(code as ErrorCode, message, statusCode);

  const response = ErrorResponseSchema.parse({
    error: {
      code: appError.code,
      message: appError.message,
      request_id: requestId,
    },
  });

  res.status(statusCode).json(response);
}

function sendInternalErrorResponse(res: Response, requestId: string): void {
  const error = new InternalError();

  const response = ErrorResponseSchema.parse({
    error: {
      code: error.code,
      message: error.message,
      request_id: requestId,
    },
  });

  res.status(500).json(response);
}

/**
 * Not found handler for unmatched routes.
 */
export function notFoundHandler(): (req: Request, res: Response) => void {
  return (req: Request, res: Response): void => {
    const requestId = (req as any).requestId || 'unknown';

    const response = ErrorResponseSchema.parse({
      error: {
        code: 'NOT_FOUND',
        message: `Route ${req.method} ${req.path} not found`,
        request_id: requestId,
      },
    });

    res.status(404).json(response);
  };
}