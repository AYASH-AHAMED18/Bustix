'use client';

import { useEffect, useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Archive,
  BusFront,
  Pencil,
  Plus,
  Power,
  Search,
  TriangleAlert,
  XCircle,
} from 'lucide-react';
import { toast } from 'sonner';
import type { BusDto, BusType, SeatingTemplate } from '@bustix/shared-types';
import { api, apiErrorMessage, apiPage } from '@/lib/api';
import { BUS_TYPE_LABELS, BUS_TYPE_ORDER } from '@/lib/utils';
import { isManagementRole } from '@/lib/user-utils';
import { useSession } from '@/hooks/use-session';
import { AdminPageHeader, ConfirmDialog, FilterBar, PaginationBar, TableScroll, TableShell, TableSkeleton } from '@/components/admin/admin-ui';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Alert, EmptyState } from '@/components/ui/feedback';
import { Checkbox } from '@/components/ui/controls';
import { Field, Input, Select, Textarea } from '@/components/ui/input';

interface Amenity {
  id: string;
  name: string;
  icon: string | null;
}

interface LayoutPreview {
  layout: {
    totalSeats: number;
    rows: number;
    leftSeats: number;
    rightSeats: number;
    lengthM: number;
    widthM: number;
    template: SeatingTemplate;
  };
  template: SeatingTemplate;
  diff: null | { addedSeatNumbers: string[]; removedSeatNumbers: string[]; keptSeatNumbers: string[] };
  blockers: { seatNumber: string; reason: string; count?: number }[];
  canApply: boolean;
  current: null | { totalSeats: number; template: SeatingTemplate; activeSeats: number };
}

interface BusForm {
  name: string;
  registrationNumber: string;
  busType: BusType;
  operatorName: string;
  totalSeats: string;
  seatingTemplate: SeatingTemplate | '';
  amenities: string[];
  description: string;
  status: 'ACTIVE' | 'INACTIVE';
}

const emptyForm: BusForm = {
  name: '',
  registrationNumber: '',
  busType: 'LUXURY',
  operatorName: '',
  totalSeats: '40',
  seatingTemplate: '',
  amenities: [],
  description: '',
  status: 'ACTIVE',
};

const TEMPLATE_LABELS: Record<SeatingTemplate, string> = {
  STANDARD_2_2: 'Standard 2 + 2',
  LUXURY_2_1: 'Luxury 2 + 1',
};

