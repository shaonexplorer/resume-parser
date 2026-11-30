/**
 * Privacy-safe structured logging using Pino.
 * No raw document content, emails, phones, or evidence in logs.
 */

import pino from 'pino';
import { getEnvConfig } from '../config/env.js';

let loggerInstance: pino.Logger | null = null;

export function getLogger(): pino.Logger {
  if (loggerInstance) {
    return loggerInstance;
  }

  const env = getEnvConfig();

  const transport = env.NODE_ENV === 'development'
    ? {
        target: 'pino-pretty',
        options: {
          colorize: true,
          translateTime: 'HH:MM:ss Z',
          ignore: 'pid,hostname',
        },
      }
    : undefined;

  loggerInstance = pino({
    level: env.LOG_LEVEL,
    transport,
    // Redact sensitive fields automatically
    redact: {
      paths: [
        '*.resume.content',
        '*.resume.content.*',
        '*.job_description.content',
        '*.job_description.content.*',
        '*.email',
        '*.phone',
        '*.phoneNumber',
        '*.address',
        '*.ssn',
        '*.creditCard',
        '*.password',
        '*.token',
        '*.secret',
        '*.authorization',
        'req.body.resume',
        'req.body.job_description',
        'resume',
        'job_description',
        'content',
        'matchedText',
        'evidence.reference',
      ],
      censor: '[REDACTED]',
    },
    // Base log fields
    base: {
      service: 'resume-jd-scorer',
      version: process.env['npm_package_version'] || '1.0.0',
    },
  });

  return loggerInstance;
}

export function createRequestLogger(requestId: string): pino.Logger {
  return getLogger().child({ request_id: requestId });
}

// Logging helper functions that ensure privacy
export function logRequestStart(logger: pino.Logger, format: string, resumeLength: number, jdLength: number): void {
  logger.info({
    event: 'score_request_start',
    resume_format: format,
    resume_length: resumeLength,
    jd_length: jdLength,
  }, 'Score request started');
}

export function logRequestComplete(
  logger: pino.Logger,
  durationMs: number,
  status: string,
  scoreable: boolean,
  atsScore: number | null,
  scoreVersion: string
): void {
  logger.info({
    event: 'score_request_complete',
    duration_ms: durationMs,
    status,
    scoreable,
    ats_score: scoreable ? atsScore : null,
    score_version: scoreVersion,
  }, 'Score request completed');
}

export function logRequestError(
  logger: pino.Logger,
  error: Error,
  statusCode: number
): void {
  logger.error({
    event: 'score_request_error',
    error_code: error.name,
    error_message: error.message,
    status_code: statusCode,
    // Stack trace only in development
    stack: process.env['NODE_ENV'] === 'development' ? error.stack : undefined,
  }, 'Score request failed');
}

export function logValidationError(logger: pino.Logger, errors: Array<{ field: string; message: string }>): void {
  logger.warn({
    event: 'validation_error',
    error_count: errors.length,
    fields: errors.map((e) => e.field),
  }, 'Request validation failed');
}

export function logRateLimit(logger: pino.Logger, ip: string): void {
  logger.warn({
    event: 'rate_limit_exceeded',
    // Don't log full IP in production
    ip_hash: hashIP(ip),
  }, 'Rate limit exceeded');
}

export function logInjectionDetected(logger: pino.Logger, flags: string[]): void {
  logger.warn({
    event: 'injection_detected',
    flag_categories: flags,
    flag_count: flags.length,
  }, 'Prompt injection patterns detected');
}

function hashIP(ip: string): string {
  // Simple hash for logging without exposing full IP
  let hash = 0;
  for (let i = 0; i < ip.length; i++) {
    hash = ((hash << 5) - hash) + ip.charCodeAt(i);
    hash |= 0;
  }
  return Math.abs(hash).toString(16);
}