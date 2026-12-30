'use client';

import { useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  BadgePercent,
  CalendarCog,
  Pencil,
  Plus,
  Tag,
  Trash2,
  XCircle,
} from 'lucide-react';
import { toast } from 'sonner';
import type { BusType, FareDto, PromoCodeDto, RouteDto, ScheduleDto, ScheduleFareOverrideDto, SeatCategory } from '@bustix/shared-types';
import { api, apiErrorMessage, apiPage } from '@/lib/api';
import { BUS_TYPE_LABELS, BUS_TYPE_ORDER, SEAT_CATEGORY_LABELS, colomboDateString, colomboTimeString, formatDate, formatLKR, formatTime } from '@/lib/utils';
import { isManagementRole } from '@/lib/user-utils';
import { useSession } from '@/hooks/use-session';
import { AdminPageHeader, ConfirmDialog, TableScroll, TableShell, TableSkeleton } from '@/components/admin/admin-ui';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Alert, EmptyState } from '@/components/ui/feedback';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Field, Input, Select, Textarea } from '@/components/ui/input';

function toColomboLocal(iso: string | null | undefined): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return `${colomboDateString(d)}T${colomboTimeString(d)}`;
}

function colomboLocalToIso(value: string): string | undefined {
  if (!value) return undefined;
  const d = new Date(`${value}:00+05:30`);
  return Number.isNaN(d.getTime()) ? undefined : d.toISOString();
}

export default function AdminPricingPage() {
  const { user } = useSession();
  const canManage = isManagementRole(user?.role);

  const queryClient = useQueryClient();
  const [tab, setTab] = useState<'fares' | 'overrides' | 'promos'>('fares');

  const routesQuery = useQuery({
    queryKey: ['admin-routes', 'options'],
    queryFn: () => apiPage<RouteDto>('/admin/routes?pageSize=100'),
    staleTime: 60_000,
  });
  const schedulesQuery = useQuery({
    queryKey: ['admin-schedules', 'options'],
    queryFn: () => apiPage<ScheduleDto>('/admin/schedules?pageSize=100&upcomingOnly=true'),
    staleTime: 30_000,
  });
  const routes = routesQuery.data?.items ?? [];
  const schedules = schedulesQuery.data?.items ?? [];

  return (
    <div>
      <AdminPageHeader
        eyebrow="Fleet & network"
        title="Pricing & promotions"
        description="Configure base fares per route, bus type and seat class, override prices for individual schedules, and manage promotional codes."
      />

      <Tabs value={tab} onValueChange={(v) => setTab(v as typeof tab)}>
        <TabsList>
          <TabsTrigger value="fares"><BadgePercent className="mr-1.5 h-4 w-4" /> Fares</TabsTrigger>
          <TabsTrigger value="overrides"><CalendarCog className="mr-1.5 h-4 w-4" /> Schedule overrides</TabsTrigger>
          <TabsTrigger value="promos"><Tag className="mr-1.5 h-4 w-4" /> Promo codes</TabsTrigger>
        </TabsList>
        <TabsContent value="fares">
          <FaresPanel routes={routes} canManage={canManage} queryClient={queryClient} />
        </TabsContent>
        <TabsContent value="overrides">
          <OverridesPanel routes={routes} schedules={schedules} canManage={canManage} queryClient={queryClient} />
        </TabsContent>
        <TabsContent value="promos">
          <PromosPanel canManage={canManage} queryClient={queryClient} />
        </TabsContent>
      </Tabs>
    </div>
  );
}

type QC = ReturnType<typeof useQueryClient>;

