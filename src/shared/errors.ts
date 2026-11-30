/**
 * Custom error classes and error codes for the Resume-to-JD Scoring Service.
 */

export enum ErrorCode {
  VALIDATION_ERROR = 'VALIDATION_ERROR',
  INVALID_REQUEST_BODY = 'INVALID_REQUEST_BODY',
  UNSUPPORTED_FORMAT = 'UNSUPPORTED_FORMAT',
  PAYLOAD_TOO_LARGE = 'PAYLOAD_TOO_LARGE',
  RATE_LIMIT_EXCEEDED = 'RATE_LIMIT_EXCEEDED',
  INTERNAL_ERROR = 'INTERNAL_ERROR',
  PDF_EXTRACTION_FAILED = 'PDF_EXTRACTION_FAILED',
  CONFIGURATION_ERROR = 'CONFIGURATION_ERROR',
}

export class AppError extends Error {
  public readonly code: ErrorCode;
  public readonly statusCode: number;
  public readonly details?: Array<{ field: string; message: string; code: string }>;

  constructor(
    code: ErrorCode,
    message: string,
    statusCode: number = 500,
    details?: Array<{ field: string; message: string; code: string }>
  ) {
    super(message);
    this.name = 'AppError';
    this.code = code;
    this.statusCode = statusCode;
    this.details = details;

    // Maintains proper stack trace in V8 environments
    if (Error.captureStackTrace) {
      Error.captureStackTrace(this, AppError);
    }
  }
}

export class ValidationError extends AppError {
  constructor(
    message: string,
    details: Array<{ field: string; message: string; code: string }>
  ) {
    super(ErrorCode.VALIDATION_ERROR, message, 400, details);
    this.name = 'ValidationError';
  }
}

export class InvalidRequestBodyError extends AppError {
  constructor(message: string = 'Invalid request body') {
    super(ErrorCode.INVALID_REQUEST_BODY, message, 400);
    this.name = 'InvalidRequestBodyError';
  }
}

export class UnsupportedFormatError extends AppError {
  constructor(format: string, supported: string[]) {
    super(
      ErrorCode.UNSUPPORTED_FORMAT,
      `Unsupported format: ${format}. Supported formats: ${supported.join(', ')}`,
      415
    );
    this.name = 'UnsupportedFormatError';
  }
}

export class PayloadTooLargeError extends AppError {
  constructor(maxBytes: number) {
    super(
      ErrorCode.PAYLOAD_TOO_LARGE,
      `Request payload exceeds maximum size of ${maxBytes} bytes`,
      413
    );
    this.name = 'PayloadTooLargeError';
  }
}

export class RateLimitExceededError extends AppError {
  constructor(windowMs: number, maxRequests: number) {
    super(
      ErrorCode.RATE_LIMIT_EXCEEDED,
      `Rate limit exceeded. Maximum ${maxRequests} requests per ${windowMs}ms`,
      429
    );
    this.name = 'RateLimitExceededError';
  }
}

export class InternalError extends AppError {
  constructor(message: string = 'An unexpected error occurred') {
    super(ErrorCode.INTERNAL_ERROR, message, 500);
    this.name = 'InternalError';
  }
}

export class PdfExtractionError extends AppError {
  constructor(message: string = 'Failed to extract text from PDF') {
    super(ErrorCode.PDF_EXTRACTION_FAILED, message, 400);
    this.name = 'PdfExtractionError';
  }
}

export class ConfigurationError extends AppError {
  constructor(message: string) {
    super(ErrorCode.CONFIGURATION_ERROR, message, 500);
    this.name = 'ConfigurationError';
  }
}

/**
 * Type guard to check if an error is an AppError
 */
export function isAppError(error: unknown): error is AppError {
  return error instanceof AppError;
}

/**
 * Type guard to check if an error is a Zod validation error
 */
export function isZodError(error: unknown): error is { errors: Array<{ path: (string | number)[]; message: string }> } {
  return (
    typeof error === 'object' &&
    error !== null &&
    'errors' in error &&
    Array.isArray((error as { errors: unknown }).errors)
  );
}