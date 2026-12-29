import { EventEmitter } from 'node:events';
import type { LogEntry, LogLevel } from './types.js';

type LogPersistFn = (entry: Omit<LogEntry, 'id'>) => number;

const REDACT_KEYS = /password|token|secret|authorization|cookie|device_code|session|refresh/i;

function sanitizeMeta(meta: Record<string, unknown> | undefined | null): Record<string, unknown> | null {
  if (!meta) return null;
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(meta)) {
    if (REDACT_KEYS.test(k) && typeof v === 'string' && v.length > 0) {
      out[k] = '[REDACTED]';
    } else if (v && typeof v === 'object' && !Array.isArray(v)) {
      out[k] = sanitizeMeta(v as Record<string, unknown>);
    } else {
      out[k] = v;
    }
  }
  return out;
}

export class StructuredLogger extends EventEmitter {
  private persistFn: LogPersistFn | null = null;
  private memoryBuffer: LogEntry[] = [];
  private nextMemoryId = 1;
  private readonly maxMemory = 500;

  setPersistFn(fn: LogPersistFn): void {
    this.persistFn = fn;
  }

  log(
    level: LogLevel,
    component: string,
    message: string,
    opts?: { accountId?: string | null; jobId?: string | null; meta?: Record<string, unknown> | null }
  ): LogEntry {
    const cleanMeta = sanitizeMeta(opts?.meta ?? null);
    const timestamp = new Date().toISOString();
    const baseEntry: Omit<LogEntry, 'id'> = {
      level,
      component,
      accountId: opts?.accountId ?? null,
      jobId: opts?.jobId ?? null,
      message,
      meta: cleanMeta,
      timestamp,
    };

    let id = this.nextMemoryId++;
    if (this.persistFn) {
      try {
        id = this.persistFn(baseEntry);
      } catch {
        // Never crash application logging if DB write fails during shutdown
      }
    }

    const entry: LogEntry = { id, ...baseEntry };
    this.memoryBuffer.push(entry);
    if (this.memoryBuffer.length > this.maxMemory) {
      this.memoryBuffer.shift();
    }

    const line = JSON.stringify({
      ts: entry.timestamp,
      level: entry.level,
      component: entry.component,
      ...(entry.accountId ? { accountId: entry.accountId } : {}),
      ...(entry.jobId ? { jobId: entry.jobId } : {}),
      msg: entry.message,
      ...(entry.meta ? { meta: entry.meta } : {}),
    });
    if (level === 'error') {
      console.error(line);
    } else if (level === 'warn') {
      console.warn(line);
    } else {
      console.log(line);
    }

    this.emit('entry', entry);
    return entry;
  }

  debug(component: string, message: string, opts?: { accountId?: string | null; jobId?: string | null; meta?: Record<string, unknown> | null }) {
    return this.log('debug', component, message, opts);
  }

  info(component: string, message: string, opts?: { accountId?: string | null; jobId?: string | null; meta?: Record<string, unknown> | null }) {
    return this.log('info', component, message, opts);
  }

  warn(component: string, message: string, opts?: { accountId?: string | null; jobId?: string | null; meta?: Record<string, unknown> | null }) {
    return this.log('warn', component, message, opts);
  }

  error(component: string, message: string, opts?: { accountId?: string | null; jobId?: string | null; meta?: Record<string, unknown> | null }) {
    return this.log('error', component, message, opts);
  }

  recent(limit = 200): LogEntry[] {
    return this.memoryBuffer.slice(-limit).reverse();
  }
}

export const logger = new StructuredLogger();
