import { describe, it, expect } from 'vitest';
import {
  AppError,
  createValidationError,
  createNotFoundError,
  createConflictError,
  createUnauthenticatedError,
  createForbiddenError,
} from '../../src/utils/AppError.js';

describe('AppError', () => {
  describe('constructor', () => {
    it('sets status, code, message, and name', () => {
      const err = new AppError(400, 'VALIDATION_ERROR', 'Bad input');

      expect(err.status).toBe(400);
      expect(err.code).toBe('VALIDATION_ERROR');
      expect(err.message).toBe('Bad input');
      expect(err.name).toBe('AppError');
    });

    it('sets details when provided', () => {
      const details = [{ field: 'body.email', message: 'Invalid email' }];
      const err = new AppError(400, 'VALIDATION_ERROR', 'Bad input', details);

      expect(err.details).toEqual(details);
    });

    it('defaults details to null when not provided', () => {
      const err = new AppError(400, 'VALIDATION_ERROR', 'Bad input');

      expect(err.details).toBeNull();
    });

    it('is an instance of Error', () => {
      const err = new AppError(500, 'INTERNAL_ERROR', 'Something broke');

      expect(err).toBeInstanceOf(Error);
    });

    it('is an instance of AppError', () => {
      const err = new AppError(500, 'INTERNAL_ERROR', 'Something broke');

      expect(err).toBeInstanceOf(AppError);
    });

    it('has a stack trace', () => {
      const err = new AppError(500, 'INTERNAL_ERROR', 'Something broke');

      expect(err.stack).toBeDefined();
    });
  });

  describe('createValidationError', () => {
    it('creates a 400 error with VALIDATION_ERROR code', () => {
      const details = [{ field: 'body.name', message: 'Required' }];
      const err = createValidationError('Validation failed', details);

      expect(err).toBeInstanceOf(AppError);
      expect(err.status).toBe(400);
      expect(err.code).toBe('VALIDATION_ERROR');
      expect(err.message).toBe('Validation failed');
      expect(err.details).toEqual(details);
    });
  });

  describe('createNotFoundError', () => {
    it('creates a 404 error with NOT_FOUND code', () => {
      const err = createNotFoundError();

      expect(err).toBeInstanceOf(AppError);
      expect(err.status).toBe(404);
      expect(err.code).toBe('NOT_FOUND');
    });

    it('uses default message when none provided', () => {
      const err = createNotFoundError();

      expect(err.message).toBe('The requested resource was not found');
    });

    it('uses provided message', () => {
      const err = createNotFoundError('Employee not found');

      expect(err.message).toBe('Employee not found');
    });
  });

  describe('createConflictError', () => {
    it('creates a 409 error with CONFLICT code', () => {
      const err = createConflictError('Email already in use');

      expect(err).toBeInstanceOf(AppError);
      expect(err.status).toBe(409);
      expect(err.code).toBe('CONFLICT');
      expect(err.message).toBe('Email already in use');
    });
  });

  describe('createUnauthenticatedError', () => {
    it('creates a 401 error with UNAUTHENTICATED code', () => {
      const err = createUnauthenticatedError();

      expect(err).toBeInstanceOf(AppError);
      expect(err.status).toBe(401);
      expect(err.code).toBe('UNAUTHENTICATED');
    });

    it('uses default message when none provided', () => {
      const err = createUnauthenticatedError();

      expect(err.message).toBe('Authentication required');
    });

    it('uses provided message', () => {
      const err = createUnauthenticatedError('Token expired');

      expect(err.message).toBe('Token expired');
    });
  });

  describe('createForbiddenError', () => {
    it('creates a 403 error with FORBIDDEN code', () => {
      const err = createForbiddenError();

      expect(err).toBeInstanceOf(AppError);
      expect(err.status).toBe(403);
      expect(err.code).toBe('FORBIDDEN');
    });

    it('uses default message when none provided', () => {
      const err = createForbiddenError();

      expect(err.message).toBe('Access denied');
    });

    it('uses provided message', () => {
      const err = createForbiddenError('Insufficient permissions');

      expect(err.message).toBe('Insufficient permissions');
    });
  });
});
