/**
 * apiNotFound.test.ts — Unit tests for the unknown-/api/* guard
 */

import { describe, it, expect, vi } from 'vitest';
import { apiNotFoundHandler } from '../apiNotFound';
import type { Request, Response } from 'express';

function mockRes(): Response {
  return {
    status: vi.fn().mockReturnThis(),
    json: vi.fn().mockReturnThis(),
  } as unknown as Response;
}

describe('apiNotFoundHandler', () => {
  it('answers 404 JSON instead of the app shell', () => {
    const req = { path: '/api/vimeo/download' } as unknown as Request;
    const res = mockRes();

    apiNotFoundHandler(req, res);

    expect(res.status).toHaveBeenCalledWith(404);
    expect(res.json).toHaveBeenCalledWith({ error: 'Not found' });
  });
});
