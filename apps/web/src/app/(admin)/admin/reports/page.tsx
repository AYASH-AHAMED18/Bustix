'use client';

import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  ArrowDownToLine,
  BusFront,
  CalendarRange,
  CircleDollarSign,
  Download,
  Percent,
  Ticket,
  TrendingDown,
  Users,
  XCircle,
} from 'lucide-react';
import { toast } from 'sonner';
import type { ReportSummaryDto } from '@bustix/shared-types';
import { api, apiErrorMessage, refreshClientSession } from '@/lib/api';
import { addDaysToDateString, colomboDateString, downloadBlob, formatDate, formatLKR, formatNumber, formatTime, statusLabel } from '@/lib/utils';
import { AdminPageHeader, StatCard, TableScroll, TableShell, TableSkeleton } from '@/components/admin/admin-ui';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/feedback';
import { Input } from '@/components/ui/input';
import { paymentStatusTone } from '@/lib/utils';

type ExportType = 'bookings' | 'revenue' | 'routes' | 'buses';
type Preset = '7d' | '30d' | 'thisMonth' | 'lastMonth' | 'custom';

function presetRange(preset: Preset): { from: string; to: string } {
  const today = colomboDateString();
  if (preset === '7d') return { from: addDaysToDateString(today, -6), to: today };
  if (preset === '30d') return { from: addDaysToDateString(today, -29), to: today };
  if (preset === 'thisMonth') return { from: `${today.slice(0, 8)}01`, to: today };
  if (preset === 'lastMonth') {
    const firstThisMonth = `${today.slice(0, 8)}01`;
    const lastPrev = addDaysToDateString(firstThisMonth, -1);
    return { from: `${lastPrev.slice(0, 7)}-01`, to: lastPrev };
  }
  return { from: addDaysToDateString(today, -29), to: today };
}

function compactLKR(v: number) {
  if (v >= 1_000_000) return `Rs. ${(v / 1_000_000).toFixed(1)}M`;
  if (v >= 1_000) return `Rs. ${Math.round(v / 1_000)}K`;
  return `Rs. ${v}`;
}

