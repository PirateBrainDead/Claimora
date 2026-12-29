import { useState, useEffect, useCallback } from 'react';
import { History, Terminal, Search, ChevronDown, ChevronRight, RefreshCw } from 'lucide-react';
import { api } from '../api';
import type { ClaimJobRecord, ClaimResultRecord, LogEntry } from '../types';
import { ContentTypeBadge } from '../components/ui';

export function ActivityPage({ liveLogs }: { liveLogs: LogEntry[] }) {
  const [tab, setTab] = useState<'jobs' | 'logs'>('jobs');
  const [jobs, setJobs] = useState<ClaimJobRecord[]>([]);
  const [expandedJobId, setExpandedJobId] = useState<string | null>(null);
  const [jobResults, setJobResults] = useState<Record<string, ClaimResultRecord[]>>({});

  const [logs, setLogs] = useState<LogEntry[]>([]);
  const [levelFilter, setLevelFilter] = useState('all');
  const [logSearch, setLogSearch] = useState('');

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

  // Merge incoming SSE live logs when viewing logs tab
  const displayedLogs =
    tab === 'logs'
      ? [
          ...liveLogs.filter(
            (l) =>
              (levelFilter === 'all' || l.level === levelFilter) &&
              (!logSearch || l.message.toLowerCase().includes(logSearch.toLowerCase())) &&
              !logs.some((existing) => existing.id === l.id)
          ),
          ...logs,
        ].slice(0, 300)
      : logs;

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
    debug: 'text-slate-500',
    info: 'text-cyan-300',
    warn: 'text-amber-300',
    error: 'text-rose-400',
  };

  const outcomePill: Record<string, string> = {
    claimed: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30',
    already_owned: 'bg-slate-700/60 text-slate-300 border-slate-600/40',
    skipped: 'bg-slate-800 text-slate-400 border-slate-700',
    dry_run: 'bg-amber-500/15 text-amber-300 border-amber-500/30',
    failed: 'bg-rose-500/15 text-rose-300 border-rose-500/30',
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-white">Activity & Structured Logs</h2>
          <p className="text-sm text-slate-400">Inspect per-account claim results, idempotency skips, and live SSE logs.</p>
        </div>
        <div className="flex items-center gap-2">
          <div className="flex rounded-xl border border-slate-700 bg-[#0f1522] p-0.5 text-xs">
            <button
              type="button"
              onClick={() => setTab('jobs')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 font-medium transition ${
                tab === 'jobs' ? 'bg-indigo-500 text-white' : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <History className="h-3.5 w-3.5" /> Job History
            </button>
            <button
              type="button"
              onClick={() => setTab('logs')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 font-medium transition ${
                tab === 'logs' ? 'bg-indigo-500 text-white' : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <Terminal className="h-3.5 w-3.5" /> Live Logs
            </button>
          </div>
          <button
            type="button"
            onClick={() => (tab === 'jobs' ? void loadJobs() : void loadLogs())}
            className="rounded-xl border border-slate-700 bg-[#0f1522] p-2 text-slate-300 hover:border-slate-500"
          >
            <RefreshCw className="h-4 w-4" />
          </button>
        </div>
      </div>

      {tab === 'jobs' ? (
        <div className="space-y-3">
          {jobs.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-700 bg-[#0f1522]/60 py-14 text-center text-sm text-slate-400">
              No claim jobs recorded yet.
            </div>
          ) : (
            jobs.map((job) => {
              const expanded = expandedJobId === job.id;
              const results = jobResults[job.id] ?? [];
              return (
                <div key={job.id} className="overflow-hidden rounded-2xl border border-slate-800/90 bg-[#0f1522]">
                  <button
                    type="button"
                    onClick={() => void toggleJob(job.id)}
                    className="flex w-full flex-wrap items-center justify-between gap-3 px-4 py-3.5 text-left hover:bg-slate-800/30"
                  >
                    <div className="flex items-center gap-2.5">
                      {expanded ? (
                        <ChevronDown className="h-4 w-4 text-slate-400" />
                      ) : (
                        <ChevronRight className="h-4 w-4 text-slate-400" />
                      )}
                      <div>
                        <div className="flex items-center gap-2 text-sm font-semibold text-slate-100">
                          <span className="capitalize">{job.trigger.replace('_', ' ')}</span>
                          {job.scopeProvider && (
                            <span className="rounded bg-slate-800 px-1.5 py-0.5 text-[10px] uppercase text-slate-300">
                              {job.scopeProvider}
                            </span>
                          )}
                          {job.dryRun && (
                            <span className="rounded bg-amber-500/15 px-1.5 py-0.5 text-[10px] text-amber-300">DRY RUN</span>
                          )}
                        </div>
                        <div className="font-mono text-[11px] text-slate-500">
                          {job.id} · {new Date(job.startedAt).toLocaleString()}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-3 text-xs">
                      <span className="font-mono text-slate-300">{job.summary || job.status}</span>
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-[10px] font-semibold uppercase ${
                          job.status === 'completed'
                            ? 'bg-emerald-500/15 text-emerald-300'
                            : job.status === 'completed_with_errors'
                              ? 'bg-amber-500/15 text-amber-300'
                              : job.status === 'failed'
                                ? 'bg-rose-500/15 text-rose-300'
                                : 'bg-cyan-500/15 text-cyan-300 animate-pulse'
                        }`}
                      >
                        {job.status.replace(/_/g, ' ')}
                      </span>
                    </div>
                  </button>

                  {expanded && (
                    <div className="border-t border-slate-800 bg-[#080b12]/70 px-4 py-3">
                      {results.length === 0 ? (
                        <div className="py-3 text-xs text-slate-500">No individual offer claim results for this job.</div>
                      ) : (
                        <div className="overflow-x-auto">
                          <table className="w-full text-left text-xs">
                            <thead className="text-[10px] uppercase tracking-wider text-slate-500">
                              <tr>
                                <th className="py-1.5 pr-3">Account</th>
                                <th className="py-1.5 pr-3">Offer</th>
                                <th className="py-1.5 pr-3">Type</th>
                                <th className="py-1.5 pr-3">Outcome</th>
                                <th className="py-1.5">Detail</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-800/70">
                              {results.map((r) => (
                                <tr key={r.id}>
                                  <td className="py-2 pr-3 font-medium text-slate-200">{r.accountLabel}</td>
                                  <td className="py-2 pr-3 text-slate-100">{r.offerTitle}</td>
                                  <td className="py-2 pr-3"><ContentTypeBadge type={r.contentType} /></td>
                                  <td className="py-2 pr-3">
                                    <span className={`inline-flex rounded-md border px-2 py-0.5 text-[10px] font-medium ${outcomePill[r.status] || ''}`}>
                                      {r.status.replace('_', ' ')}
                                    </span>
                                  </td>
                                  <td className="py-2 text-slate-400">
                                    {r.errorCode && <span className="mr-1.5 font-mono text-[10px] text-amber-300">[{r.errorCode}]</span>}
                                    {r.reason || '—'}
                                  </td>
                                </tr>
                              ))}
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
          <div className="flex flex-wrap items-center gap-3">
            <div className="relative min-w-[200px] flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
              <input
                value={logSearch}
                onChange={(e) => setLogSearch(e.target.value)}
                placeholder="Filter logs..."
                className="w-full rounded-xl border border-slate-700 bg-[#0f1522] py-2 pl-9 pr-3 text-xs text-slate-100 outline-none focus:border-indigo-500"
              />
            </div>
            <select
              value={levelFilter}
              onChange={(e) => setLevelFilter(e.target.value)}
              className="rounded-xl border border-slate-700 bg-[#0f1522] px-3 py-2 text-xs text-slate-200"
            >
              <option value="all">All Levels</option>
              <option value="info">Info</option>
              <option value="warn">Warn</option>
              <option value="error">Error</option>
              <option value="debug">Debug</option>
            </select>
          </div>

          <div className="max-h-[65vh] overflow-y-auto rounded-2xl border border-slate-800 bg-[#05080f] p-3 font-mono text-[11px] leading-relaxed">
            {displayedLogs.length === 0 ? (
              <div className="py-10 text-center text-slate-500">No log entries matching filter.</div>
            ) : (
              displayedLogs.map((l) => (
                <div key={`${l.id}-${l.timestamp}`} className="flex gap-2.5 border-b border-slate-900/80 py-1 hover:bg-slate-900/40">
                  <span className="shrink-0 text-slate-600">{new Date(l.timestamp).toLocaleTimeString()}</span>
                  <span className={`w-11 shrink-0 font-semibold uppercase ${levelColor[l.level]}`}>{l.level}</span>
                  <span className="w-24 shrink-0 truncate text-indigo-300">[{l.component}]</span>
                  <span className="min-w-0 flex-1 break-words text-slate-200">{l.message}</span>
                </div>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
}
