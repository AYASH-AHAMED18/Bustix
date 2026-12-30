'use client';

import { useEffect, useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Activity, Search, XCircle } from 'lucide-react';
import type { AuditLogDto } from '@bustix/shared-types';
import { apiErrorMessage, apiPage } from '@/lib/api';
import { formatDateTime } from '@/lib/utils';
import { AdminPageHeader, FilterBar, PaginationBar, TableScroll, TableShell, TableSkeleton } from '@/components/admin/admin-ui';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/feedback';
import { Input, Select } from '@/components/ui/input';

const ENTITIES = ['Booking', 'Payment', 'Bus', 'Route', 'Schedule', 'User', 'Role', 'PromoCode', 'Fare', 'Ticket', 'Settings', 'Auth'];

export default function AdminAuditLogsPage() {
  const [page, setPage] = useState(1);
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [entity, setEntity] = useState('');

  useEffect(() => {
    const t = setTimeout(() => {
      setSearch(searchInput.trim());
      setPage(1);
    }, 350);
    return () => clearTimeout(t);
  }, [searchInput]);

  const params = useMemo(() => {
    const p = new URLSearchParams({ page: String(page), pageSize: '20' });
    if (search) p.set('search', search);
    if (entity) p.set('entity', entity);
    return p.toString();
  }, [page, search, entity]);

  const query = useQuery({
    queryKey: ['admin-audit-logs', params],
    queryFn: () => apiPage<AuditLogDto>(`/admin/audit-logs?${params}`),
  });

  const items = query.data?.items ?? [];
  const meta = query.data?.meta;

  return (
    <div>
      <AdminPageHeader
        eyebrow="Administration"
        title="Audit logs"
        description="Immutable trail of every sensitive action — who did what, when and from which IP address."
      />

      <FilterBar>
        <div className="relative min-w-[200px] flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink/35" />
          <Input value={searchInput} onChange={(e) => setSearchInput(e.target.value)} placeholder="Action, entity ID, user email…" className="pl-9" aria-label="Search audit logs" />
        </div>
        <Select value={entity} onChange={(e) => { setEntity(e.target.value); setPage(1); }} className="sm:w-44" aria-label="Entity">
          <option value="">All entities</option>
          {ENTITIES.map((e) => <option key={e} value={e}>{e}</option>)}
        </Select>
        {search || entity ? (
          <Button variant="ghost" size="sm" onClick={() => { setSearchInput(''); setSearch(''); setEntity(''); setPage(1); }}>Clear</Button>
        ) : null}
      </FilterBar>

      {query.isLoading ? (
        <TableShell><TableSkeleton rows={7} /></TableShell>
      ) : query.isError ? (
        <EmptyState icon={<XCircle />} title="Could not load audit logs" description={apiErrorMessage(query.error)} action={<Button onClick={() => void query.refetch()}>Retry</Button>} />
      ) : items.length === 0 ? (
        <EmptyState icon={<Activity />} title="No audit entries" description={search || entity ? 'No activity matches these filters.' : 'Admin actions will be recorded here as they happen.'} />
      ) : (
        <>
          <TableShell>
            <TableScroll>
              <table className="w-full min-w-[900px] text-left text-sm">
                <thead className="bg-espresso-50/50 text-[10px] font-bold uppercase tracking-[0.12em] text-ink/40">
                  <tr>
                    <th className="px-5 py-3">When</th>
                    <th className="px-4 py-3">Actor</th>
                    <th className="px-4 py-3">Action</th>
                    <th className="px-4 py-3">Entity</th>
                    <th className="px-4 py-3">Metadata</th>
                    <th className="px-5 py-3">IP</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-espresso-900/[0.06]">
                  {items.map((log) => (
                    <tr key={log.id} className="align-top transition hover:bg-royal-50/40">
                      <td className="whitespace-nowrap px-5 py-3.5 text-xs text-ink/55">{formatDateTime(log.createdAt)}</td>
                      <td className="px-4 py-3.5">
                        {log.userEmail ? (
                          <p className="max-w-[180px] truncate text-xs font-bold text-ink">{log.userEmail}</p>
                        ) : (
                          <span className="text-[11px] text-ink/35">system</span>
                        )}
                        {log.userId ? <p className="max-w-[140px] truncate font-mono text-[10px] text-ink/35">{log.userId}</p> : null}
                      </td>
                      <td className="px-4 py-3.5">
                        <Badge tone="royal" className="font-mono normal-case tracking-normal">{log.action}</Badge>
                      </td>
                      <td className="px-4 py-3.5">
                        <p className="text-xs font-bold text-ink">{log.entity}</p>
                        {log.entityId ? <p className="max-w-[140px] truncate font-mono text-[10px] text-ink/40">{log.entityId}</p> : null}
                      </td>
                      <td className="max-w-[260px] px-4 py-3.5">
                        {log.metadata ? (
                          <p className="line-clamp-2 break-all font-mono text-[10px] leading-relaxed text-ink/45" title={JSON.stringify(log.metadata, null, 2)}>
                            {JSON.stringify(log.metadata)}
                          </p>
                        ) : (
                          <span className="text-[11px] text-ink/25">—</span>
                        )}
                      </td>
                      <td className="whitespace-nowrap px-5 py-3.5 font-mono text-[11px] text-ink/45">{log.ip ?? '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </TableScroll>
          </TableShell>
          {meta ? <PaginationBar page={meta.page} totalPages={meta.totalPages} total={meta.total} onChange={setPage} /> : null}
        </>
      )}
    </div>
  );
}
