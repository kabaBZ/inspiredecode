export type ErrorCode =
  | 'NOT_SUPPORTED_PAGE'
  | 'CAPTURE_FAILED'
  | 'IMAGE_FETCH_FAILED'
  | 'PROBE_FAILED'
  | 'MODEL_ERROR'
  | 'INVALID_BLUEPRINT'
  | 'EXPORT_FAILED'
  | 'STORAGE_ERROR'
  | 'PERMISSION_DENIED'
  | 'UNKNOWN';

export interface AppErrorShape {
  code: ErrorCode;
  message: string;
  details?: unknown;
}

export class AppError extends Error {
  readonly code: ErrorCode;
  readonly details?: unknown;

  constructor(code: ErrorCode, message: string, details?: unknown) {
    super(message);
    this.name = 'AppError';
    this.code = code;
    this.details = details;
  }
}

export function toAppErrorShape(error: unknown): AppErrorShape {
  if (error instanceof AppError) {
    return {
      code: error.code,
      message: error.message,
      ...(error.details === undefined ? {} : { details: error.details }),
    };
  }
  if (error instanceof Error) {
    return { code: 'UNKNOWN', message: error.message };
  }
  return { code: 'UNKNOWN', message: String(error) };
}
