import React, { useMemo, useState } from 'react';
import { ChevronDown, ChevronRight, Search } from 'lucide-react';
import type { AdminAuditLogRecord } from '../../types/admin.ts';
import type { LanguageCode } from '../../utils/marketplace.ts';
import { adminText } from '../../i18n/adminCopy.ts';
import { interpolateCopy } from '../../i18n/uiCopy.ts';

interface AuditLogsModuleProps {
  lang: LanguageCode;
  logs: AdminAuditLogRecord[];
}

export const AuditLogsModule: React.FC<AuditLogsModuleProps> = ({ lang, logs }) => {
  const copy = adminText(lang).audit;
  const [adminFilter, setAdminFilter] = useState<string>('');
  const [actionFilter, setActionFilter] = useState<string>('all');
  const [dateFrom, setDateFrom] = useState<string>('');
  const [dateTo, setDateTo] = useState<string>('');
  const [expandedId, setExpandedId] = useState<string | null>(null);

  const actionTypes = useMemo(() => {
    const set = new Set<string>();
    for (const l of logs) if (l.actionType) set.add(l.actionType);
    return Array.from(set).sort();
  }, [logs]);

  const filtered = useMemo(() => {
    const q = adminFilter.trim().toLowerCase();
    return logs.filter((log) => {
      if (actionFilter !== 'all' && log.actionType !== actionFilter) return false;
      if (q) {
        const hit =
          log.adminEmail.toLowerCase().includes(q) ||
          log.targetId.toLowerCase().includes(q) ||
          log.reason.toLowerCase().includes(q);
        if (!hit) return false;
      }
      const day = log.createdAtIso.slice(0, 10);
      if (dateFrom && day && day < dateFrom) return false;
      if (dateTo && day && day > dateTo) return false;
      return true;
    });
  }, [logs, adminFilter, actionFilter, dateFrom, dateTo]);

  return (
    <div className="space-y-5" data-testid="admin-audit-module">
      <div>
        <h1 className="text-2xl font-bold text-slate-900 tracking-tight">{copy.title}</h1>
        <p className="text-xs text-slate-500 mt-0.5">{copy.subtitle}</p>
      </div>

      {/* Filters */}
      <div className="bg-white border border-slate-200 rounded-xl p-3 flex flex-wrap items-center gap-2.5">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute start-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={adminFilter}
            onChange={(e) => setAdminFilter(e.target.value)}
            placeholder={copy.searchPlaceholder}
            className="w-full ps-8 pe-3 py-1.5 text-xs border border-slate-200 rounded-lg focus:outline-none focus:border-emerald-500"
          />
        </div>

        <select
          value={actionFilter}
          onChange={(e) => setActionFilter(e.target.value)}
          className="px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg bg-white text-slate-700"
        >
          <option value="all">{copy.allActions}</option>
          {actionTypes.map((a) => (
            <option key={a} value={a}>
              {a}
            </option>
          ))}
        </select>

        <input
          type="date"
          value={dateFrom}
          onChange={(e) => setDateFrom(e.target.value)}
          aria-label={copy.dateFromAria}
          className="px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg text-slate-700"
        />
        <input
          type="date"
          value={dateTo}
          onChange={(e) => setDateTo(e.target.value)}
          aria-label={copy.dateToAria}
          className="px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg text-slate-700"
        />
      </div>

      {/* Audit Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-slate-500">
                <th className="px-4 py-3 text-start font-semibold w-8" />
                <th className="px-4 py-3 text-start font-semibold">{copy.colDate}</th>
                <th className="px-4 py-3 text-start font-semibold">{copy.colAdmin}</th>
                <th className="px-4 py-3 text-start font-semibold">{copy.colAction}</th>
                <th className="px-4 py-3 text-start font-semibold">{copy.colTarget}</th>
                <th className="px-4 py-3 text-start font-semibold">{copy.colReason}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-10 text-center text-slate-500">
                    {copy.emptyLogs}
                  </td>
                </tr>
              ) : (
                filtered.map((log) => {
                  const isOpen = expandedId === log.id;
                  return (
                    <React.Fragment key={log.id}>
                      <tr
                        onClick={() => setExpandedId(isOpen ? null : log.id)}
                        className="hover:bg-slate-50/80 cursor-pointer"
                        data-testid={`audit-row-${log.id}`}
                      >
                        <td className="px-4 py-2.5 text-slate-400">
                          <button
                            type="button"
                            aria-expanded={isOpen}
                            aria-label={interpolateCopy(copy.expandDiffAria, { v0: log.actionType })}
                            onClick={(e) => {
                              e.stopPropagation();
                              setExpandedId(isOpen ? null : log.id);
                            }}
                            className="p-0.5 rounded hover:bg-slate-200/70 text-slate-500 cursor-pointer"
                          >
                            {isOpen ? (
                              <ChevronDown className="w-3.5 h-3.5" />
                            ) : (
                              <ChevronRight className="w-3.5 h-3.5 rtl:-scale-x-100" />
                            )}
                          </button>
                        </td>
                        <td className="px-4 py-2.5 text-slate-600 tabular-nums whitespace-nowrap">
                          {log.createdAtIso ? log.createdAtIso.slice(0, 19).replace('T', ' ') : '—'}
                        </td>
                        <td className="px-4 py-2.5">
                          <div className="font-medium text-slate-900">{log.adminEmail}</div>
                          {log.adminRole && (
                            <div className="text-xs font-mono text-slate-500">{log.adminRole}</div>
                          )}
                        </td>
                        <td className="px-4 py-2.5 font-mono text-xs text-emerald-700 font-semibold">
                          {log.actionType}
                        </td>
                        <td className="px-4 py-2.5 font-mono text-xs text-slate-600">
                          {log.targetCollection}/{log.targetId}
                        </td>
                        <td className="px-4 py-2.5 text-slate-700 max-w-sm truncate" title={log.reason}>
                          {log.reason}
                        </td>
                      </tr>
                      {isOpen && (
                        <tr className="bg-slate-50/70">
                          <td colSpan={6} className="px-6 py-4">
                            <div
                              className="grid grid-cols-1 md:grid-cols-2 gap-4"
                              data-testid={`audit-diff-${log.id}`}
                            >
                              <div>
                                <div className="text-xs font-semibold uppercase tracking-wider text-slate-500 mb-1.5">
                                  {copy.beforeStateLabel}
                                </div>
                                <pre
                                  dir="ltr"
                                  className="p-3 rounded-lg bg-white border border-slate-200 text-xs font-mono text-slate-700 overflow-x-auto"
                                >
                                  {JSON.stringify(log.beforeState ?? null, null, 2)}
                                </pre>
                              </div>
                              <div>
                                <div className="text-xs font-semibold uppercase tracking-wider text-emerald-700 mb-1.5">
                                  {copy.afterStateLabel}
                                </div>
                                <pre
                                  dir="ltr"
                                  className="p-3 rounded-lg bg-white border border-emerald-200 text-xs font-mono text-slate-800 overflow-x-auto"
                                >
                                  {JSON.stringify(log.afterState ?? null, null, 2)}
                                </pre>
                              </div>
                            </div>
                          </td>
                        </tr>
                      )}
                    </React.Fragment>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