export default function AdminReportsPage() {
  const [preset, setPreset] = useState<Preset>('30d');
  const initial = presetRange('30d');
  const [from, setFrom] = useState(initial.from);
  const [to, setTo] = useState(initial.to);
  const [exporting, setExporting] = useState<ExportType | null>(null);

  const params = useMemo(() => {
    const p = new URLSearchParams();
    if (from) p.set('from', from);
    if (to) p.set('to', to);
    return p.toString();
  }, [from, to]);

  const query = useQuery({
    queryKey: ['admin-report', params],
    queryFn: () => api<ReportSummaryDto>(`/admin/reports/summary?${params}`),
  });

  const d = query.data;

  const applyPreset = (p: Preset) => {
    setPreset(p);
    if (p !== 'custom') {
      const r = presetRange(p);
      setFrom(r.from);
      setTo(r.to);
    }
  };

  const exportCsv = async (type: ExportType) => {
    setExporting(type);
    try {
      const url = `/api/admin/reports/export?type=${type}${from ? `&from=${from}` : ''}${to ? `&to=${to}` : ''}`;
      let res = await fetch(url, { credentials: 'include' });
      if (res.status === 401) {
        const ok = await refreshClientSession();
        if (ok) res = await fetch(url, { credentials: 'include' });
      }
      if (!res.ok) throw new Error('Export failed — try a narrower date range');
      const blob = await res.blob();
      const disposition = res.headers.get('content-disposition') ?? '';
      const match = /filename="?([^";]+)"?/i.exec(disposition);
      downloadBlob(blob, match?.[1] ?? `${type}-report.csv`);
      toast.success(`${type.charAt(0).toUpperCase()}${type.slice(1)} report downloaded`);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Unable to export report');
    } finally {
      setExporting(null);
    }
  };

  const PRESETS: { key: Preset; label: string }[] = [
    { key: '7d', label: 'Last 7 days' },
    { key: '30d', label: 'Last 30 days' },
    { key: 'thisMonth', label: 'This month' },
    { key: 'lastMonth', label: 'Last month' },
  ];

  return (
    <div>
      <AdminPageHeader
        eyebrow="Overview"
        title="Reports & analytics"
        description="Revenue, booking and occupancy insights for a chosen period. Export detailed CSV reports for accounting and operations."
        actions={
          <>
            {(['bookings', 'revenue', 'routes', 'buses'] as ExportType[]).map((t) => (
              <Button key={t} variant="outline" size="sm" onClick={() => void exportCsv(t)} loading={exporting === t} disabled={!!exporting}>
                <Download className="h-4 w-4" /> {t.charAt(0).toUpperCase() + t.slice(1)} CSV
              </Button>
            ))}
          </>
        }
      />

      <div className="mb-5 flex flex-col gap-3 rounded-2xl border border-espresso-900/[0.08] bg-white p-4 sm:flex-row sm:flex-wrap sm:items-center">
        <span className="inline-flex items-center gap-1.5 text-xs font-bold text-ink/50">
          <CalendarRange className="h-4 w-4 text-royal-600" /> Period
        </span>
        <div className="flex flex-wrap gap-1.5">
          {PRESETS.map((p) => (
            <button
              key={p.key}
              type="button"
              onClick={() => applyPreset(p.key)}
              className={`rounded-lg px-3 py-1.5 text-xs font-bold transition ${
                preset === p.key ? 'bg-royal-700 text-white' : 'bg-espresso-50 text-ink/60 hover:bg-royal-50 hover:text-royal-800'
              }`}
            >
              {p.label}
            </button>
          ))}
        </div>
        <div className="flex w-full items-center gap-1.5 sm:ml-auto sm:w-auto">
          <Input
            type="date"
            value={from}
            onChange={(e) => { setFrom(e.target.value); setPreset('custom'); }}
            className="min-w-0 flex-1 sm:w-[145px] sm:flex-none"
            aria-label="From date"
          />
          <span className="text-xs text-ink/35">–</span>
          <Input
            type="date"
            value={to}
            onChange={(e) => { setTo(e.target.value); setPreset('custom'); }}
            className="min-w-0 flex-1 sm:w-[145px] sm:flex-none"
            aria-label="To date"
          />
        </div>
      </div>

      {query.isLoading ? (
        <div className="space-y-5">
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            {Array.from({ length: 4 }).map((_, i) => (
              <div key={i} className="h-32 animate-pulse rounded-2xl bg-white" />
            ))}
          </div>
          <TableShell><TableSkeleton rows={6} /></TableShell>
        </div>
      ) : query.isError || !d ? (
        <EmptyState
          icon={<XCircle />}
          title="Could not load report"
          description={apiErrorMessage(query.error)}
          action={<Button onClick={() => void query.refetch()}>Retry</Button>}
        />
      ) : (
        <>
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <StatCard label="Net revenue" value={compactLKR(d.totals.netRevenue)} hint={`${formatLKR(d.totals.revenue)} collected · ${formatLKR(d.totals.refunds)} refunded`} icon={<CircleDollarSign />} tone="green" />
            <StatCard label="Confirmed bookings" value={formatNumber(d.totals.confirmedBookings)} hint={`${d.totals.bookings} total · ${d.totals.cancelledBookings} cancelled`} icon={<Ticket />} tone="royal" />
            <StatCard label="Passengers" value={formatNumber(d.totals.passengers)} hint="Seats travelled in period" icon={<Users />} tone="gold" />
            <StatCard label="Avg. booking value" value={formatLKR(d.totals.averageBookingValue)} hint="Per confirmed booking" icon={<TrendingDown className="rotate-180" />} tone="brown" />
          </div>

          <div className="mt-5 grid gap-5 xl:grid-cols-[1.5fr_1fr]">
            <div className="rounded-2xl border border-espresso-900/[0.08] bg-white p-5 shadow-[0_14px_34px_-24px_rgba(23,18,33,0.3)]">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <h2 className="font-display text-lg font-semibold text-ink">Daily revenue & bookings</h2>
                  <p className="text-xs text-ink/45">{formatDate(d.range.from, 'long')} – {formatDate(d.range.to, 'long')}</p>
                </div>
              </div>
              <div className="mt-4 h-[280px]">
                {d.daily.length === 0 ? (
                  <div className="flex h-full items-center justify-center text-sm text-ink/40">No data for this period</div>
                ) : (
                  <ResponsiveContainer width="100%" height="100%">
                    <AreaChart data={d.daily} margin={{ top: 8, right: 8, left: -10, bottom: 0 }}>
                      <defs>
                        <linearGradient id="rRev" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="0%" stopColor="#7b45ab" stopOpacity={0.35} />
                          <stop offset="100%" stopColor="#7b45ab" stopOpacity={0.02} />
                        </linearGradient>
                      </defs>
                      <CartesianGrid strokeDasharray="3 3" stroke="rgba(23,18,33,0.07)" vertical={false} />
                      <XAxis dataKey="date" tickFormatter={(v: string) => formatDate(v, 'short')} tick={{ fontSize: 11, fill: 'rgba(23,18,33,0.45)' }} axisLine={false} tickLine={false} minTickGap={24} />
                      <YAxis yAxisId="rev" tickFormatter={(v: number) => compactLKR(v)} tick={{ fontSize: 11, fill: 'rgba(23,18,33,0.45)' }} axisLine={false} tickLine={false} width={58} />
                      <YAxis yAxisId="bk" orientation="right" allowDecimals={false} tick={{ fontSize: 11, fill: 'rgba(23,18,33,0.45)' }} axisLine={false} tickLine={false} width={30} />
                      <Tooltip
                        contentStyle={{ borderRadius: 14, border: '1px solid rgba(23,18,33,0.1)', fontSize: 12 }}
                        labelFormatter={(v) => formatDate(String(v), 'long')}
                        formatter={(value: number, name: string) => (name === 'revenue' ? [formatLKR(value), 'Revenue'] : [value, name])}
                      />
                      <Area yAxisId="rev" type="monotone" dataKey="revenue" stroke="#6b379d" strokeWidth={2.2} fill="url(#rRev)" />
                      <Area yAxisId="bk" type="monotone" dataKey="confirmedBookings" stroke="#c5912f" strokeWidth={2} fill="transparent" />
                    </AreaChart>
                  </ResponsiveContainer>
                )}
              </div>
            </div>

            <div className="rounded-2xl border border-espresso-900/[0.08] bg-white p-5 shadow-[0_14px_34px_-24px_rgba(23,18,33,0.3)]">
              <h2 className="font-display text-lg font-semibold text-ink">Monthly revenue</h2>
              <p className="text-xs text-ink/45">Confirmed bookings per month</p>
              <div className="mt-4 h-[280px]">
                {d.monthly.length === 0 ? (
                  <div className="flex h-full items-center justify-center text-sm text-ink/40">No monthly data</div>
                ) : (
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={d.monthly} margin={{ top: 8, right: 8, left: -10, bottom: 0 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="rgba(23,18,33,0.07)" vertical={false} />
                      <XAxis dataKey="month" tick={{ fontSize: 10, fill: 'rgba(23,18,33,0.45)' }} axisLine={false} tickLine={false} />
                      <YAxis tickFormatter={(v: number) => compactLKR(v)} tick={{ fontSize: 11, fill: 'rgba(23,18,33,0.45)' }} axisLine={false} tickLine={false} width={58} />
                      <Tooltip contentStyle={{ borderRadius: 14, border: '1px solid rgba(23,18,33,0.1)', fontSize: 12 }} formatter={(v: number) => [formatLKR(v), 'Revenue']} />
                      <Bar dataKey="revenue" fill="#7b45ab" radius={[8, 8, 0, 0]} barSize={26} />
                    </BarChart>
                  </ResponsiveContainer>
                )}
              </div>
            </div>
          </div>

          <div className="mt-5 grid gap-5 xl:grid-cols-2">
            <TableShell>
              <div className="border-b border-espresso-900/[0.07] px-5 py-4">
                <h2 className="font-display text-lg font-semibold text-ink">Route performance</h2>
                <p className="text-xs text-ink/45">Revenue and passengers by route in the selected period</p>
              </div>
              <TableScroll>
                <table className="w-full min-w-[520px] text-left text-sm">
                  <thead className="bg-espresso-50/50 text-[10px] font-bold uppercase tracking-[0.12em] text-ink/40">
                    <tr>
                      <th className="px-5 py-2.5">Route</th>
                      <th className="px-4 py-2.5 text-right">Bookings</th>
                      <th className="px-4 py-2.5 text-right">Passengers</th>
                      <th className="px-5 py-2.5 text-right">Revenue</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-espresso-900/[0.06]">
                    {d.routePopularity.map((r) => (
                      <tr key={r.routeId}>
                        <td className="px-5 py-3">
                          <p className="font-bold text-ink">{r.origin} → {r.destination}</p>
                          <p className="text-[11px] text-ink/45">{r.routeName}</p>
                        </td>
                        <td className="px-4 py-3 text-right font-semibold text-ink">{r.bookings}</td>
                        <td className="px-4 py-3 text-right text-ink/60">{r.passengers}</td>
                        <td className="px-5 py-3 text-right font-bold text-royal-900">{formatLKR(r.revenue)}</td>
                      </tr>
                    ))}
                    {d.routePopularity.length === 0 ? (
                      <tr><td colSpan={4} className="px-5 py-10 text-center text-sm text-ink/40">No route activity in this period.</td></tr>
                    ) : null}
                  </tbody>
                </table>
              </TableScroll>
            </TableShell>

            <div className="space-y-5">
              <TableShell>
                <div className="border-b border-espresso-900/[0.07] px-5 py-4">
                  <h2 className="font-display text-lg font-semibold text-ink">Payment methods & outcomes</h2>
                </div>
                <TableScroll>
                  <table className="w-full text-left text-sm">
                    <thead className="bg-espresso-50/50 text-[10px] font-bold uppercase tracking-[0.12em] text-ink/40">
                      <tr>
                        <th className="px-5 py-2.5">Provider</th>
                        <th className="px-4 py-2.5">Status</th>
                        <th className="px-4 py-2.5 text-right">Count</th>
                        <th className="px-5 py-2.5 text-right">Amount</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-espresso-900/[0.06]">
                      {d.paymentStats.map((p, i) => (
                        <tr key={i}>
                          <td className="px-5 py-3"><Badge tone={p.provider === 'PAYHERE' ? 'gold' : 'neutral'}>{p.provider}</Badge></td>
                          <td className="px-4 py-3"><Badge tone={paymentStatusTone(p.status)}>{statusLabel(p.status)}</Badge></td>
                          <td className="px-4 py-3 text-right font-semibold text-ink">{p.count}</td>
                          <td className="px-5 py-3 text-right font-bold text-ink">{formatLKR(p.amount)}</td>
                        </tr>
                      ))}
                      {d.paymentStats.length === 0 ? (
                        <tr><td colSpan={4} className="px-5 py-10 text-center text-sm text-ink/40">No payment activity in this period.</td></tr>
                      ) : null}
                    </tbody>
                  </table>
                </TableScroll>
              </TableShell>

              <div className="rounded-2xl border border-espresso-900/[0.08] bg-white p-5 shadow-[0_14px_34px_-24px_rgba(23,18,33,0.3)]">
                <div className="flex items-center justify-between">
                  <h2 className="font-display text-lg font-semibold text-ink">Fleet occupancy</h2>
                  <BusFront className="h-4 w-4 text-ink/30" />
                </div>
                <div className="mt-4 space-y-4">
                  {d.busOccupancy.map((b) => (
                    <div key={b.busId}>
                      <div className="flex items-center justify-between text-xs">
                        <span className="truncate font-bold text-ink">{b.name} <span className="font-mono text-ink/40">{b.registrationNumber}</span></span>
                        <span className="font-bold text-royal-800">{Math.round(b.occupancyRate)}%</span>
                      </div>
                      <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-espresso-900/[0.07]">
                        <div className="h-full rounded-full bg-gradient-to-r from-royal-600 to-gold-400" style={{ width: `${Math.min(100, Math.max(2, b.occupancyRate))}%` }} />
                      </div>
                      <p className="mt-1 text-[10px] font-semibold text-ink/40">{b.seatsSold} of {b.totalSeats} seats sold</p>
                    </div>
                  ))}
                  {d.busOccupancy.length === 0 ? <p className="text-sm text-ink/40">No occupancy data.</p> : null}
                </div>
              </div>
            </div>
          </div>

          <div className="mt-5 rounded-2xl border border-espresso-900/[0.08] bg-white p-5">
            <h2 className="font-display text-lg font-semibold text-ink">Weekly breakdown</h2>
            <p className="text-xs text-ink/45">Bookings and revenue per ISO week</p>
            <div className="mt-3 h-[220px]">
              {d.weekly.length === 0 ? (
                <div className="flex h-full items-center justify-center text-sm text-ink/40">No weekly data</div>
              ) : (
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={d.weekly} margin={{ top: 8, right: 8, left: -10, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="rgba(23,18,33,0.07)" vertical={false} />
                    <XAxis dataKey="week" tick={{ fontSize: 11, fill: 'rgba(23,18,33,0.45)' }} axisLine={false} tickLine={false} />
                    <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: 'rgba(23,18,33,0.45)' }} axisLine={false} tickLine={false} width={28} />
                    <Tooltip contentStyle={{ borderRadius: 14, border: '1px solid rgba(23,18,33,0.12)', fontSize: 12 }} formatter={(value: number, name: string) => [name === 'bookings' ? value : formatLKR(value), name === 'bookings' ? 'Bookings' : 'Revenue']} />
                    <Bar dataKey="bookings" fill="#7b45ab" radius={[6, 6, 0, 0]} barSize={18} />
                  </BarChart>
                </ResponsiveContainer>
              )}
            </div>
          </div>

          <div className="mt-4 flex flex-wrap items-center gap-2 text-[11px] font-semibold text-ink/40">
            <ArrowDownToLine className="h-3.5 w-3.5" /> Reports refresh when you change the date range. All times shown in Sri Lanka time
            (Asia/Colombo). Last point generated at {formatTime(new Date())} · <Percent className="h-3 w-3" /> data cached for 60 seconds.
          </div>
        </>
      )}
    </div>
  );
}
