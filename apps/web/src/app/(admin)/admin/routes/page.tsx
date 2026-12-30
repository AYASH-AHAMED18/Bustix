'use client';

import { useEffect, useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Archive, Map, Pencil, Plus, Power, Search, X, XCircle } from 'lucide-react';
import { toast } from 'sonner';
import type { RouteDto } from '@bustix/shared-types';
import { api, apiErrorMessage, apiPage } from '@/lib/api';
import { formatDuration } from '@/lib/utils';
import { isManagementRole } from '@/lib/user-utils';
import { useSession } from '@/hooks/use-session';
import { AdminPageHeader, ConfirmDialog, FilterBar, PaginationBar, TableScroll, TableShell, TableSkeleton } from '@/components/admin/admin-ui';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Alert, EmptyState } from '@/components/ui/feedback';
import { Field, Input, Select, Textarea } from '@/components/ui/input';

interface RouteForm {
  name: string;
  origin: string;
  destination: string;
  distanceKm: string;
  estimatedMinutes: string;
  description: string;
  stops: string[];
  status: 'ACTIVE' | 'INACTIVE';
}

const emptyForm: RouteForm = {
  name: '',
  origin: '',
  destination: '',
  distanceKm: '',
  estimatedMinutes: '180',
  description: '',
  stops: [],
  status: 'ACTIVE',
};