function FaresPanel({ routes, canManage, queryClient }: { routes: RouteDto[]; canManage: boolean; queryClient: QC }) {
  const [routeId, setRouteId] = useState('');
  const [busType, setBusType] = useState('');
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState<FareDto | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<FareDto | null>(null);
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [f, setF] = useState({
    routeId: '',
    busType: 'LUXURY' as BusType,
    seatCategory: 'STANDARD' as SeatCategory,
    basePrice: '',
    discountPercent: '0',
    discountLabel: '',
    holidaySurchargePercent: '0',
    holidayLabel: '',
    active: true,
  });

  const params = useMemo(() => {
    const p = new URLSearchParams();
    if (routeId) p.set('routeId', routeId);
    if (busType) p.set('busType', busType);
    const qs = p.toString();
    return qs ? `?${qs}` : '';
  }, [routeId, busType]);

  const query = useQuery({
    queryKey: ['admin-fares', params],
    queryFn: () => api<FareDto[]>(`/admin/fares${params}`),
  });

  const openCreate = () => {
    setEditing(null);
    setF({
      routeId: routes[0]?.id ?? '',
      busType: 'LUXURY',
      seatCategory: 'STANDARD',
      basePrice: '',
      discountPercent: '0',
      discountLabel: '',
      holidaySurchargePercent: '0',
      holidayLabel: '',
      active: true,
    });
    setError(null);
    setDialogOpen(true);
  };

  const openEdit = (fare: FareDto) => {
    setEditing(fare);
    setF({
      routeId: fare.routeId,
      busType: fare.busType,
      seatCategory: fare.seatCategory,
      basePrice: String(fare.basePrice),
      discountPercent: String(fare.discountPercent),
      discountLabel: fare.discountLabel ?? '',
      holidaySurchargePercent: String(fare.holidaySurchargePercent),
      holidayLabel: fare.holidayLabel ?? '',
      active: fare.active,
    });
    setError(null);
    setDialogOpen(true);
  };

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!f.routeId) { setError('Select a route.'); return; }
    if (f.basePrice === '' || Number(f.basePrice) < 0) { setError('Enter a base price.'); return; }
    setSaving(true);
    try {
      await api('/admin/fares', {
        method: 'PUT',
        body: {
          routeId: f.routeId,
          busType: f.busType,
          seatCategory: f.seatCategory,
          basePrice: Number(f.basePrice),
          discountPercent: Number(f.discountPercent) || 0,
          discountLabel: f.discountLabel.trim(),
          holidaySurchargePercent: Number(f.holidaySurchargePercent) || 0,
          holidayLabel: f.holidayLabel.trim(),
          active: f.active,
        },
      });
      toast.success(editing ? 'Fare updated' : 'Fare saved');
      setDialogOpen(false);
      await queryClient.invalidateQueries({ queryKey: ['admin-fares'] });
    } catch (err) {
      setError(apiErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  const remove = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await api(`/admin/fares/${deleteTarget.id}`, { method: 'DELETE' });
      toast.success('Fare removed');
      setDeleteTarget(null);
      await queryClient.invalidateQueries({ queryKey: ['admin-fares'] });
    } catch (err) {
      toast.error(apiErrorMessage(err));
    } finally {
      setDeleting(false);
    }
  };

  return (
    <>
      <div className="mb-4 flex flex-col gap-2.5 rounded-2xl border border-espresso-900/[0.08] bg-white p-3 sm:flex-row sm:items-center">
        <Select value={routeId} onChange={(e) => setRouteId(e.target.value)} className="sm:w-64" aria-label="Filter by route">
          <option value="">All routes</option>
          {routes.map((r) => (
            <option key={r.id} value={r.id}>{r.origin} → {r.destination}</option>
          ))}
        </Select>
        <Select value={busType} onChange={(e) => setBusType(e.target.value)} className="sm:w-48" aria-label="Filter by bus type">
          <option value="">All bus types</option>
          {BUS_TYPE_ORDER.map((t) => (
            <option key={t} value={t}>{BUS_TYPE_LABELS[t]}</option>
          ))}
        </Select>
        <div className="flex-1" />
        {canManage ? (
          <Button onClick={openCreate} size="sm">
            <Plus className="h-4 w-4" /> Add fare
          </Button>
        ) : null}
      </div>

      {query.isLoading ? (
        <TableShell><TableSkeleton rows={5} /></TableShell>
      ) : query.isError ? (
        <EmptyState icon={<XCircle />} title="Could not load fares" description={apiErrorMessage(query.error)} action={<Button onClick={() => void query.refetch()}>Retry</Button>} />
      ) : (query.data ?? []).length === 0 ? (
        <EmptyState icon={<BadgePercent />} title="No fare rules yet" description="Add a base fare for each route, bus type and seat class so schedules can be priced." action={canManage ? <Button onClick={openCreate}><Plus className="h-4 w-4" /> Add fare</Button> : undefined} />
      ) : (
        <TableShell>
          <TableScroll>
            <table className="w-full min-w-[880px] text-left text-sm">
              <thead className="bg-espresso-50/50 text-[10px] font-bold uppercase tracking-[0.12em] text-ink/40">
                <tr>
                  <th className="px-5 py-3">Route</th>
                  <th className="px-4 py-3">Bus type</th>
                  <th className="px-4 py-3">Class</th>
                  <th className="px-4 py-3 text-right">Base price</th>
                  <th className="px-4 py-3">Discount</th>
                  <th className="px-4 py-3">Holiday surcharge</th>
                  <th className="px-4 py-3">Active</th>
                  <th className="px-5 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-espresso-900/[0.06]">
                {(query.data ?? []).map((fare) => (
                  <tr key={fare.id} className="transition hover:bg-royal-50/40">
                    <td className="px-5 py-3.5">
                      <p className="font-bold text-ink">{fare.route ? `${fare.route.origin} → ${fare.route.destination}` : '—'}</p>
                      <p className="text-[11px] text-ink/45">{fare.route?.name}</p>
                    </td>
                    <td className="px-4 py-3.5"><Badge tone="royal">{BUS_TYPE_LABELS[fare.busType]}</Badge></td>
                    <td className="px-4 py-3.5 text-xs font-bold text-ink/70">{SEAT_CATEGORY_LABELS[fare.seatCategory]}</td>
                    <td className="px-4 py-3.5 text-right font-bold text-ink">{formatLKR(fare.basePrice, { decimals: true })}</td>
                    <td className="px-4 py-3.5 text-xs text-ink/60">
                      {fare.discountPercent > 0 ? (
                        <>
                          <p className="font-bold text-emerald-700">−{fare.discountPercent}%</p>
                          {fare.discountLabel ? <p className="text-[10px] text-ink/40">{fare.discountLabel}</p> : null}
                        </>
                      ) : '—'}
                    </td>
                    <td className="px-4 py-3.5 text-xs text-ink/60">
                      {fare.holidaySurchargePercent > 0 ? (
                        <>
                          <p className="font-bold text-espresso-700">+{fare.holidaySurchargePercent}%</p>
                          {fare.holidayLabel ? <p className="text-[10px] text-ink/40">{fare.holidayLabel}</p> : null}
                        </>
                      ) : '—'}
                    </td>
                    <td className="px-4 py-3.5">
                      <Badge tone={fare.active ? 'success' : 'neutral'}>{fare.active ? 'Active' : 'Inactive'}</Badge>
                    </td>
                    <td className="px-5 py-3.5">
                      {canManage ? (
                        <div className="flex items-center justify-end gap-1.5">
                          <Button variant="outline" size="xs" onClick={() => openEdit(fare)}><Pencil className="h-3.5 w-3.5" /> Edit</Button>
                          <Button variant="ghost" size="xs" className="text-rose-700 hover:bg-rose-50" onClick={() => setDeleteTarget(fare)}><Trash2 className="h-3.5 w-3.5" /></Button>
                        </div>
                      ) : <span className="block text-right text-[10px] font-semibold text-ink/30">View only</span>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </TableScroll>
        </TableShell>
      )}

      <Dialog open={dialogOpen} onOpenChange={(open) => { if (!saving) setDialogOpen(open); }}>
        <DialogContent className="max-w-xl">
          <DialogHeader>
            <DialogTitle>{editing ? 'Edit fare rule' : 'Add fare rule'}</DialogTitle>
            <DialogDescription>Base price per seat for a route + bus type + seat class. Discounts and surcharges are percentage based.</DialogDescription>
          </DialogHeader>
          <form onSubmit={save} className="space-y-4">
            {error ? <Alert tone="danger">{error}</Alert> : null}
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Route" htmlFor="fare-route" required className="sm:col-span-2">
                <Select id="fare-route" value={f.routeId} onChange={(e) => setF((s) => ({ ...s, routeId: e.target.value }))} disabled={!!editing}>
                  <option value="">Select route…</option>
                  {routes.map((r) => (
                    <option key={r.id} value={r.id}>{r.origin} → {r.destination}</option>
                  ))}
                </Select>
              </Field>
              <Field label="Bus type" htmlFor="fare-bustype" required>
                <Select id="fare-bustype" value={f.busType} onChange={(e) => setF((s) => ({ ...s, busType: e.target.value as BusType }))} disabled={!!editing}>
                  {BUS_TYPE_ORDER.map((t) => <option key={t} value={t}>{BUS_TYPE_LABELS[t]}</option>)}
                </Select>
              </Field>
              <Field label="Seat class" htmlFor="fare-class" required>
                <Select id="fare-class" value={f.seatCategory} onChange={(e) => setF((s) => ({ ...s, seatCategory: e.target.value as SeatCategory }))} disabled={!!editing}>
                  <option value="STANDARD">Standard</option>
                  <option value="PREMIUM">Premium</option>
                </Select>
              </Field>
              <Field label="Base price (LKR)" htmlFor="fare-price" required>
                <Input id="fare-price" type="number" min={0} step="0.01" value={f.basePrice} onChange={(e) => setF((s) => ({ ...s, basePrice: e.target.value }))} placeholder="2500" />
              </Field>
              <Field label="Active" htmlFor="fare-active">
                <Select id="fare-active" value={f.active ? 'true' : 'false'} onChange={(e) => setF((s) => ({ ...s, active: e.target.value === 'true' }))}>
                  <option value="true">Active</option>
                  <option value="false">Inactive</option>
                </Select>
              </Field>
              <Field label="Discount %" htmlFor="fare-disc">
                <Input id="fare-disc" type="number" min={0} max={100} value={f.discountPercent} onChange={(e) => setF((s) => ({ ...s, discountPercent: e.target.value }))} />
              </Field>
              <Field label="Discount label" htmlFor="fare-disclabel">
                <Input id="fare-disclabel" value={f.discountLabel} onChange={(e) => setF((s) => ({ ...s, discountLabel: e.target.value }))} placeholder="e.g. Early bird" maxLength={60} />
              </Field>
              <Field label="Holiday surcharge %" htmlFor="fare-hol">
                <Input id="fare-hol" type="number" min={0} max={100} value={f.holidaySurchargePercent} onChange={(e) => setF((s) => ({ ...s, holidaySurchargePercent: e.target.value }))} />
              </Field>
              <Field label="Surcharge label" htmlFor="fare-hollabel">
                <Input id="fare-hollabel" value={f.holidayLabel} onChange={(e) => setF((s) => ({ ...s, holidayLabel: e.target.value }))} placeholder="e.g. Holiday peak" maxLength={60} />
              </Field>
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setDialogOpen(false)} disabled={saving}>Cancel</Button>
              <Button type="submit" loading={saving}>{editing ? 'Save fare' : 'Save fare rule'}</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={!!deleteTarget}
        onOpenChange={(open) => { if (!open) setDeleteTarget(null); }}
        title="Delete this fare rule?"
        description="Schedules using this rule will fall back to another matching fare or fail pricing until replaced."
        confirmLabel="Delete fare"
        loading={deleting}
        onConfirm={() => void remove()}
      />
    </>
  );
}

function OverridesPanel({
  routes,
  schedules,
  canManage,
  queryClient,
}: {
  routes: RouteDto[];
  schedules: ScheduleDto[];
  canManage: boolean;
  queryClient: QC;
}) {
  const [scheduleFilter, setScheduleFilter] = useState('');
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState<ScheduleFareOverrideDto | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<ScheduleFareOverrideDto | null>(null);
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [o, setO] = useState({
    scheduleId: '',
    seatCategory: 'STANDARD' as SeatCategory,
    price: '',
    discountPercent: '0',
    discountLabel: '',
    holidaySurchargePercent: '0',
    holidayLabel: '',
    note: '',
  });

  const query = useQuery({
    queryKey: ['admin-schedule-fares', scheduleFilter],
    queryFn: () => api<ScheduleFareOverrideDto[]>(`/admin/schedule-fares${scheduleFilter ? `?scheduleId=${scheduleFilter}` : ''}`),
  });

  const scheduleLabel = (s: ScheduleDto) =>
    `${s.route ? `${s.route.origin} → ${s.route.destination}` : 'Schedule'} · ${formatDate(s.departAt)} ${formatTime(s.departAt)}`;

  const openCreate = () => {
    setEditing(null);
    setO({
      scheduleId: scheduleFilter || schedules[0]?.id || '',
      seatCategory: 'STANDARD',
      price: '',
      discountPercent: '0',
      discountLabel: '',
      holidaySurchargePercent: '0',
      holidayLabel: '',
      note: '',
    });
    setError(null);
    setDialogOpen(true);
  };

  const openEdit = (ov: ScheduleFareOverrideDto) => {
    setEditing(ov);
    setO({
      scheduleId: ov.scheduleId,
      seatCategory: ov.seatCategory,
      price: ov.price !== null ? String(ov.price) : '',
      discountPercent: String(ov.discountPercent),
      discountLabel: ov.discountLabel ?? '',
      holidaySurchargePercent: String(ov.holidaySurchargePercent),
      holidayLabel: ov.holidayLabel ?? '',
      note: ov.note ?? '',
    });
    setError(null);
    setDialogOpen(true);
  };

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!o.scheduleId) { setError('Select a schedule.'); return; }
    setSaving(true);
    try {
      await api('/admin/schedule-fares', {
        method: 'PUT',
        body: {
          scheduleId: o.scheduleId,
          seatCategory: o.seatCategory,
          price: o.price === '' ? null : Number(o.price),
          discountPercent: Number(o.discountPercent) || 0,
          discountLabel: o.discountLabel.trim(),
          holidaySurchargePercent: Number(o.holidaySurchargePercent) || 0,
          holidayLabel: o.holidayLabel.trim(),
          note: o.note.trim(),
        },
      });
      toast.success('Schedule override saved');
      setDialogOpen(false);
      await queryClient.invalidateQueries({ queryKey: ['admin-schedule-fares'] });
    } catch (err) {
      setError(apiErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  const remove = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await api(`/admin/schedule-fares/${deleteTarget.id}`, { method: 'DELETE' });
      toast.success('Override removed');
      setDeleteTarget(null);
      await queryClient.invalidateQueries({ queryKey: ['admin-schedule-fares'] });
    } catch (err) {
      toast.error(apiErrorMessage(err));
    } finally {
      setDeleting(false);
    }
  };

  const data = query.data ?? [];

  return (
    <>
      <div className="mb-4 flex flex-col gap-2.5 rounded-2xl border border-espresso-900/[0.08] bg-white p-3 sm:flex-row sm:items-center">
        <Select value={scheduleFilter} onChange={(e) => setScheduleFilter(e.target.value)} className="sm:w-[420px]" aria-label="Filter by schedule">
          <option value="">All schedules with overrides</option>
          {schedules.map((s) => (
            <option key={s.id} value={s.id}>{scheduleLabel(s)}</option>
          ))}
        </Select>
        <div className="flex-1" />
        {canManage ? (
          <Button onClick={openCreate} size="sm"><Plus className="h-4 w-4" /> Add override</Button>
        ) : null}
      </div>

      {query.isLoading ? (
        <TableShell><TableSkeleton rows={4} /></TableShell>
      ) : query.isError ? (
        <EmptyState icon={<XCircle />} title="Could not load overrides" description={apiErrorMessage(query.error)} action={<Button onClick={() => void query.refetch()}>Retry</Button>} />
      ) : data.length === 0 ? (
        <EmptyState icon={<CalendarCog />} title="No schedule overrides" description="Override the route fare for a specific departure — useful for special services, peak dates or promotional trips." action={canManage ? <Button onClick={openCreate}><Plus className="h-4 w-4" /> Add override</Button> : undefined} />
      ) : (
        <TableShell>
          <TableScroll>
            <table className="w-full min-w-[860px] text-left text-sm">
              <thead className="bg-espresso-50/50 text-[10px] font-bold uppercase tracking-[0.12em] text-ink/40">
                <tr>
                  <th className="px-5 py-3">Schedule</th>
                  <th className="px-4 py-3">Class</th>
                  <th className="px-4 py-3 text-right">Fixed price</th>
                  <th className="px-4 py-3">Discount</th>
                  <th className="px-4 py-3">Surcharge</th>
                  <th className="px-4 py-3">Note</th>
                  <th className="px-5 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-espresso-900/[0.06]">
                {data.map((ov) => {
                  const sched = schedules.find((s) => s.id === ov.scheduleId);
                  return (
                    <tr key={ov.id} className="transition hover:bg-royal-50/40">
                      <td className="px-5 py-3.5">
                        {sched ? (
                          <>
                            <p className="font-bold text-ink">{sched.route ? `${sched.route.origin} → ${sched.route.destination}` : 'Schedule'}</p>
                            <p className="text-[11px] text-ink/45">{formatDate(sched.departAt)} · {formatTime(sched.departAt)}</p>
                          </>
                        ) : (
                          <span className="font-mono text-[11px] text-ink/45">{ov.scheduleId.slice(0, 12)}…</span>
                        )}
                      </td>
                      <td className="px-4 py-3.5 text-xs font-bold text-ink/70">{SEAT_CATEGORY_LABELS[ov.seatCategory]}</td>
                      <td className="px-4 py-3.5 text-right font-bold text-ink">{ov.price !== null ? formatLKR(ov.price, { decimals: true }) : <span className="text-xs font-normal text-ink/35">Use fare</span>}</td>
                      <td className="px-4 py-3.5 text-xs text-ink/60">{ov.discountPercent > 0 ? <span className="font-bold text-emerald-700">−{ov.discountPercent}%</span> : '—'}</td>
                      <td className="px-4 py-3.5 text-xs text-ink/60">{ov.holidaySurchargePercent > 0 ? <span className="font-bold text-espresso-700">+{ov.holidaySurchargePercent}%</span> : '—'}</td>
                      <td className="px-4 py-3.5 max-w-[180px] truncate text-xs text-ink/50">{ov.note || '—'}</td>
                      <td className="px-5 py-3.5">
                        {canManage ? (
                          <div className="flex items-center justify-end gap-1.5">
                            <Button variant="outline" size="xs" onClick={() => openEdit(ov)}><Pencil className="h-3.5 w-3.5" /></Button>
                            <Button variant="ghost" size="xs" className="text-rose-700 hover:bg-rose-50" onClick={() => setDeleteTarget(ov)}><Trash2 className="h-3.5 w-3.5" /></Button>
                          </div>
                        ) : <span className="block text-right text-[10px] font-semibold text-ink/30">View only</span>}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </TableScroll>
        </TableShell>
      )}

      <Dialog open={dialogOpen} onOpenChange={(open) => { if (!saving) setDialogOpen(open); }}>
        <DialogContent className="max-w-xl">
          <DialogHeader>
            <DialogTitle>{editing ? 'Edit schedule override' : 'Add schedule override'}</DialogTitle>
            <DialogDescription>Overrides replace the route fare for one departure. Leave fixed price blank to keep the base fare and only adjust percentages.</DialogDescription>
          </DialogHeader>
          <form onSubmit={save} className="space-y-4">
            {error ? <Alert tone="danger">{error}</Alert> : null}
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Schedule" htmlFor="ov-schedule" required className="sm:col-span-2">
                <Select id="ov-schedule" value={o.scheduleId} onChange={(e) => setO((s) => ({ ...s, scheduleId: e.target.value }))} disabled={!!editing}>
                  <option value="">Select upcoming schedule…</option>
                  {schedules.map((s) => <option key={s.id} value={s.id}>{scheduleLabel(s)}</option>)}
                </Select>
              </Field>
              <Field label="Seat class" htmlFor="ov-class" required>
                <Select id="ov-class" value={o.seatCategory} onChange={(e) => setO((s) => ({ ...s, seatCategory: e.target.value as SeatCategory }))} disabled={!!editing}>
                  <option value="STANDARD">Standard</option>
                  <option value="PREMIUM">Premium</option>
                </Select>
              </Field>
              <Field label="Fixed price (LKR)" htmlFor="ov-price" hint="Blank = use base fare">
                <Input id="ov-price" type="number" min={0} step="0.01" value={o.price} onChange={(e) => setO((s) => ({ ...s, price: e.target.value }))} placeholder="e.g. 3200" />
              </Field>
              <Field label="Discount %" htmlFor="ov-disc">
                <Input id="ov-disc" type="number" min={0} max={100} value={o.discountPercent} onChange={(e) => setO((s) => ({ ...s, discountPercent: e.target.value }))} />
              </Field>
              <Field label="Discount label" htmlFor="ov-disclabel">
                <Input id="ov-disclabel" value={o.discountLabel} onChange={(e) => setO((s) => ({ ...s, discountLabel: e.target.value }))} maxLength={60} />
              </Field>
              <Field label="Surcharge %" htmlFor="ov-hol">
                <Input id="ov-hol" type="number" min={0} max={100} value={o.holidaySurchargePercent} onChange={(e) => setO((s) => ({ ...s, holidaySurchargePercent: e.target.value }))} />
              </Field>
              <Field label="Surcharge label" htmlFor="ov-hollabel">
                <Input id="ov-hollabel" value={o.holidayLabel} onChange={(e) => setO((s) => ({ ...s, holidayLabel: e.target.value }))} maxLength={60} />
              </Field>
              <Field label="Internal note" htmlFor="ov-note" className="sm:col-span-2">
                <Input id="ov-note" value={o.note} onChange={(e) => setO((s) => ({ ...s, note: e.target.value }))} maxLength={200} placeholder="Why this override exists" />
              </Field>
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setDialogOpen(false)} disabled={saving}>Cancel</Button>
              <Button type="submit" loading={saving}>Save override</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={!!deleteTarget}
        onOpenChange={(open) => { if (!open) setDeleteTarget(null); }}
        title="Remove this schedule override?"
        description="The schedule will fall back to its route fare rule."
        confirmLabel="Remove override"
        loading={deleting}
        onConfirm={() => void remove()}
      />
      <span className="hidden">{routes.length}</span>
    </>
  );
}

function PromosPanel({ canManage, queryClient }: { canManage: boolean; queryClient: QC }) {
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState<PromoCodeDto | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<PromoCodeDto | null>(null);
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [p, setP] = useState({
    code: '',
    description: '',
    discountPercent: '10',
    maxDiscountAmount: '',
    minSpend: '',
    usageLimit: '',
    validFrom: '',
    validTo: '',
    active: true,
  });

  const query = useQuery({
    queryKey: ['admin-promos'],
    queryFn: () => api<PromoCodeDto[]>('/admin/promo-codes'),
  });

  const openCreate = () => {
    setEditing(null);
    setP({ code: '', description: '', discountPercent: '10', maxDiscountAmount: '', minSpend: '', usageLimit: '', validFrom: '', validTo: '', active: true });
    setError(null);
    setDialogOpen(true);
  };

  const openEdit = (promo: PromoCodeDto) => {
    setEditing(promo);
    setP({
      code: promo.code,
      description: promo.description ?? '',
      discountPercent: String(promo.discountPercent),
      maxDiscountAmount: promo.maxDiscountAmount !== null ? String(promo.maxDiscountAmount) : '',
      minSpend: promo.minSpend !== null ? String(promo.minSpend) : '',
      usageLimit: promo.usageLimit !== null ? String(promo.usageLimit) : '',
      validFrom: toColomboLocal(promo.validFrom),
      validTo: toColomboLocal(promo.validTo),
      active: promo.active,
    });
    setError(null);
    setDialogOpen(true);
  };

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!/^[A-Za-z0-9]{3,20}$/.test(p.code.trim())) {
      setError('Code must be 3–20 letters or numbers.');
      return;
    }
    setSaving(true);
    try {
      const body = {
        code: p.code.trim().toUpperCase(),
        description: p.description.trim(),
        discountPercent: Number(p.discountPercent),
        maxDiscountAmount: p.maxDiscountAmount === '' ? null : Number(p.maxDiscountAmount),
        minSpend: p.minSpend === '' ? null : Number(p.minSpend),
        usageLimit: p.usageLimit === '' ? null : Number(p.usageLimit),
        validFrom: colomboLocalToIso(p.validFrom) ?? null,
        validTo: colomboLocalToIso(p.validTo) ?? null,
        active: p.active,
      };
      if (editing) {
        await api(`/admin/promo-codes/${editing.id}`, { method: 'PATCH', body });
        toast.success('Promo code updated');
      } else {
        await api('/admin/promo-codes', { method: 'POST', body });
        toast.success('Promo code created');
      }
      setDialogOpen(false);
      await queryClient.invalidateQueries({ queryKey: ['admin-promos'] });
    } catch (err) {
      setError(apiErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  const toggleActive = async (promo: PromoCodeDto) => {
    try {
      await api(`/admin/promo-codes/${promo.id}`, { method: 'PATCH', body: { active: !promo.active } });
      toast.success(promo.active ? 'Promo deactivated' : 'Promo activated');
      await queryClient.invalidateQueries({ queryKey: ['admin-promos'] });
    } catch (err) {
      toast.error(apiErrorMessage(err));
    }
  };

  const remove = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await api(`/admin/promo-codes/${deleteTarget.id}`, { method: 'DELETE' });
      toast.success('Promo code deleted');
      setDeleteTarget(null);
      await queryClient.invalidateQueries({ queryKey: ['admin-promos'] });
    } catch (err) {
      toast.error(apiErrorMessage(err));
    } finally {
      setDeleting(false);
    }
  };

  const data = query.data ?? [];

  return (
    <>
      <div className="mb-4 flex flex-col gap-2.5 rounded-2xl border border-espresso-900/[0.08] bg-white p-3 sm:flex-row sm:items-center">
        <p className="text-xs font-semibold text-ink/50">Promo codes apply a percentage discount at checkout, optionally capped and limited by spend, dates and usage.</p>
        <div className="flex-1" />
        {canManage ? (
          <Button onClick={openCreate} size="sm"><Plus className="h-4 w-4" /> New promo code</Button>
        ) : null}
      </div>

      {query.isLoading ? (
        <TableShell><TableSkeleton rows={4} /></TableShell>
      ) : query.isError ? (
        <EmptyState icon={<XCircle />} title="Could not load promo codes" description={apiErrorMessage(query.error)} action={<Button onClick={() => void query.refetch()}>Retry</Button>} />
      ) : data.length === 0 ? (
        <EmptyState icon={<Tag />} title="No promo codes" description="Create a promotional code to offer percentage discounts at checkout." action={canManage ? <Button onClick={openCreate}><Plus className="h-4 w-4" /> New promo code</Button> : undefined} />
      ) : (
        <TableShell>
          <TableScroll>
            <table className="w-full min-w-[900px] text-left text-sm">
              <thead className="bg-espresso-50/50 text-[10px] font-bold uppercase tracking-[0.12em] text-ink/40">
                <tr>
                  <th className="px-5 py-3">Code</th>
                  <th className="px-4 py-3">Discount</th>
                  <th className="px-4 py-3">Limits</th>
                  <th className="px-4 py-3">Validity</th>
                  <th className="px-4 py-3">Usage</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-5 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-espresso-900/[0.06]">
                {data.map((promo) => (
                  <tr key={promo.id} className="align-top transition hover:bg-royal-50/40">
                    <td className="px-5 py-3.5">
                      <p className="font-mono text-sm font-extrabold text-royal-900">{promo.code}</p>
                      {promo.description ? <p className="mt-0.5 max-w-[180px] text-[11px] text-ink/45">{promo.description}</p> : null}
                    </td>
                    <td className="px-4 py-3.5">
                      <p className="font-bold text-emerald-700">{promo.discountPercent}% off</p>
                      {promo.maxDiscountAmount !== null ? <p className="text-[10px] text-ink/45">Max {formatLKR(promo.maxDiscountAmount)}</p> : null}
                    </td>
                    <td className="px-4 py-3.5 text-xs text-ink/55">
                      {promo.minSpend !== null ? <p>Min spend {formatLKR(promo.minSpend)}</p> : null}
                      {promo.usageLimit !== null ? <p>Limit {promo.usageLimit} uses</p> : null}
                      {promo.minSpend === null && promo.usageLimit === null ? '—' : null}
                    </td>
                    <td className="px-4 py-3.5 text-xs text-ink/55">
                      {promo.validFrom ? <p>From {formatDate(promo.validFrom)}</p> : <p>Starts immediately</p>}
                      {promo.validTo ? <p>Until {formatDate(promo.validTo)}</p> : <p>No expiry</p>}
                    </td>
                    <td className="px-4 py-3.5 text-xs font-semibold text-ink/60">
                      {promo.usedCount}{promo.usageLimit !== null ? ` / ${promo.usageLimit}` : ''} used
                    </td>
                    <td className="px-4 py-3.5">
                      <Badge tone={promo.active ? 'success' : 'neutral'}>{promo.active ? 'Active' : 'Inactive'}</Badge>
                    </td>
                    <td className="px-5 py-3.5">
                      {canManage ? (
                        <div className="flex items-center justify-end gap-1.5">
                          <Button variant="outline" size="xs" onClick={() => openEdit(promo)}><Pencil className="h-3.5 w-3.5" /></Button>
                          <Button variant="ghost" size="xs" onClick={() => void toggleActive(promo)}>{promo.active ? 'Pause' : 'Activate'}</Button>
                          <Button variant="ghost" size="xs" className="text-rose-700 hover:bg-rose-50" onClick={() => setDeleteTarget(promo)}><Trash2 className="h-3.5 w-3.5" /></Button>
                        </div>
                      ) : <span className="block text-right text-[10px] font-semibold text-ink/30">View only</span>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </TableScroll>
        </TableShell>
      )}

      <Dialog open={dialogOpen} onOpenChange={(open) => { if (!saving) setDialogOpen(open); }}>
        <DialogContent className="max-w-xl">
          <DialogHeader>
            <DialogTitle>{editing ? `Edit ${editing.code}` : 'New promo code'}</DialogTitle>
            <DialogDescription>Customers enter this code at checkout to receive the discount.</DialogDescription>
          </DialogHeader>
          <form onSubmit={save} className="space-y-4">
            {error ? <Alert tone="danger">{error}</Alert> : null}
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Code" htmlFor="promo-code" required hint="3–20 letters or numbers, no spaces">
                <Input id="promo-code" value={p.code} onChange={(e) => setP((s) => ({ ...s, code: e.target.value.toUpperCase() }))} className="font-mono uppercase" maxLength={20} placeholder="e.g. AVURUDU15" />
              </Field>
              <Field label="Discount %" htmlFor="promo-pct" required>
                <Input id="promo-pct" type="number" min={1} max={100} value={p.discountPercent} onChange={(e) => setP((s) => ({ ...s, discountPercent: e.target.value }))} />
              </Field>
              <Field label="Description" htmlFor="promo-desc" className="sm:col-span-2">
                <Input id="promo-desc" value={p.description} onChange={(e) => setP((s) => ({ ...s, description: e.target.value }))} maxLength={160} placeholder="Internal / customer-facing note" />
              </Field>
              <Field label="Max discount (LKR)" htmlFor="promo-max" hint="Blank = uncapped">
                <Input id="promo-max" type="number" min={0} value={p.maxDiscountAmount} onChange={(e) => setP((s) => ({ ...s, maxDiscountAmount: e.target.value }))} placeholder="e.g. 1000" />
              </Field>
              <Field label="Minimum spend (LKR)" htmlFor="promo-min" hint="Blank = no minimum">
                <Input id="promo-min" type="number" min={0} value={p.minSpend} onChange={(e) => setP((s) => ({ ...s, minSpend: e.target.value }))} placeholder="e.g. 2500" />
              </Field>
              <Field label="Usage limit" htmlFor="promo-limit" hint="Blank = unlimited">
                <Input id="promo-limit" type="number" min={1} value={p.usageLimit} onChange={(e) => setP((s) => ({ ...s, usageLimit: e.target.value }))} placeholder="e.g. 200" />
              </Field>
              <Field label="Status" htmlFor="promo-active">
                <Select id="promo-active" value={p.active ? 'true' : 'false'} onChange={(e) => setP((s) => ({ ...s, active: e.target.value === 'true' }))}>
                  <option value="true">Active</option>
                  <option value="false">Inactive</option>
                </Select>
              </Field>
              <Field label="Valid from" htmlFor="promo-from" hint="Sri Lanka time · blank = now">
                <Input id="promo-from" type="datetime-local" value={p.validFrom} onChange={(e) => setP((s) => ({ ...s, validFrom: e.target.value }))} />
              </Field>
              <Field label="Valid until" htmlFor="promo-to" hint="Blank = no expiry">
                <Input id="promo-to" type="datetime-local" value={p.validTo} onChange={(e) => setP((s) => ({ ...s, validTo: e.target.value }))} />
              </Field>
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setDialogOpen(false)} disabled={saving}>Cancel</Button>
              <Button type="submit" loading={saving}>{editing ? 'Save promo code' : 'Create promo code'}</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={!!deleteTarget}
        onOpenChange={(open) => { if (!open) setDeleteTarget(null); }}
        title={`Delete promo code ${deleteTarget?.code ?? ''}?`}
        description="Used bookings keep their applied discount, but the code can no longer be redeemed."
        confirmLabel="Delete promo code"
        loading={deleting}
        onConfirm={() => void remove()}
      />
    </>
  );
}