export default function AdminBusesPage() {
  const queryClient = useQueryClient();
  const { user } = useSession();
  const canManage = isManagementRole(user?.role);

  const [page, setPage] = useState(1);
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('');
  const [busType, setBusType] = useState('');

  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<BusDto | null>(null);
  const [form, setForm] = useState<BusForm>(emptyForm);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [preview, setPreview] = useState<LayoutPreview | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [layoutDirty, setLayoutDirty] = useState(false);

  const [statusTarget, setStatusTarget] = useState<{ bus: BusDto; next: 'ACTIVE' | 'INACTIVE' | 'ARCHIVED' } | null>(null);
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
    if (busType) p.set('busType', busType);
    return p.toString();
  }, [page, search, status, busType]);

  const query = useQuery({
    queryKey: ['admin-buses', params],
    queryFn: () => apiPage<BusDto>(`/admin/buses?${params}`),
  });

  const amenitiesQuery = useQuery({
    queryKey: ['admin-amenities'],
    queryFn: () => api<Amenity[]>('/admin/buses/amenities'),
    staleTime: 5 * 60_000,
  });

  const items = query.data?.items ?? [];
  const meta = query.data?.meta;
  const hasFilters = !!(search || status || busType);

  const openCreate = () => {
    setEditing(null);
    setForm(emptyForm);
    setFormError(null);
    setPreview(null);
    setLayoutDirty(false);
    setFormOpen(true);
  };

  const openEdit = (bus: BusDto) => {
    setEditing(bus);
    setForm({
      name: bus.name,
      registrationNumber: bus.registrationNumber,
      busType: bus.busType,
      operatorName: bus.operatorName,
      totalSeats: String(bus.totalSeats),
      seatingTemplate: bus.seatingTemplate,
      amenities: bus.amenities.map((a) => a.name),
      description: bus.description ?? '',
      status: bus.status === 'ARCHIVED' ? 'INACTIVE' : bus.status,
    });
    setFormError(null);
    setPreview(null);
    setLayoutDirty(false);
    setFormOpen(true);
  };

  const update = (patch: Partial<BusForm>, layoutChange = false) => {
    setForm((f) => ({ ...f, ...patch }));
    setPreview(null);
    if (layoutChange) setLayoutDirty(true);
  };

  const toggleAmenity = (name: string) => {
    setForm((f) => ({
      ...f,
      amenities: f.amenities.includes(name) ? f.amenities.filter((a) => a !== name) : [...f.amenities, name],
    }));
  };

  const runPreview = async () => {
    setPreviewLoading(true);
    setFormError(null);
    try {
      const res = await api<LayoutPreview>('/admin/buses/seat-layout/preview', {
        method: 'POST',
        body: {
          totalSeats: Number(form.totalSeats) || 0,
          busType: form.busType,
          seatingTemplate: form.seatingTemplate || undefined,
          busId: editing?.id,
        },
      });
      setPreview(res);
    } catch (e) {
      setFormError(apiErrorMessage(e));
    } finally {
      setPreviewLoading(false);
    }
  };

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    const seats = Number(form.totalSeats);
    if (!Number.isInteger(seats) || seats < 4 || seats > 80) {
      setFormError('Total seats must be between 4 and 80.');
      return;
    }
    if (layoutDirty && preview && !preview.canApply) {
      setFormError('Seat layout changes are blocked by existing bookings. Resolve conflicts first.');
      return;
    }
    setSaving(true);
    try {
      const payload = {
        name: form.name.trim(),
        registrationNumber: form.registrationNumber.trim().toUpperCase(),
        busType: form.busType,
        operatorName: form.operatorName.trim(),
        totalSeats: seats,
        seatingTemplate: form.seatingTemplate || undefined,
        amenities: form.amenities,
        description: form.description.trim(),
        status: form.status,
      };
      if (editing) {
        await api(`/admin/buses/${editing.id}`, { method: 'PATCH', body: payload });
        toast.success('Bus updated');
      } else {
        await api('/admin/buses', { method: 'POST', body: payload });
        toast.success('Bus created with automatic seat layout');
      }
      setFormOpen(false);
      await queryClient.invalidateQueries({ queryKey: ['admin-buses'] });
      await queryClient.invalidateQueries({ queryKey: ['admin-amenities'] });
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
      await api(`/admin/buses/${statusTarget.bus.id}/status`, {
        method: 'PATCH',
        body: {
          status: statusTarget.next,
          cancelUpcomingSchedules: statusTarget.next !== 'ACTIVE' && cancelUpcoming,
        },
      });
      toast.success(`Bus marked as ${statusTarget.next.toLowerCase()}`);
      setStatusTarget(null);
      setCancelUpcoming(false);
      await queryClient.invalidateQueries({ queryKey: ['admin-buses'] });
      await queryClient.invalidateQueries({ queryKey: ['admin-schedules'] });
      await queryClient.invalidateQueries({ queryKey: ['admin-dashboard'] });
    } catch (err) {
      toast.error(apiErrorMessage(err));
    } finally {
      setStatusSaving(false);
    }
  };

  const resetFilters = () => {
    setSearchInput('');
    setSearch('');
    setStatus('');
    setBusType('');
    setPage(1);
  };

  return (
    <div>
      <AdminPageHeader
        eyebrow="Fleet & network"
        title="Buses"
        description="Manage the fleet. Each bus gets an automatically generated 3D-ready seat layout from its capacity, type and seating template."
        actions={
          canManage ? (
            <Button onClick={openCreate}>
              <Plus className="h-4 w-4" /> Add bus
            </Button>
          ) : null
        }
      />

      <FilterBar>
        <div className="relative min-w-[200px] flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink/35" />
          <Input
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            placeholder="Name, registration, operator…"
            className="pl-9"
            aria-label="Search buses"
          />
        </div>
        <Select value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }} className="sm:w-40" aria-label="Status">
          <option value="">All statuses</option>
          <option value="ACTIVE">Active</option>
          <option value="INACTIVE">Inactive</option>
          <option value="ARCHIVED">Archived</option>
        </Select>
        <Select value={busType} onChange={(e) => { setBusType(e.target.value); setPage(1); }} className="sm:w-48" aria-label="Bus type">
          <option value="">All bus types</option>
          {BUS_TYPE_ORDER.map((t) => (
            <option key={t} value={t}>{BUS_TYPE_LABELS[t]}</option>
          ))}
        </Select>
        {hasFilters ? <Button variant="ghost" size="sm" onClick={resetFilters}>Clear</Button> : null}
      </FilterBar>

      {query.isLoading ? (
        <TableShell><TableSkeleton rows={5} /></TableShell>
      ) : query.isError ? (
        <EmptyState
          icon={<XCircle />}
          title="Could not load buses"
          description={apiErrorMessage(query.error)}
          action={<Button onClick={() => void query.refetch()}>Retry</Button>}
        />
      ) : items.length === 0 ? (
        <EmptyState
          icon={<BusFront />}
          title="No buses found"
          description={hasFilters ? 'Adjust the filters or search term.' : 'Add your first bus to start creating schedules.'}
          action={canManage && !hasFilters ? <Button onClick={openCreate}><Plus className="h-4 w-4" /> Add bus</Button> : hasFilters ? <Button variant="outline" onClick={resetFilters}>Clear filters</Button> : undefined}
        />
      ) : (
        <>
          <TableShell>
            <TableScroll>
              <table className="w-full min-w-[900px] text-left text-sm">
                <thead className="bg-espresso-50/50 text-[10px] font-bold uppercase tracking-[0.12em] text-ink/40">
                  <tr>
                    <th className="px-5 py-3">Bus</th>
                    <th className="px-4 py-3">Type</th>
                    <th className="px-4 py-3">Operator</th>
                    <th className="px-4 py-3">Capacity & layout</th>
                    <th className="px-4 py-3">Amenities</th>
                    <th className="px-4 py-3">Schedules</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-5 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-espresso-900/[0.06]">
                  {items.map((bus) => (
                    <tr key={bus.id} className="transition hover:bg-royal-50/40">
                      <td className="px-5 py-3.5">
                        <p className="font-bold text-ink">{bus.name}</p>
                        <p className="font-mono text-[11px] font-semibold text-ink/45">{bus.registrationNumber}</p>
                      </td>
                      <td className="px-4 py-3.5">
                        <Badge tone="royal">{BUS_TYPE_LABELS[bus.busType]}</Badge>
                      </td>
                      <td className="px-4 py-3.5 text-xs font-semibold text-ink/65">{bus.operatorName}</td>
                      <td className="px-4 py-3.5">
                        <p className="font-bold text-ink">{bus.activeSeats ?? bus.totalSeats} seats</p>
                        <p className="text-[11px] text-ink/45">
                          {TEMPLATE_LABELS[bus.seatingTemplate]} · {bus.seatLayout ? `${bus.seatLayout.rows} rows` : 'auto layout'}
                        </p>
                      </td>
                      <td className="px-4 py-3.5">
                        <div className="flex max-w-[180px] flex-wrap gap-1">
                          {bus.amenities.slice(0, 3).map((a) => (
                            <span key={a.id} className="rounded-md bg-espresso-50 px-1.5 py-0.5 text-[10px] font-semibold text-ink/60">
                              {a.name}
                            </span>
                          ))}
                          {bus.amenities.length > 3 ? (
                            <span className="rounded-md bg-espresso-50 px-1.5 py-0.5 text-[10px] font-bold text-ink/45">+{bus.amenities.length - 3}</span>
                          ) : null}
                          {bus.amenities.length === 0 ? <span className="text-[11px] text-ink/30">—</span> : null}
                        </div>
                      </td>
                      <td className="px-4 py-3.5 text-xs font-semibold text-ink/60">
                        {bus.upcomingSchedules ?? 0} upcoming
                      </td>
                      <td className="px-4 py-3.5">
                        <Badge tone={bus.status === 'ACTIVE' ? 'success' : bus.status === 'INACTIVE' ? 'warning' : 'neutral'}>
                          {bus.status}
                        </Badge>
                      </td>
                      <td className="px-5 py-3.5">
                        {canManage ? (
                          <div className="flex items-center justify-end gap-1.5">
                            <Button variant="outline" size="xs" onClick={() => openEdit(bus)}>
                              <Pencil className="h-3.5 w-3.5" /> Edit
                            </Button>
                            {bus.status === 'ACTIVE' ? (
                              <Button variant="ghost" size="xs" onClick={() => { setCancelUpcoming(false); setStatusTarget({ bus, next: 'INACTIVE' }); }}>
                                <Power className="h-3.5 w-3.5" /> Deactivate
                              </Button>
                            ) : bus.status === 'INACTIVE' ? (
                              <Button variant="ghost" size="xs" onClick={() => { setCancelUpcoming(false); setStatusTarget({ bus, next: 'ACTIVE' }); }}>
                                <Power className="h-3.5 w-3.5" /> Activate
                              </Button>
                            ) : null}
                            {bus.status !== 'ARCHIVED' ? (
                              <Button
                                variant="ghost"
                                size="xs"
                                className="text-rose-700 hover:bg-rose-50 hover:text-rose-800"
                                onClick={() => { setCancelUpcoming(false); setStatusTarget({ bus, next: 'ARCHIVED' }); }}
                              >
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

      {/* create / edit dialog */}
      <Dialog open={formOpen} onOpenChange={(open) => { if (!saving) setFormOpen(open); }}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle>{editing ? `Edit ${editing.name}` : 'Add a new bus'}</DialogTitle>
            <DialogDescription>
              Seat rows and 3D positions are generated automatically. Changing capacity or template recalculates the layout.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={save} className="space-y-4">
            {formError ? <Alert tone="danger">{formError}</Alert> : null}
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Bus name" htmlFor="bus-name" required>
                <Input id="bus-name" value={form.name} onChange={(e) => update({ name: e.target.value })} placeholder="e.g. Southern Star" maxLength={80} />
              </Field>
              <Field label="Registration number" htmlFor="bus-reg" required hint="Format: WP-NA-1234">
                <Input id="bus-reg" value={form.registrationNumber} onChange={(e) => update({ registrationNumber: e.target.value })} placeholder="WP-NA-1234" className="font-mono uppercase" maxLength={20} />
              </Field>
              <Field label="Bus type" htmlFor="bus-type" required>
                <Select id="bus-type" value={form.busType} onChange={(e) => update({ busType: e.target.value as BusType }, editing ? true : false)}>
                  {BUS_TYPE_ORDER.map((t) => (
                    <option key={t} value={t}>{BUS_TYPE_LABELS[t]}</option>
                  ))}
                </Select>
              </Field>
              <Field label="Operator" htmlFor="bus-operator" required>
                <Input id="bus-operator" value={form.operatorName} onChange={(e) => update({ operatorName: e.target.value })} placeholder="e.g. Bustix Express" maxLength={80} />
              </Field>
              <Field label="Total seats" htmlFor="bus-seats" required hint="4 – 80 seats">
                <Input id="bus-seats" type="number" min={4} max={80} value={form.totalSeats} onChange={(e) => update({ totalSeats: e.target.value }, editing ? true : false)} />
              </Field>
              <Field label="Seating template" htmlFor="bus-template" hint="Leave auto to match the bus type">
                <Select id="bus-template" value={form.seatingTemplate} onChange={(e) => update({ seatingTemplate: e.target.value as SeatingTemplate | '' }, editing ? true : false)}>
                  <option value="">Auto ({form.busType === 'LUXURY' || form.busType === 'AC_LUXURY' ? '2 + 1' : '2 + 2'})</option>
                  <option value="STANDARD_2_2">Standard 2 + 2</option>
                  <option value="LUXURY_2_1">Luxury 2 + 1</option>
                </Select>
              </Field>
            </div>

            {editing && layoutDirty ? (
              <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-3.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="inline-flex items-center gap-1.5 text-xs font-bold text-amber-900">
                    <TriangleAlert className="h-4 w-4" /> Capacity or template changed — preview the seat layout before saving
                  </p>
                  <Button type="button" size="xs" variant="outline" onClick={() => void runPreview()} loading={previewLoading}>
                    Preview seat changes
                  </Button>
                </div>
                {preview ? (
                  <div className="mt-3 space-y-2 text-xs">
                    <p className="font-semibold text-amber-900">
                      New layout: {preview.layout.totalSeats} seats · {preview.layout.rows} rows ({preview.layout.leftSeats} + {preview.layout.rightSeats})
                    </p>
                    {preview.diff ? (
                      <p className="text-amber-900/80">
                        Added {preview.diff.addedSeatNumbers.length} seat(s)
                        {preview.diff.addedSeatNumbers.length ? ` (${preview.diff.addedSeatNumbers.join(', ')})` : ''} · Removed {preview.diff.removedSeatNumbers.length} seat(s)
                        {preview.diff.removedSeatNumbers.length ? ` (${preview.diff.removedSeatNumbers.join(', ')})` : ''}
                      </p>
                    ) : null}
                    {preview.blockers.length > 0 ? (
                      <div className="rounded-lg bg-rose-50 px-3 py-2 text-rose-800">
                        <p className="font-bold">Blocked — {preview.blockers.length} seat(s) have active bookings or holds:</p>
                        <ul className="mt-1 list-inside list-disc">
                          {preview.blockers.slice(0, 6).map((b, i) => (
                            <li key={i}>Seat {b.seatNumber}: {b.reason}{b.count ? ` (${b.count})` : ''}</li>
                          ))}
                        </ul>
                      </div>
                    ) : (
                      <p className="font-bold text-emerald-700">No conflicts — changes can be applied safely.</p>
                    )}
                  </div>
                ) : null}
              </div>
            ) : null}

            <div>
              <p className="mb-2 text-[11px] font-bold uppercase tracking-[0.14em] text-ink/50">Amenities</p>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                {(amenitiesQuery.data ?? []).map((a) => (
                  <label key={a.id} className="flex cursor-pointer items-center gap-2 rounded-xl border border-espresso-900/10 bg-white px-3 py-2 text-xs font-semibold text-ink/70 transition hover:border-royal-300">
                    <Checkbox checked={form.amenities.includes(a.name)} onCheckedChange={() => toggleAmenity(a.name)} />
                    {a.name}
                  </label>
                ))}
                {amenitiesQuery.isLoading ? <div className="h-9 animate-pulse rounded-xl bg-espresso-900/[0.05]" /> : null}
              </div>
            </div>

            <Field label="Description" htmlFor="bus-desc">
              <Textarea id="bus-desc" rows={2} value={form.description} onChange={(e) => update({ description: e.target.value })} maxLength={1200} placeholder="Optional notes shown on the bus details page" />
            </Field>

            <Field label="Status" htmlFor="bus-status">
              <Select id="bus-status" value={form.status} onChange={(e) => update({ status: e.target.value as 'ACTIVE' | 'INACTIVE' })}>
                <option value="ACTIVE">Active</option>
                <option value="INACTIVE">Inactive</option>
              </Select>
            </Field>

            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setFormOpen(false)} disabled={saving}>
                Cancel
              </Button>
              <Button type="submit" loading={saving} disabled={!!editing && layoutDirty && !!preview && !preview.canApply}>
                {editing ? 'Save changes' : 'Create bus'}
              </Button>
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
              ? `Archive ${statusTarget.bus.name}?`
              : statusTarget.next === 'ACTIVE'
                ? `Activate ${statusTarget.bus.name}?`
                : `Deactivate ${statusTarget.bus.name}?`
            : ''
        }
        description={
          statusTarget?.next === 'ARCHIVED'
            ? 'Archived buses are hidden from new schedules and search. Existing history is preserved.'
            : statusTarget?.next === 'ACTIVE'
              ? 'The bus becomes available for new schedules immediately.'
              : 'Inactive buses cannot be assigned to new schedules. Existing schedules remain unless you cancel them below.'
        }
        confirmLabel={statusTarget?.next === 'ARCHIVED' ? 'Archive bus' : statusTarget?.next === 'ACTIVE' ? 'Activate' : 'Deactivate'}
        variant={statusTarget?.next === 'ACTIVE' ? 'default' : 'danger'}
        loading={statusSaving}
        onConfirm={() => void changeStatus()}
      >
        {statusTarget && statusTarget.next !== 'ACTIVE' ? (
          <label className="flex items-start gap-2.5 rounded-xl bg-espresso-50/70 px-3.5 py-3 text-xs font-semibold text-ink/70">
            <Checkbox checked={cancelUpcoming} onCheckedChange={(v) => setCancelUpcoming(v === true)} />
            <span>
              Also cancel {statusTarget.bus.upcomingSchedules ?? 0} upcoming schedule(s) and refund affected bookings
            </span>
          </label>
        ) : null}
      </ConfirmDialog>
    </div>
  );
}