export default function AdminRoutesPage() {
  const queryClient = useQueryClient();
  const { user } = useSession();
  const canManage = isManagementRole(user?.role);

  const [page, setPage] = useState(1);
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('');

  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<RouteDto | null>(null);
  const [form, setForm] = useState<RouteForm>(emptyForm);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const [statusTarget, setStatusTarget] = useState<{ route: RouteDto; next: 'ACTIVE' | 'INACTIVE' | 'ARCHIVED' } | null>(null);
  const [cancelUpcoming, setCancelUpcoming] = useState(false);
  const [statusSaving, setStatusSaving] = useState(false);

  useEffect(() => {
    const t = setTimeout(() => {
      setSearch(searchInput.trim());
      setPage(1);
    }, 350);
    return () => clearTimeout(t);
  }, [searchInput]);

  const params = useMemo(() => {
    const p = new URLSearchParams({ page: String(page), pageSize: '10' });
    if (search) p.set('search', search);
    if (status) p.set('status', status);
    return p.toString();
  }, [page, search, status]);

  const query = useQuery({
    queryKey: ['admin-routes', params],
    queryFn: () => apiPage<RouteDto>(`/admin/routes?${params}`),
  });

  const items = query.data?.items ?? [];
  const meta = query.data?.meta;

  const openCreate = () => {
    setEditing(null);
    setForm(emptyForm);
    setFormError(null);
    setFormOpen(true);
  };

  const openEdit = (r: RouteDto) => {
    setEditing(r);
    setForm({
      name: r.name,
      origin: r.origin,
      destination: r.destination,
      distanceKm: r.distanceKm !== null && r.distanceKm !== undefined ? String(r.distanceKm) : '',
      estimatedMinutes: String(r.estimatedMinutes),
      description: r.description ?? '',
      stops: r.stops.slice().sort((a, b) => a.sequence - b.sequence).map((s) => s.name),
      status: r.status === 'ARCHIVED' ? 'INACTIVE' : r.status,
    });
    setFormError(null);
    setFormOpen(true);
  };

  const setStop = (idx: number, value: string) => {
    setForm((f) => ({ ...f, stops: f.stops.map((s, i) => (i === idx ? value : s)) }));
  };

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    const minutes = Number(form.estimatedMinutes);
    if (!Number.isInteger(minutes) || minutes < 15) {
      setFormError('Estimated duration must be at least 15 minutes.');
      return;
    }
    if (form.origin.trim().toLowerCase() === form.destination.trim().toLowerCase()) {
      setFormError('Origin and destination must be different.');
      return;
    }
    setSaving(true);
    try {
      const payload = {
        name: form.name.trim(),
        origin: form.origin.trim(),
        destination: form.destination.trim(),
        distanceKm: form.distanceKm ? Number(form.distanceKm) : undefined,
        estimatedMinutes: minutes,
        description: form.description.trim(),
        stops: form.stops.map((s) => s.trim()).filter(Boolean).map((s) => ({ name: s })),
        status: form.status,
      };
      if (editing) {
        await api(`/admin/routes/${editing.id}`, { method: 'PATCH', body: payload });
        toast.success('Route updated');
      } else {
        await api('/admin/routes', { method: 'POST', body: payload });
        toast.success('Route created');
      }
      setFormOpen(false);
      await queryClient.invalidateQueries({ queryKey: ['admin-routes'] });
      await queryClient.invalidateQueries({ queryKey: ['admin-dashboard'] });
    } catch (err) {
      setFormError(apiErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  const changeStatus = async () => {
    if (!statusTarget) return;
    setStatusSaving(true);
    try {
      await api(`/admin/routes/${statusTarget.route.id}/status`, {
        method: 'PATCH',
        body: { status: statusTarget.next, cancelUpcomingSchedules: statusTarget.next !== 'ACTIVE' && cancelUpcoming },
      });
      toast.success(`Route marked as ${statusTarget.next.toLowerCase()}`);
      setStatusTarget(null);
      setCancelUpcoming(false);
      await queryClient.invalidateQueries({ queryKey: ['admin-routes'] });
      await queryClient.invalidateQueries({ queryKey: ['admin-schedules'] });
    } catch (err) {
      toast.error(apiErrorMessage(err));
    } finally {
      setStatusSaving(false);
    }
  };

  return (
    <div>
      <AdminPageHeader
        eyebrow="Fleet & network"
        title="Routes"
        description="Define origin–destination corridors, intermediate stops and durations. Routes with active schedules appear in customer search."
        actions={
          canManage ? (
            <Button onClick={openCreate}>
              <Plus className="h-4 w-4" /> Add route
            </Button>
          ) : null
        }
      />

      <FilterBar>
        <div className="relative min-w-[200px] flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink/35" />
          <Input value={searchInput} onChange={(e) => setSearchInput(e.target.value)} placeholder="Origin, destination, route name…" className="pl-9" aria-label="Search routes" />
        </div>
        <Select value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }} className="sm:w-40" aria-label="Status">
          <option value="">All statuses</option>
          <option value="ACTIVE">Active</option>
          <option value="INACTIVE">Inactive</option>
          <option value="ARCHIVED">Archived</option>
        </Select>
      </FilterBar>

      {query.isLoading ? (
        <TableShell><TableSkeleton rows={5} /></TableShell>
      ) : query.isError ? (
        <EmptyState icon={<XCircle />} title="Could not load routes" description={apiErrorMessage(query.error)} action={<Button onClick={() => void query.refetch()}>Retry</Button>} />
      ) : items.length === 0 ? (
        <EmptyState
          icon={<Map />}
          title="No routes found"
          description={search || status ? 'Try clearing the filters.' : 'Create a route to link cities and start scheduling buses.'}
          action={canManage && !search && !status ? <Button onClick={openCreate}><Plus className="h-4 w-4" /> Add route</Button> : undefined}
        />
      ) : (
        <>
          <TableShell>
            <TableScroll>
              <table className="w-full min-w-[900px] text-left text-sm">
                <thead className="bg-espresso-50/50 text-[10px] font-bold uppercase tracking-[0.12em] text-ink/40">
                  <tr>
                    <th className="px-5 py-3">Route</th>
                    <th className="px-4 py-3">Distance / duration</th>
                    <th className="px-4 py-3">Stops</th>
                    <th className="px-4 py-3">Schedules</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-5 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-espresso-900/[0.06]">
                  {items.map((r) => (
                    <tr key={r.id} className="align-top transition hover:bg-royal-50/40">
                      <td className="px-5 py-3.5">
                        <p className="font-bold text-ink">{r.origin} → {r.destination}</p>
                        <p className="text-[11px] text-ink/45">{r.name}</p>
                        {r.description ? <p className="mt-1 max-w-[260px] truncate text-[11px] text-ink/35">{r.description}</p> : null}
                      </td>
                      <td className="px-4 py-3.5 text-xs text-ink/60">
                        <p className="font-bold text-ink">{r.distanceKm ? `${r.distanceKm} km` : '—'}</p>
                        <p className="mt-0.5">{formatDuration(r.estimatedMinutes)}</p>
                      </td>
                      <td className="px-4 py-3.5">
                        <div className="flex max-w-[220px] flex-wrap gap-1">
                          {r.stops.slice(0, 4).map((s) => (
                            <span key={s.id} className="rounded-md bg-espresso-50 px-1.5 py-0.5 text-[10px] font-semibold text-ink/60">{s.name}</span>
                          ))}
                          {r.stops.length > 4 ? <span className="text-[10px] font-bold text-ink/40">+{r.stops.length - 4}</span> : null}
                          {r.stops.length === 0 ? <span className="text-[11px] text-ink/30">Direct</span> : null}
                        </div>
                      </td>
                      <td className="px-4 py-3.5 text-xs font-semibold text-ink/60">{r.activeSchedules ?? 0} active</td>
                      <td className="px-4 py-3.5">
                        <Badge tone={r.status === 'ACTIVE' ? 'success' : r.status === 'INACTIVE' ? 'warning' : 'neutral'}>{r.status}</Badge>
                      </td>
                      <td className="px-5 py-3.5">
                        {canManage ? (
                          <div className="flex items-center justify-end gap-1.5">
                            <Button variant="outline" size="xs" onClick={() => openEdit(r)}>
                              <Pencil className="h-3.5 w-3.5" /> Edit
                            </Button>
                            {r.status === 'ACTIVE' ? (
                              <Button variant="ghost" size="xs" onClick={() => { setCancelUpcoming(false); setStatusTarget({ route: r, next: 'INACTIVE' }); }}>
                                <Power className="h-3.5 w-3.5" /> Deactivate
                              </Button>
                            ) : r.status === 'INACTIVE' ? (
                              <Button variant="ghost" size="xs" onClick={() => { setCancelUpcoming(false); setStatusTarget({ route: r, next: 'ACTIVE' }); }}>
                                <Power className="h-3.5 w-3.5" /> Activate
                              </Button>
                            ) : null}
                            {r.status !== 'ARCHIVED' ? (
                              <Button variant="ghost" size="xs" className="text-rose-700 hover:bg-rose-50 hover:text-rose-800" onClick={() => { setCancelUpcoming(false); setStatusTarget({ route: r, next: 'ARCHIVED' }); }}>
                                <Archive className="h-3.5 w-3.5" /> Archive
                              </Button>
                            ) : null}
                          </div>
                        ) : (
                          <span className="block text-right text-[10px] font-semibold text-ink/30">View only</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </TableScroll>
          </TableShell>
          {meta ? <PaginationBar page={meta.page} totalPages={meta.totalPages} total={meta.total} onChange={setPage} /> : null}
        </>
      )}

      <Dialog open={formOpen} onOpenChange={(open) => { if (!saving) setFormOpen(open); }}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle>{editing ? `Edit ${editing.name}` : 'Add a new route'}</DialogTitle>
            <DialogDescription>Routes power customer search across origin, destination and stops.</DialogDescription>
          </DialogHeader>
          <form onSubmit={save} className="space-y-4">
            {formError ? <Alert tone="danger">{formError}</Alert> : null}
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Origin city" htmlFor="rt-origin" required>
                <Input id="rt-origin" value={form.origin} onChange={(e) => setForm((f) => ({ ...f, origin: e.target.value }))} placeholder="e.g. Colombo" maxLength={80} />
              </Field>
              <Field label="Destination city" htmlFor="rt-dest" required>
                <Input id="rt-dest" value={form.destination} onChange={(e) => setForm((f) => ({ ...f, destination: e.target.value }))} placeholder="e.g. Kandy" maxLength={80} />
              </Field>
              <Field label="Route name" htmlFor="rt-name" hint="Optional — auto-generated as “Origin → Destination” if left blank">
                <Input id="rt-name" value={form.name} onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))} placeholder="e.g. Colombo → Kandy via Kegalle" maxLength={120} />
              </Field>
              <div className="grid grid-cols-2 gap-3">
                <Field label="Distance (km)" htmlFor="rt-dist">
                  <Input id="rt-dist" type="number" min={0} max={2000} step="0.1" value={form.distanceKm} onChange={(e) => setForm((f) => ({ ...f, distanceKm: e.target.value }))} placeholder="115" />
                </Field>
                <Field label="Duration (min)" htmlFor="rt-mins" required>
                  <Input id="rt-mins" type="number" min={15} max={4320} value={form.estimatedMinutes} onChange={(e) => setForm((f) => ({ ...f, estimatedMinutes: e.target.value }))} />
                </Field>
              </div>
            </div>

            <div>
              <div className="mb-2 flex items-center justify-between">
                <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-ink/50">Intermediate stops</p>
                <Button type="button" variant="subtle" size="xs" onClick={() => setForm((f) => ({ ...f, stops: [...f.stops, ''] }))}>
                  <Plus className="h-3.5 w-3.5" /> Add stop
                </Button>
              </div>
              {form.stops.length === 0 ? (
                <p className="rounded-xl border border-dashed border-espresso-900/15 px-3.5 py-3 text-xs text-ink/45">
                  No intermediate stops — this is a direct route.
                </p>
              ) : (
                <ul className="space-y-2">
                  {form.stops.map((stop, i) => (
                    <li key={i} className="flex items-center gap-2">
                      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-royal-50 text-[11px] font-bold text-royal-700">{i + 1}</span>
                      <Input value={stop} onChange={(e) => setStop(i, e.target.value)} placeholder="Stop name (e.g. Kegalle)" maxLength={80} />
                      <Button type="button" variant="ghost" size="icon-sm" onClick={() => setForm((f) => ({ ...f, stops: f.stops.filter((_, idx) => idx !== i) }))} aria-label="Remove stop">
                        <X className="h-4 w-4" />
                      </Button>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <Field label="Description" htmlFor="rt-desc">
              <Textarea id="rt-desc" rows={2} maxLength={1000} value={form.description} onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))} placeholder="Scenic highlights or important route notes" />
            </Field>

            <Field label="Status" htmlFor="rt-status">
              <Select id="rt-status" value={form.status} onChange={(e) => setForm((f) => ({ ...f, status: e.target.value as 'ACTIVE' | 'INACTIVE' }))}>
                <option value="ACTIVE">Active</option>
                <option value="INACTIVE">Inactive</option>
              </Select>
            </Field>

            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setFormOpen(false)} disabled={saving}>Cancel</Button>
              <Button type="submit" loading={saving}>{editing ? 'Save changes' : 'Create route'}</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={!!statusTarget}
        onOpenChange={(open) => { if (!open) setStatusTarget(null); }}
        title={
          statusTarget
            ? statusTarget.next === 'ARCHIVED'
              ? `Archive ${statusTarget.route.name}?`
              : statusTarget.next === 'ACTIVE'
                ? `Activate ${statusTarget.route.name}?`
                : `Deactivate ${statusTarget.route.name}?`
            : ''
        }
        description={
          statusTarget?.next === 'ARCHIVED'
            ? 'Archived routes disappear from search and cannot receive new schedules.'
            : statusTarget?.next === 'ACTIVE'
              ? 'Travellers can search and book this route again immediately.'
              : 'Inactive routes are hidden from search. Existing schedules remain unless you cancel them below.'
        }
        confirmLabel={statusTarget?.next === 'ARCHIVED' ? 'Archive route' : statusTarget?.next === 'ACTIVE' ? 'Activate' : 'Deactivate'}
        variant={statusTarget?.next === 'ACTIVE' ? 'default' : 'danger'}
        loading={statusSaving}
        onConfirm={() => void changeStatus()}
      >
        {statusTarget && statusTarget.next !== 'ACTIVE' ? (
          <label className="flex items-start gap-2.5 rounded-xl bg-espresso-50/70 px-3.5 py-3 text-xs font-semibold text-ink/70">
            <input type="checkbox" checked={cancelUpcoming} onChange={(e) => setCancelUpcoming(e.target.checked)} className="mt-0.5 h-4 w-4 accent-royal-600" />
            <span>Also cancel {statusTarget.route.activeSchedules ?? 0} active schedule(s) and refund affected bookings</span>
          </label>
        ) : null}
      </ConfirmDialog>
    </div>
  );
}
