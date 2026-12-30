'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  CalendarClock,
  CalendarPlus,
  Pencil,
  Plus,
  Repeat,
  Search,
  Ticket,
  XCircle,
} from 'lucide-react';
import { toast } from 'sonner';
import type { BusDto, RouteDto, ScheduleDto } from '@bustix/shared-types';
import { api, apiErrorMessage, apiPage } from '@/lib/api';
import { colomboDateString, colomboTimeString, formatDate, formatDuration, formatTime, statusLabel } from '@/lib/utils';
import { isManagementRole } from '@/lib/user-utils';
import { useSession } from '@/hooks/use-session';
import { AdminPageHeader, ConfirmDialog, FilterBar, PaginationBar, TableScroll, TableShell, TableSkeleton } from '@/components/admin/admin-ui';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Alert, EmptyState } from '@/components/ui/feedback';
import { Field, Input, Select, Textarea } from '@/components/ui/input';

interface ScheduleForm {
  busId: string;
  routeId: string;
  departureDate: string;
  departureTime: string;
  arriveDate: string;
  arriveTime: string;
  notes: string;
  recurring: boolean;
  frequency: 'DAILY' | 'WEEKLY';
  count: string;
}

const emptyForm: ScheduleForm = {
  busId: '',
  routeId: '',
  departureDate: '',
  departureTime: '07:30',
  arriveDate: '',
  arriveTime: '',
  notes: '',
  recurring: false,
  frequency: 'DAILY',
  count: '7',
};

