/**
 * run.ts — process entry point for the Transcribe server
 *
 * Loads .env, starts the HTTP server on PORT, and logs the startup line.
 * Docker and package scripts execute the compiled output of this file.
 */

import { startServer } from './index.js';

// Load .env if present. Unlike dotenv/config, loadEnvFile throws when the
// file doesn't exist — that's fine in environments where env vars are
// injected directly by the container/host instead of a .env file.
try {
  process.loadEnvFile();
} catch {
  // No .env file — assume env vars are already set in the environment.
}

const server = await startServer();

console.log(
  `[Server] Transcribe for Amruta.org running on port ${server.port}`,
);

async function shutdown(): Promise<void> {
  await server.close();
}

process.on('SIGTERM', () => void shutdown());
process.on('SIGINT', () => void shutdown());
