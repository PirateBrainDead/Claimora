import { useState, useEffect, useCallback, useRef, useMemo } from 'react';
import { History, Terminal, Search, ChevronDown, ChevronRight, RefreshCw } from 'lucide-react';
import { api } from '../api';
import type { ClaimJobRecord, ClaimResultRecord, LogEntry } from '../types';
import { ContentTypeBadge, Toggle } from '../components/ui';

export function ActivityPage({ liveLogs }: { liveLogs: LogEntry[] }) {
  const [tab, setTab] = useState<'jobs' | 'logs'>('jobs');
  const [jobs, setJobs] = useState<ClaimJobRecord[]>([]);
  const [expandedJobId, setExpandedJobId] = useState<string | null>(null);
  const [jobResults, setJobResults] = useState<Record<string, ClaimResultRecord[]>>({});

  const [logs, setLogs] = useState<LogEntry[]>([]);
  const [levelFilter, setLevelFilter] = useState('all');
  const [logSearch, setLogSearch] = useState('');
  const [autoScroll, setAutoScroll] = useState(true);
  const logEndRef = useRef<HTMLDivElement>(null);

  const loadJobs = useCallback(async () => {
    const res = await api.getJobs(40);
    setJobs(res.jobs);
  }, []);

  const loadLogs = useCallback(async () => {
    const res = await api.getLogs({ level: levelFilter, search: logSearch, limit: 250 });
    setLogs(res.logs);
  }, [levelFilter, logSearch]);

  useEffect(() => {
    void loadJobs();
  }, [loadJobs]);

  useEffect(() => {
    if (tab === 'logs') void loadLogs();
  }, [tab, loadLogs]);

  const displayedLogs = useMemo(() => {
    if (tab !== 'logs') return logs;
    const lowerSearch = logSearch.toLowerCase();
    const existingIds = new Set(logs.map((e) => e.id));
    return [
      ...liveLogs.filter(
        (l) =>
          (levelFilter === 'all' || l.level === levelFilter) &&
          (!lowerSearch || l.message.toLowerCase().includes(lowerSearch)) &&
          !existingIds.has(l.id)
      ),
      ...logs,
    ].slice(0, 300);
  }, [tab, liveLogs, logs, levelFilter, logSearch]);

  useEffect(() => {
    if (autoScroll && tab === 'logs') {
      logEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
  }, [displayedLogs.length, autoScroll, tab]);

  const toggleJob = async (jobId: string) => {
    if (expandedJobId === jobId) {
      setExpandedJobId(null);
      return;
    }
    setExpandedJobId(jobId);
    if (!jobResults[jobId]) {
      const detail = await api.getJobDetail(jobId);
      setJobResults((prev) => ({ ...prev, [jobId]: detail.results }));
    }
  };

  const levelColor: Record<string, string> = {
    debug: '#71717a',
    info: '#38bdf8',
    warn: '#f59e0b',
    error: '#fb7185',
  };

  const outcomeStyle: Record<string, { bg: string; fg: string }> = {
    claimed: { bg: 'rgba(16,185,129,0.14)', fg: '#34d399' },
    already_owned: { bg: 'rgba(161,161,170,0.14)', fg: 'var(--text-secondary)' },
    skipped: { bg: 'rgba(113,113,122,0.12)', fg: 'var(--text-muted)' },
    dry_run: { bg: 'var(--accent-soft)', fg: 'var(--accent)' },
    failed: { bg: 'rgba(244,63,94,0.14)', fg: '#fb7185' },
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2 className="font-display text-3xl font-bold tracking-tight" style={{ color: 'var(--text-primary)' }}>
            Activity
          </h2>
          <p className="mt-1 text-sm" style={{ color: 'var(--text-secondary)' }}>
            Expandable job runs and live structured SSE logs.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <div className="flex rounded-full p-1" style={{ background: 'var(--bg-surface)', border: '1px solid var(--border-hairline)' }}>
            <button
              type="button"
              onClick={() => setTab('jobs')}
              className="inline-flex items-center gap-1.5 rounded-full px-4 py-1.5 text-xs font-medium transition"
              style={tab === 'jobs' ? { background: 'var(--btn-primary-bg)', color: 'var(--btn-primary-fg)' } : { color: 'var(--text-secondary)' }}
            >
              <History className="h-3.5 w-3.5" /> Job History
            </button>
            <button
              type="button"
              onClick={() => setTab('logs')}
              className="inline-flex items-center gap-1.5 rounded-full px-4 py-1.5 text-xs font-medium transition"
              style={tab === 'logs' ? { background: 'var(--btn-primary-bg)', color: 'var(--btn-primary-fg)' } : { color: 'var(--text-secondary)' }}
            >
              <Terminal className="h-3.5 w-3.5" /> Live Logs
            </button>
          </div>
          <button
            type="button"
            onClick={() => (tab === 'jobs' ? void loadJobs() : void loadLogs())}
            className="vault-btn-ghost flex h-9 w-9 items-center justify-center rounded-full"
          >
            <RefreshCw className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {tab === 'jobs' ? (
        <div className="space-y-3">
          {jobs.length === 0 ? (
            <div className="vault-glass rounded-3xl py-14 text-center text-sm" style={{ color: 'var(--text-muted)' }}>
              No claim jobs recorded yet.
            </div>
          ) : (
            jobs.map((job) => {
              const expanded = expandedJobId === job.id;
              const results = jobResults[job.id] ?? [];
              return (
                <div key={job.id} className="vault-glass overflow-hidden rounded-2xl">
                  <button
                    type="button"
                    onClick={() => void toggleJob(job.id)}
                    className="flex w-full flex-wrap items-center justify-between gap-3 px-5 py-4 text-left transition hover:bg-white/[0.02]"
                  >
                    <div className="flex items-center gap-3">
                      {expanded ? (
                        <ChevronDown className="h-4 w-4" style={{ color: 'var(--accent)' }} />
                      ) : (
                        <ChevronRight className="h-4 w-4" style={{ color: 'var(--text-muted)' }} />
                      )}
                      <div>
                        <div className="flex items-center gap-2 font-display text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>
                          <span className="capitalize">{job.trigger.replace(/_/g, ' ')}</span>
                          {job.scopeProvider && (
                            <span className="rounded-full px-2 py-0.5 font-mono text-[10px] uppercase" style={{ background: 'var(--bg-input)', color: 'var(--text-secondary)' }}>
                              {job.scopeProvider}
                            </span>
                          )}
                          {job.dryRun && (
                            <span className="rounded-full px-2 py-0.5 font-mono text-[10px]" style={{ background: 'var(--accent-soft)', color: 'var(--accent)' }}>
                              DRY RUN
                            </span>
                          )}
                        </div>
                        <div className="mt-0.5 font-mono text-[11px] tabular-nums" style={{ color: 'var(--text-muted)' }}>
                          {job.id} · {new Date(job.startedAt).toLocaleString()}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-3 text-xs">
                      <span className="font-mono tabular-nums" style={{ color: 'var(--text-secondary)' }}>{job.summary || job.status}</span>
                      <span
                        className="rounded-full px-2.5 py-0.5 font-mono text-[10px] font-semibold uppercase"
                        style={{
                          background: job.status === 'failed' ? 'rgba(244,63,94,0.15)' : job.status === 'completed_with_errors' ? 'var(--accent-soft)' : 'rgba(16,185,129,0.14)',
                          color: job.status === 'failed' ? '#fb7185' : job.status === 'completed_with_errors' ? 'var(--accent)' : '#34d399',
                        }}
                      >
                        {job.status.replace(/_/g, ' ')}
                      </span>
                    </div>
                  </button>

                  {expanded && (
                    <div className="px-5 py-4" style={{ borderTop: '1px solid var(--border-hairline)', background: 'var(--bg-input)' }}>
                      {results.length === 0 ? (
                        <div className="py-2 text-xs" style={{ color: 'var(--text-muted)' }}>No offer results recorded for this run.</div>
                      ) : (
                        <div className="overflow-x-auto">
                          <table className="w-full text-left text-xs">
                            <thead className="font-mono text-[10px] uppercase tracking-widest" style={{ color: 'var(--text-muted)' }}>
                              <tr>
                                <th className="py-2 pr-3">Account</th>
                                <th className="py-2 pr-3">Offer</th>
                                <th className="py-2 pr-3">Type</th>
                                <th className="py-2 pr-3">Outcome</th>
                                <th className="py-2">Detail</th>
                              </tr>
                            </thead>
                            <tbody>
                              {results.map((r) => {
                                const os = outcomeStyle[r.status] || { bg: 'transparent', fg: 'var(--text-secondary)' };
                                return (
                                  <tr key={r.id} style={{ borderTop: '1px solid var(--border-hairline)' }}>
                                    <td className="py-2.5 pr-3 font-medium" style={{ color: 'var(--text-primary)' }}>{r.accountLabel}</td>
                                    <td className="py-2.5 pr-3" style={{ color: 'var(--text-primary)' }}>{r.offerTitle}</td>
                                    <td className="py-2.5 pr-3"><ContentTypeBadge type={r.contentType} /></td>
                                    <td className="py-2.5 pr-3">
                                      <span className="inline-flex rounded-full px-2.5 py-0.5 font-mono text-[10px] font-medium" style={{ background: os.bg, color: os.fg }}>
                                        {r.status.replace(/_/g, ' ')}
                                      </span>
                                    </td>
                                    <td className="py-2.5" style={{ color: 'var(--text-secondary)' }}>
                                      {r.errorCode && <span className="mr-1.5 font-mono text-[10px]" style={{ color: 'var(--accent)' }}>[{r.errorCode}]</span>}
                                      {r.reason || '—'}
                                    </td>
                                  </tr>
                                );
                              })}
                            </tbody>
                          </table>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      ) : (
        <div className="space-y-3">
          <div className="vault-glass flex flex-wrap items-center gap-3 rounded-2xl p-3">
            <div className="relative min-w-[200px] flex-1">
              <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2" style={{ color: 'var(--text-muted)' }} />
              <input
                value={logSearch}
                onChange={(e) => setLogSearch(e.target.value)}
                placeholder="Filter live logs..."
                className="vault-input w-full rounded-full py-2 pl-10 pr-4 font-mono text-xs"
              />
            </div>
            <select value={levelFilter} onChange={(e) => setLevelFilter(e.target.value)} className="vault-input rounded-full px-3.5 py-2 text-xs">
              <option value="all">All Levels</option>
              <option value="info">Info</option>
              <option value="warn">Warn</option>
              <option value="error">Error</option>
              <option value="debug">Debug</option>
            </select>
            <div className="flex items-center gap-2 pr-2">
              <span className="text-xs" style={{ color: 'var(--text-muted)' }}>Auto-scroll</span>
              <Toggle checked={autoScroll} onChange={setAutoScroll} />
            </div>
          </div>

          <div
            className="max-h-[65vh] overflow-y-auto rounded-2xl p-4 font-mono text-[11px] leading-relaxed"
            style={{ background: '#060608', border: '1px solid var(--border-hairline)' }}
          >
            {displayedLogs.length === 0 ? (
              <div className="py-10 text-center text-zinc-500">No log entries matching filter.</div>
            ) : (
              displayedLogs.map((l) => (
                <div key={`${l.id}-${l.timestamp}`} className="flex gap-3 border-b border-white/[0.04] py-1.5 hover:bg-white/[0.02]">
                  <span className="shrink-0 tabular-nums text-zinc-600">{new Date(l.timestamp).toLocaleTimeString()}</span>
                  <span className="w-11 shrink-0 font-semibold uppercase" style={{ color: levelColor[l.level] }}>{l.level}</span>
                  <span className="w-24 shrink-0 truncate text-zinc-400">[{l.component}]</span>
                  <span className="min-w-0 flex-1 break-words text-zinc-200">{l.message}</span>
                </div>
              ))
            )}
            <div ref={logEndRef} />
          </div>
        </div>
      )}
    </div>
  );
}
