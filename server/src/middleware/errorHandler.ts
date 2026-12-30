import type { NextFunction, Request, Response } from 'express';
import { ZodError } from 'zod';
import { AppError } from '../utils/errors.js';

const BODY_PARSER_ERROR_TYPES = new Set([
  'entity.too.large',
  'entity.parse.failed',
  'encoding.unsupported',
  'charset.unsupported',
  'request.aborted',
  'request.size.invalid',
  'stream.encoding.set',
  'stream.not.readable',
  'parameters.too.many',
]);

interface BodyParserErrorLike {
  type?: unknown;
  status?: unknown;
  statusCode?: unknown;
}

function isRequestBodyError(err: unknown): err is BodyParserErrorLike {
  if (typeof err !== 'object' || err === null) return false;
  const candidate = err as BodyParserErrorLike;
  return typeof candidate.type === 'string' && BODY_PARSER_ERROR_TYPES.has(candidate.type);
}

function getRequestBodyErrorStatus(err: BodyParserErrorLike): number | null {
  if (err.type === 'entity.too.large') return 413;
  if (typeof err.status === 'number') return err.status;
  if (typeof err.statusCode === 'number') return err.statusCode;
  return null;
}

export function notFoundHandler(_req: Request, _res: Response, next: NextFunction): void {
  next(new AppError(404, 'route_not_found', 'Endpoint not found.'));
}

export function errorHandler(
  err: unknown,
  _req: Request,
  res: Response,
  _next: NextFunction
): void {
  if (err instanceof AppError) {
    res.status(err.statusCode).json({
      error: err.code,
      message: err.message,
      ...(err.details ? { details: err.details } : {}),
    });
    return;
  }

  if (err instanceof ZodError) {
    res.status(400).json({
      error: 'validation_error',
      message: 'Request validation failed.',
      details: err.issues.map((issue) => ({
        path: issue.path.join('.'),
        message: issue.message,
      })),
    });
    return;
  }

  if (isRequestBodyError(err)) {
    const status = getRequestBodyErrorStatus(err);
    if (status === 413) {
      res.status(413).json({
        error: 'file_too_large',
        message: 'Image upload must be 2 MB or smaller.',
      });
      return;
    }
    if (status === 415) {
      res.status(415).json({
        error: 'unsupported_media_type',
        message: 'Unsupported request content type.',
      });
      return;
    }
    res.status(400).json({
      error: 'invalid_request_body',
      message: 'Request body could not be parsed.',
    });
    return;
  }

  const isDuplicateKey =
    typeof err === 'object' &&
    err !== null &&
    'code' in err &&
    (err as { code?: number }).code === 11000;

  if (isDuplicateKey) {
    res.status(409).json({
      error: 'duplicate_resource',
      message: 'A record with this unique value already exists.',
    });
    return;
  }

  const message =
    process.env.NODE_ENV === 'production'
      ? 'An unexpected internal server error occurred.'
      : err instanceof Error
        ? err.message
        : 'Unknown server error.';

  res.status(500).json({
    error: 'internal_error',
    message,
  });
}
