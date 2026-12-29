import type { Request, Response } from 'express';
import { logger } from '../logger.js';
import type { LogEntry } from '../types.js';

export function attachSseStream(req: Request, res: Response): void {
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders?.();

  res.write(`event: connected\ndata: ${JSON.stringify({ ok: true, ts: new Date().toISOString() })}\n\n`);

  const onEntry = (entry: LogEntry) => {
    try {
      res.write(`event: log\ndata: ${JSON.stringify(entry)}\n\n`);
    } catch {
      cleanup();
    }
  };

  const keepAlive = setInterval(() => {
    try {
      res.write(`: ping\n\n`);
    } catch {
      cleanup();
    }
  }, 20_000);

  const cleanup = () => {
    clearInterval(keepAlive);
    logger.off('entry', onEntry);
  };

  logger.on('entry', onEntry);
  req.on('close', cleanup);
}