export default function AdminSchedulesPage() {
  const queryClient = useQueryClient();
  const { user } = useSession();
  const canManage = isManagementRole(user?.role);

  const [page, setPage] = useState(1);
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('');
  const [routeId, setRouteId] = useState('');
  const [busId, setBusId] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [upcomingOnly, setUpcomingOnly] = useState(false);

  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<ScheduleDto | null>(null);
  const [form, setForm] = useState<ScheduleForm>(emptyForm);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const [cancelTarget, setCancelTarget] = useState<ScheduleDto | null>(null);
  const [cancelReason, setCancelReason] = useState('');
  const [cancelling, setCancelling] = useState(false);

  useEffect(() => {
    const t = setTimeout(() => {
      setSearch(searchInput.trim());
      setPage(1);
    }, 350);
    return () => clearTimeout(t);
  }, [searchInput]);

  const params = useMemo(() => {
    const p = new URLSearchParams({ page: String(page), pageSize: '12' });
    if (search) p.set('search', search);
    if (status) p.set('status', status);
    if (routeId) p.set('routeId', routeId);
    if (busId) p.set('busId', busId);
    if (from) p.set('from', from);
    if (to) p.set('to', to);
    if (upcomingOnly) p.set('upcomingOnly', 'true');
    return p.toString();
  }, [page, search, status, routeId, busId, from, to, upcomingOnly]);

  const query = useQuery({
    queryKey: ['admin-schedules', params],
    queryFn: () => apiPage<ScheduleDto>(`/admin/schedules?${params}`),
  });

  const routesQuery = useQuery({
    queryKey: ['admin-routes', 'options'],
    queryFn: () => apiPage<RouteDto>('/admin/routes?pageSize=100'),
    staleTime: 60_000,
  });
  const busesQuery = useQuery({
    queryKey: ['admin-buses', 'options'],
    queryFn: () => apiPage<BusDto>('/admin/buses?pageSize=100'),
    staleTime: 60_000,
  });

  const routes = routesQuery.data?.items ?? [];
  const buses = busesQuery.data?.items ?? [];
  const items = query.data?.items ?? [];
  const meta = query.data?.meta;
  const hasFilters = !!(search || status || routeId || busId || from || to || upcomingOnly);

  const openCreate = () => {
    setEditing(null);
    setForm({ ...emptyForm, departureDate: new Date().toISOString().slice(0, 10) });
    setFormError(null);
    setFormOpen(true);
  };

  const openEdit = (s: ScheduleDto) => {
    setEditing(s);
    setForm({
      busId: s.busId,
      routeId: s.routeId,
      departureDate: colomboDateString(new Date(s.departAt)),
      departureTime: colomboTimeString(s.departAt),
      arriveDate: colomboDateString(new Date(s.arriveAt)),
      arriveTime: colomboTimeString(s.arriveAt),
      notes: s.notes ?? '',
      recurring: false,
      frequency: 'DAILY',
      count: '1',
    });
    setFormError(null);
    setFormOpen(true);
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    if (!form.busId || !form.routeId) {
      setFormError('Select a bus and a route.');
      return;
    }
    if (!form.departureDate || !form.departureTime) {
      setFormError('Departure date and time are required.');
      return;
    }
    if ((form.arriveDate && !form.arriveTime) || (!form.arriveDate && form.arriveTime)) {
      setFormError('Provide both arrival date and time, or leave both blank to auto-calculate.');
      return;
    }
    setSaving(true);
    try {
      if (editing) {
        await api(`/admin/schedules/${editing.id}`, {
          method: 'PATCH',
          body: {
            busId: form.busId,
            routeId: form.routeId,
            departureDate: form.departureDate,
            departureTime: form.departureTime,
            arriveDate: form.arriveDate,
            arriveTime: form.arriveTime,
            notes: form.notes.trim(),
          },
        });
        toast.success('Schedule updated');
      } else {
        const res = await api<ScheduleDto | ScheduleDto[]>('/admin/schedules', {
          method: 'POST',
          body: {
            busId: form.busId,
            routeId: form.routeId,
            departureDate: form.departureDate,
            departureTime: form.departureTime,
            arriveDate: form.arriveDate || undefined,
            arriveTime: form.arriveTime || undefined,
            notes: form.notes.trim(),
            recurrence: form.recurring ? { frequency: form.frequency, count: Number(form.count) } : undefined,
          },
        });
        const created = Array.isArray(res) ? res.length : 1;
        toast.success(created > 1 ? `${created} schedules created with seat inventory` : 'Schedule created with seat inventory');
      }
      setFormOpen(false);
      await queryClient.invalidateQueries({ queryKey: ['admin-schedules'] });
      await queryClient.invalidateQueries({ queryKey: ['admin-dashboard'] });
    } catch (err) {
      setFormError(apiErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  const confirmCancel = async () => {
    if (!cancelTarget) return;
    setCancelling(true);
    try {
      await api(`/admin/schedules/${cancelTarget.id}/cancel`, {
        method: 'POST',
        body: { reason: cancelReason.trim() || undefined },
      });
      toast.success('Schedule cancelled — affected bookings refunded and seats released');
      setCancelTarget(null);
      setCancelReason('');
      await queryClient.invalidateQueries({ queryKey: ['admin-schedules'] });
      await queryClient.invalidateQueries({ queryKey: ['admin-bookings'] });
      await queryClient.invalidateQueries({ queryKey: ['admin-dashboard'] });
    } catch (err) {
      toast.error(apiErrorMessage(err));
    } finally {
      setCancelling(false);
    }
  };

  const resetFilters = () => {
    setSearchInput('');
    setSearch('');
    setStatus('');
    setRouteId('');
    setBusId('');
    setFrom('');
    setTo('');
    setUpcomingOnly(false);
    setPage(1);
  };

  const selectedRoute = routes.find((r) => r.id === form.routeId);

  return (
    <div>
      <AdminPageHeader
        eyebrow="Operations"
        title="Schedules"
        description="Create one-off or recurring departures with automatic seat inventory. Cancelling a schedule refunds confirmed bookings and frees travellers."
        actions={
          canManage ? (
            <Button onClick={openCreate}>
              <Plus className="h-4 w-4" /> New schedule
            </Button>
          ) : null
        }
      />

      <FilterBar>
        <div className="relative min-w-[180px] flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink/35" />
          <Input value={searchInput} onChange={(e) => setSearchInput(e.target.value)} placeholder="Search route, bus, notes…" className="pl-9" aria-label="Search schedules" />
        </div>
        <Select value={routeId} onChange={(e) => { setRouteId(e.target.value); setPage(1); }} className="sm:w-44" aria-label="Route">
          <option value="">All routes</option>
          {routes.map((r) => (
            <option key={r.id} value={r.id}>{r.origin} → {r.destination}</option>
          ))}
        </Select>
        <Select value={busId} onChange={(e) => { setBusId(e.target.value); setPage(1); }} className="sm:w-40" aria-label="Bus">
          <option value="">All buses</option>
          {buses.map((b) => (
            <option key={b.id} value={b.id}>{b.name}</option>
          ))}
        </Select>
        <Select value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }} className="sm:w-36" aria-label="Status">
          <option value="">All statuses</option>
          <option value="SCHEDULED">Scheduled</option>
          <option value="CANCELLED">Cancelled</option>
          <option value="COMPLETED">Completed</option>
        </Select>
        <Input type="date" value={from} onChange={(e) => { setFrom(e.target.value); setPage(1); }} className="w-full sm:w-[140px]" aria-label="From date" />
        <Input type="date" value={to} onChange={(e) => { setTo(e.target.value); setPage(1); }} className="w-full sm:w-[140px]" aria-label="To date" />
        <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-bold text-ink/60">
          <input type="checkbox" checked={upcomingOnly} onChange={(e) => { setUpcomingOnly(e.target.checked); setPage(1); }} className="h-4 w-4 accent-royal-600" />
          Upcoming only
        </label>
        {hasFilters ? <Button variant="ghost" size="sm" onClick={resetFilters}>Clear</Button> : null}
      </FilterBar>

      {query.isLoading ? (
        <TableShell><TableSkeleton rows={6} /></TableShell>
      ) : query.isError ? (
        <EmptyState icon={<XCircle />} title="Could not load schedules" description={apiErrorMessage(query.error)} action={<Button onClick={() => void query.refetch()}>Retry</Button>} />
      ) : items.length === 0 ? (
        <EmptyState
          icon={<CalendarClock />}
          title="No schedules found"
          description={hasFilters ? 'Try widening the filters.' : 'Create a schedule to make seats available for booking.'}
          action={canManage && !hasFilters ? <Button onClick={openCreate}><Plus className="h-4 w-4" /> New schedule</Button> : hasFilters ? <Button variant="outline" onClick={resetFilters}>Clear filters</Button> : undefined}
        />
      ) : (
        <>
          <TableShell>
            <TableScroll>
              <table className="w-full min-w-[980px] text-left text-sm">
                <thead className="bg-espresso-50/50 text-[10px] font-bold uppercase tracking-[0.12em] text-ink/40">
                  <tr>
                    <th className="px-5 py-3">Departure</th>
                    <th className="px-4 py-3">Route</th>
                    <th className="px-4 py-3">Bus</th>
                    <th className="px-4 py-3">Timing</th>
                    <th className="px-4 py-3">Seats</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-5 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-espresso-900/[0.06]">
                  {items.map((s) => {
                    const upcoming = new Date(s.departAt).getTime() > Date.now();
                    const sold = s.totalSeats !== undefined && s.availableSeats !== undefined ? s.totalSeats - s.availableSeats : null;
                    return (
                      <tr key={s.id} className="align-top transition hover:bg-royal-50/40">
                        <td className="px-5 py-3.5">
                          <p className="font-bold text-ink">{formatDate(s.departAt, 'weekday')}</p>
                          <p className="mt-0.5 text-xs font-semibold text-ink/50">{formatTime(s.departAt)}</p>
                          {s.recurringGroupId ? (
                            <span className="mt-1 inline-flex items-center gap-1 rounded-md bg-royal-50 px-1.5 py-0.5 text-[10px] font-bold text-royal-700">
                              <Repeat className="h-3 w-3" /> Recurring
                            </span>
                          ) : null}
                        </td>
                        <td className="px-4 py-3.5">
                          {s.route ? (
                            <>
                              <p className="font-bold text-ink">{s.route.origin} → {s.route.destination}</p>
                              <p className="text-[11px] text-ink/45">{s.route.name}</p>
                            </>
                          ) : (
                            <span className="text-xs text-ink/40">—</span>
                          )}
                        </td>
                        <td className="px-4 py-3.5">
                          {s.bus ? (
                            <>
                              <p className="text-xs font-bold text-ink">{s.bus.name}</p>
                              <p className="font-mono text-[10px] text-ink/45">{s.bus.registrationNumber}</p>
                            </>
                          ) : (
                            <span className="text-xs text-ink/40">—</span>
                          )}
                        </td>
                        <td className="px-4 py-3.5 text-xs text-ink/60">
                          <p>{formatTime(s.departAt)} → {formatTime(s.arriveAt)}</p>
                          <p className="mt-0.5 text-[11px] text-ink/40">{formatDuration(s.durationMinutes)}</p>
                        </td>
                        <td className="px-4 py-3.5">
                          {s.availableSeats !== undefined ? (
                            <>
                              <p className="text-xs font-bold text-ink">
                                {s.availableSeats} <span className="font-semibold text-ink/45">free / {s.totalSeats}</span>
                              </p>
                              <p className="text-[10px] font-semibold text-ink/40">{sold} sold</p>
                            </>
                          ) : (
                            <span className="text-xs text-ink/40">—</span>
                          )}
                        </td>
                        <td className="px-4 py-3.5">
                          <Badge tone={s.status === 'SCHEDULED' ? 'success' : s.status === 'CANCELLED' ? 'danger' : 'neutral'}>
                            {statusLabel(s.status)}
                          </Badge>
                          {s.notes ? <p className="mt-1 max-w-[160px] truncate text-[10px] text-ink/40" title={s.notes}>{s.notes}</p> : null}
                        </td>
                        <td className="px-5 py-3.5">
                          <div className="flex items-center justify-end gap-1.5">
                            <Link href="/admin/bookings">
                              <Button variant="ghost" size="xs">
                                <Ticket className="h-3.5 w-3.5" /> Bookings
                              </Button>
                            </Link>
                            {canManage && s.status === 'SCHEDULED' ? (
                              <>
                                <Button variant="outline" size="xs" onClick={() => openEdit(s)}>
                                  <Pencil className="h-3.5 w-3.5" /> Edit
                                </Button>
                                <Button variant="ghost" size="xs" className="text-rose-700 hover:bg-rose-50 hover:text-rose-800" onClick={() => { setCancelReason(''); setCancelTarget(s); }}>
                                  Cancel
                                </Button>
                              </>
                            ) : null}
                            {s.status === 'SCHEDULED' && !upcoming ? (
                              <Badge tone="warning">Departed</Badge>
                            ) : null}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </TableScroll>
          </TableShell>
          {meta ? <PaginationBar page={meta.page} totalPages={meta.totalPages} total={meta.total} onChange={setPage} /> : null}
        </>
      )}

      {/* create / edit dialog */}
      <Dialog open={formOpen} onOpenChange={(open) => { if (!saving) setFormOpen(open); }}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle>{editing ? 'Edit schedule' : 'Create schedule'}</DialogTitle>
            <DialogDescription>
              {editing
                ? 'Bus, route and timing changes are validated against existing bookings and seat holds.'
                : 'Seat inventory is generated from the bus layout. Recurring schedules create one departure per day/week.'}
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={submit} className="space-y-4">
            {formError ? <Alert tone="danger">{formError}</Alert> : null}
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Route" htmlFor="sch-route" required>
                <Select id="sch-route" value={form.routeId} onChange={(e) => setForm((f) => ({ ...f, routeId: e.target.value }))}>
                  <option value="">Select route…</option>
                  {routes.map((r) => (
                    <option key={r.id} value={r.id}>{r.origin} → {r.destination} ({r.name})</option>
                  ))}
                </Select>
              </Field>
              <Field label="Bus" htmlFor="sch-bus" required>
                <Select id="sch-bus" value={form.busId} onChange={(e) => setForm((f) => ({ ...f, busId: e.target.value }))}>
                  <option value="">Select bus…</option>
                  {buses.map((b) => (
                    <option key={b.id} value={b.id}>{b.name} · {b.registrationNumber} ({b.totalSeats} seats)</option>
                  ))}
                </Select>
              </Field>
              <Field label="Departure date" htmlFor="sch-dep-date" required>
                <Input id="sch-dep-date" type="date" value={form.departureDate} onChange={(e) => setForm((f) => ({ ...f, departureDate: e.target.value }))} />
              </Field>
              <Field label="Departure time" htmlFor="sch-dep-time" required hint="24-hour clock, Sri Lanka time">
                <Input id="sch-dep-time" type="time" value={form.departureTime} onChange={(e) => setForm((f) => ({ ...f, departureTime: e.target.value }))} />
              </Field>
              <Field label="Arrival date" htmlFor="sch-arr-date" hint="Leave blank to auto-calculate from route duration">
                <Input id="sch-arr-date" type="date" value={form.arriveDate} onChange={(e) => setForm((f) => ({ ...f, arriveDate: e.target.value }))} />
              </Field>
              <Field label="Arrival time" htmlFor="sch-arr-time" hint="Optional override">
                <Input id="sch-arr-time" type="time" value={form.arriveTime} onChange={(e) => setForm((f) => ({ ...f, arriveTime: e.target.value }))} />
              </Field>
            </div>

            {selectedRoute && !form.arriveDate && !editing ? (
              <p className="rounded-xl bg-royal-50/70 px-3.5 py-2.5 text-xs font-semibold text-royal-900/75">
                Estimated arrival: {selectedRoute.estimatedMinutes} minutes after departure ({formatDuration(selectedRoute.estimatedMinutes)}).
              </p>
            ) : null}

            {!editing ? (
              <div className="rounded-xl border border-espresso-900/10 bg-espresso-50/40 p-4">
                <label className="flex cursor-pointer items-center gap-2.5 text-sm font-bold text-ink">
                  <input type="checkbox" checked={form.recurring} onChange={(e) => setForm((f) => ({ ...f, recurring: e.target.checked }))} className="h-4 w-4 accent-royal-600" />
                  <Repeat className="h-4 w-4 text-royal-600" /> Recurring departure series
                </label>
                {form.recurring ? (
                  <div className="mt-3 grid gap-3 sm:grid-cols-2">
                    <Field label="Frequency" htmlFor="sch-freq">
                      <Select id="sch-freq" value={form.frequency} onChange={(e) => setForm((f) => ({ ...f, frequency: e.target.value as 'DAILY' | 'WEEKLY' }))}>
                        <option value="DAILY">Every day</option>
                        <option value="WEEKLY">Every week (same weekday)</option>
                      </Select>
                    </Field>
                    <Field label="Number of departures" htmlFor="sch-count" hint="1 – 30 departures">
                      <Input id="sch-count" type="number" min={2} max={30} value={form.count} onChange={(e) => setForm((f) => ({ ...f, count: e.target.value }))} />
                    </Field>
                  </div>
                ) : null}
              </div>
            ) : null}

            <Field label="Notes" htmlFor="sch-notes" hint="Optional note shown to customers on the bus details page">
              <Textarea id="sch-notes" rows={2} maxLength={500} value={form.notes} onChange={(e) => setForm((f) => ({ ...f, notes: e.target.value }))} placeholder="e.g. Via Kandy bypass, refreshment stop at Kadugannawa" />
            </Field>

            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setFormOpen(false)} disabled={saving}>Cancel</Button>
              <Button type="submit" loading={saving}>
                <CalendarPlus className="h-4 w-4" /> {editing ? 'Save changes' : form.recurring ? `Create ${form.count} schedules` : 'Create schedule'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={!!cancelTarget}
        onOpenChange={(open) => { if (!open) setCancelTarget(null); }}
        title="Cancel this schedule?"
        description={
          cancelTarget?.route
            ? `${cancelTarget.route.origin} → ${cancelTarget.route.destination} departing ${formatDate(cancelTarget.departAt, 'long')} at ${formatTime(cancelTarget.departAt)}. All confirmed bookings will be refunded automatically and customers notified.`
            : 'All confirmed bookings will be refunded automatically and customers notified.'
        }
        confirmLabel="Cancel schedule & refund"
        loading={cancelling}
        onConfirm={() => void confirmCancel()}
      >
        <Field label="Reason" htmlFor="cancel-schedule-reason" hint="Shared with affected customers">
          <Textarea id="cancel-schedule-reason" rows={2} maxLength={300} value={cancelReason} onChange={(e) => setCancelReason(e.target.value)} placeholder="e.g. Vehicle maintenance" />
        </Field>
      </ConfirmDialog>
    </div>
  );
}
