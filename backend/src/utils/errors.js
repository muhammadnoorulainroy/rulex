/**
 * Custom Error Classes
 * Provides structured error handling with HTTP status codes
 */

class AppError extends Error {
  constructor(message, statusCode = 500, isOperational = true) {
    super(message);
    this.statusCode = statusCode;
    this.isOperational = isOperational;
    this.name = this.constructor.name;
    Error.captureStackTrace(this, this.constructor);
  }
}

class NotFoundError extends AppError {
  constructor(resource, identifier) {
    super(
      `${resource} with ${identifier ? `ID '${identifier}'` : 'specified criteria'} not found`,
      404
    );
  }
}

class ValidationError extends AppError {
  constructor(message, details = null) {
    super(message, 400);
    this.details = details;
  }
}

class DatabaseError extends AppError {
  constructor(message, originalError = null) {
    super(message, 500);
    this.originalError = originalError;
  }
}

class BadRequestError extends AppError {
  constructor(message) {
    super(message, 400);
  }
}

class ConflictError extends AppError {
  constructor(message) {
    super(message, 409);
  }
}

/**
 * Map Prisma errors to custom errors
 * @param {Error} error - Prisma error
 * @returns {AppError}
 */
function mapPrismaError(error) {
  // P2002: Unique constraint violation
  if (error.code === 'P2002') {
    const fields = error.meta?.target?.join(', ') || 'field';
    return new ConflictError(`A record with this ${fields} already exists`);
  }

  // P2003: Foreign key constraint violation
  if (error.code === 'P2003') {
    const field = error.meta?.field_name || 'reference';
    return new ValidationError(`Invalid reference: ${field} does not exist`);
  }

  // P2025: Record not found
  if (error.code === 'P2025') {
    return new NotFoundError('Record', null);
  }

  // P2014: Relation violation
  if (error.code === 'P2014') {
    return new ValidationError('Cannot perform operation: related records exist');
  }

  // P1001: Can't reach database
  if (error.code === 'P1001') {
    return new DatabaseError('Database server is unreachable', error);
  }

  // P1002: Database timeout
  if (error.code === 'P1002') {
    return new DatabaseError('Database operation timed out', error);
  }

  // Generic database error
  return new DatabaseError('A database error occurred', error);
}

/**
 * Handle repository errors with proper logging and mapping
 * @param {Error} error - Original error
 * @param {Object} logger - Logger instance
 * @param {Object} context - Additional context for logging
 * @throws {AppError}
 */
function handleRepositoryError(error, logger, context = {}) {
  // If already an AppError, just rethrow
  if (error instanceof AppError) {
    logger.error({ error, ...context }, error.message);
    throw error;
  }

  // Map Prisma errors
  if (error.code?.startsWith('P')) {
    const mappedError = mapPrismaError(error);
    logger.error({ error, mappedError, ...context }, mappedError.message);
    throw mappedError;
  }

  // Unknown error - wrap in DatabaseError
  const dbError = new DatabaseError('An unexpected error occurred', error);
  logger.error({ error, ...context }, 'Unexpected database error');
  throw dbError;
}

module.exports = {
  AppError,
  NotFoundError,
  ValidationError,
  BadRequestError,
  DatabaseError,
  ConflictError,
  mapPrismaError,
  handleRepositoryError,
};
