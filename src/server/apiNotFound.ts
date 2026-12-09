/**
 * apiNotFound.ts — Terminal 404 for unknown /api/* paths
 *
 * Mounted after the real API routes so an unknown API URL never falls
 * through to the SPA shell (which would answer 200 with index.html).
 */

import type { Request, Response } from 'express';

export function apiNotFoundHandler(_req: Request, res: Response): void {
  res.status(404).json({ error: 'Not found' });
}
