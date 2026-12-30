'use client';

import Link from 'next/link';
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
  ArrowRight,
  BarChart3,
  BusFront,
  CalendarClock,
  CircleDollarSign,
  Clock,
  Gauge,
  MapPin,
  RefreshCw,
  Ticket,
  TrendingUp,
  Users,
  XCircle,
} from 'lucide-react';
import type { DashboardOverviewDto } from '@bustix/shared-types';
import { api, apiErrorMessage } from '@/lib/api';
import { bookingStatusTone, formatDate, formatLKR, formatNumber, formatTime, statusLabel } from '@/lib/utils';
import { AdminLoading, AdminPageHeader, StatCard, TableScroll, TableShell } from '@/components/admin/admin-ui';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/feedback';

function compactLKR(value: number) {
  if (value >= 1_000_000) return `Rs. ${(value / 1_000_000).toFixed(1)}M`;
  if (value >= 1_000) return `Rs. ${(value / 1_000).toFixed(0)}K`;
  return `Rs. ${value}`;
}

export default function AdminDashboardPage() {
  const query = useQuery({
    queryKey: ['admin-dashboard'],
    queryFn: () => api<DashboardOverviewDto>('/admin/reports/dashboard'),
    refetchInterval: 60_000,
  });

  const d = query.data;

  return (
    <div>
      <AdminPageHeader
        eyebrow="Overview"
        title="Operations dashboard"
        description="Live snapshot of bookings, revenue, fleet occupancy and upcoming departures across the Bustix network."
        actions={
          <>
            <Button variant="outline" size="sm" onClick={() => void query.refetch()} loading={query.isFetching}>
              <RefreshCw className="h-4 w-4" /> Refresh
            </Button>
            <Link href="/admin/reports">
              <Button size="sm">
                <BarChart3 className="h-4 w-4" /> Full reports
              </Button>
            </Link>
          </>
        }
      />

      {query.isLoading ? (
        <AdminLoading />
      ) : query.isError || !d ? (
        <EmptyState
          icon={<XCircle />}
          title="Unable to load dashboard"
          description={apiErrorMessage(query.error)}
          action={<Button onClick={() => void query.refetch()}>Try again</Button>}
        />
      ) : (
        <>
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <StatCard
              label="Total revenue"
              value={compactLKR(d.totalRevenue)}
              hint="From confirmed bookings"
              icon={<CircleDollarSign />}
              tone="green"
            />
            <StatCard
              label="Bookings today"
              value={formatNumber(d.todaysBookings)}
              hint={`${d.pendingBookings} pending · ${d.cancelledBookings} cancelled`}
              icon={<Ticket />}
              tone="royal"
            />
            <StatCard
              label="Seat occupancy"
              value={`${Math.round(d.occupancyRate)}%`}
              hint={`${d.availableSeatsToday} seats free today`}
              icon={<Gauge />}
              tone="gold"
            />
            <StatCard
              label="Registered customers"
              value={formatNumber(d.totalCustomers)}
              hint={`${formatNumber(d.totalPassengers)} passengers carried`}
              icon={<Users />}
              tone="brown"
            />
          </div>

          <div className="mt-4 grid gap-4 sm:grid-cols-3">
            <div className="flex items-center gap-3 rounded-2xl border border-espresso-900/[0.08] bg-white px-4 py-3">
              <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-royal-50 text-royal-700">
                <BusFront className="h-4 w-4" />
              </span>
              <div>
                <p className="text-xs font-semibold text-ink/45">Fleet</p>
                <p className="text-sm font-extrabold text-ink">
                  {d.activeBuses} <span className="font-semibold text-ink/45">of {d.totalBuses} buses active</span>
                </p>
              </div>
            </div>
            <div className="flex items-center gap-3 rounded-2xl border border-espresso-900/[0.08] bg-white px-4 py-3">
              <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-gold-50 text-gold-700">
                <MapPin className="h-4 w-4" />
              </span>
              <div>
                <p className="text-xs font-semibold text-ink/45">Network</p>
                <p className="text-sm font-extrabold text-ink">
                  {d.totalRoutes} <span className="font-semibold text-ink/45">routes · {d.activeSchedules} schedules</span>
                </p>
              </div>
            </div>
            <div className="flex items-center gap-3 rounded-2xl border border-espresso-900/[0.08] bg-white px-4 py-3">
              <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700">
                <TrendingUp className="h-4 w-4" />
              </span>
              <div>
                <p className="text-xs font-semibold text-ink/45">Avg. booking value</p>
                <p className="text-sm font-extrabold text-ink">
                  {d.totalPassengers > 0 ? formatLKR(Math.round(d.totalRevenue / Math.max(1, d.totalPassengers))) : '—'}
                  <span className="font-semibold text-ink/45"> per passenger</span>
                </p>
              </div>
            </div>
          </div>

          {/* charts */}
          <div className="mt-5 grid gap-5 xl:grid-cols-[1.45fr_1fr]">
            <div className="rounded-2xl border border-espresso-900/[0.08] bg-white p-5 shadow-[0_1px_0_rgba(23,18,33,0.03),0_14px_34px_-24px_rgba(23,18,33,0.3)]">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <h2 className="font-display text-lg font-semibold text-ink">Booking & revenue trend</h2>
                  <p className="text-xs text-ink/45">Daily performance across the recent period</p>
                </div>
                <Badge tone="royal">Last {d.bookingTrend.length} days</Badge>
              </div>
              <div className="mt-4 h-[270px] w-full">
                {d.bookingTrend.length === 0 ? (
                  <div className="flex h-full items-center justify-center text-sm text-ink/40">No trend data yet</div>
                ) : (
                  <ResponsiveContainer width="100%" height="100%">
                    <AreaChart data={d.bookingTrend} margin={{ top: 8, right: 8, left: -12, bottom: 0 }}>
                      <defs>
                        <linearGradient id="revGrad" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="0%" stopColor="#7b45ab" stopOpacity={0.35} />
                          <stop offset="100%" stopColor="#7b45ab" stopOpacity={0.02} />
                        </linearGradient>
                        <linearGradient id="bkGrad" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="0%" stopColor="#d9a441" stopOpacity={0.35} />
                          <stop offset="100%" stopColor="#d9a441" stopOpacity={0.02} />
                        </linearGradient>
                      </defs>
                      <CartesianGrid strokeDasharray="3 3" stroke="rgba(23,18,33,0.07)" vertical={false} />
                      <XAxis
                        dataKey="date"
                        tickFormatter={(v: string) => formatDate(v, 'short')}
                        tick={{ fontSize: 11, fill: 'rgba(23,18,33,0.45)' }}
                        axisLine={false}
                        tickLine={false}
                        minTickGap={24}
                      />
                      <YAxis
                        yAxisId="rev"
                        tickFormatter={(v: number) => compactLKR(v)}
                        tick={{ fontSize: 11, fill: 'rgba(23,18,33,0.45)' }}
                        axisLine={false}
                        tickLine={false}
                        width={58}
                      />
                      <YAxis yAxisId="bk" orientation="right" allowDecimals={false} tick={{ fontSize: 11, fill: 'rgba(23,18,33,0.45)' }} axisLine={false} tickLine={false} width={28} />
                      <Tooltip
                        contentStyle={{ borderRadius: 14, border: '1px solid rgba(23,18,33,0.1)', fontSize: 12 }}
                        labelFormatter={(v) => formatDate(String(v), 'long')}
                        formatter={(value: number, name: string) =>
                          name === 'revenue' ? [formatLKR(value), 'Revenue'] : [value, 'Bookings']
                        }
                      />
                      <Area yAxisId="rev" type="monotone" dataKey="revenue" stroke="#6b379d" strokeWidth={2.2} fill="url(#revGrad)" />
                      <Area yAxisId="bk" type="monotone" dataKey="bookings" stroke="#c5912f" strokeWidth={2} fill="url(#bkGrad)" />
                    </AreaChart>
                  </ResponsiveContainer>
                )}
              </div>
              <div className="mt-2 flex items-center gap-5 text-[11px] font-bold text-ink/50">
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2 w-2 rounded-full bg-royal-600" /> Revenue (LKR)
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2 w-2 rounded-full bg-gold-400" /> Bookings
                </span>
              </div>
            </div>

            <div className="rounded-2xl border border-espresso-900/[0.08] bg-white p-5 shadow-[0_1px_0_rgba(23,18,33,0.03),0_14px_34px_-24px_rgba(23,18,33,0.3)]">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <h2 className="font-display text-lg font-semibold text-ink">Popular routes</h2>
                  <p className="text-xs text-ink/45">By confirmed bookings</p>
                </div>
              </div>
              {d.popularRoutes.length === 0 ? (
                <p className="mt-8 text-center text-sm text-ink/40">No route activity yet.</p>
              ) : (
                <div className="mt-3 h-[250px] w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart
                      data={d.popularRoutes.slice(0, 6).map((r) => ({
                        name: `${r.origin} → ${r.destination}`,
                        short: r.destination,
                        bookings: r.bookings,
                      }))}
                      layout="vertical"
                      margin={{ top: 4, right: 16, left: 4, bottom: 4 }}
                    >
                      <CartesianGrid strokeDasharray="3 3" stroke="rgba(23,18,33,0.07)" horizontal={false} />
                      <XAxis type="number" allowDecimals={false} tick={{ fontSize: 11, fill: 'rgba(23,18,33,0.45)' }} axisLine={false} tickLine={false} />
                      <YAxis
                        type="category"
                        dataKey="short"
                        width={76}
                        tick={{ fontSize: 11, fill: 'rgba(23,18,33,0.6)' }}
                        axisLine={false}
                        tickLine={false}
                      />
                      <Tooltip
                        contentStyle={{ borderRadius: 14, border: '1px solid rgba(23,18,33,0.1)', fontSize: 12 }}
                        formatter={(value: number) => [value, 'Bookings']}
                      />
                      <Bar dataKey="bookings" fill="#7b45ab" radius={[0, 6, 6, 0]} barSize={16} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              )}
            </div>
          </div>

          {/* recent bookings + upcoming departures */}
          <div className="mt-5 grid gap-5 xl:grid-cols-[1.45fr_1fr]">
            <TableShell>
              <div className="flex items-center justify-between border-b border-espresso-900/[0.07] px-5 py-4">
                <div>
                  <h2 className="font-display text-lg font-semibold text-ink">Recent bookings</h2>
                  <p className="text-xs text-ink/45">Latest reservations across all channels</p>
                </div>
                <Link href="/admin/bookings" className="inline-flex items-center gap-1 text-xs font-bold text-royal-700 hover:underline">
                  View all <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              </div>
              <TableScroll>
                <table className="w-full min-w-[620px] text-left text-sm">
                  <thead className="bg-espresso-50/50 text-[10px] font-bold uppercase tracking-[0.12em] text-ink/40">
                    <tr>
                      <th className="px-5 py-2.5">Reference</th>
                      <th className="px-4 py-2.5">Passenger</th>
                      <th className="px-4 py-2.5">Journey</th>
                      <th className="px-4 py-2.5 text-right">Amount</th>
                      <th className="px-5 py-2.5">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-espresso-900/[0.06]">
                    {d.recentBookings.map((b) => (
                      <tr key={b.id} className="transition hover:bg-royal-50/40">
                        <td className="px-5 py-3">
                          <Link href={`/admin/bookings/${b.id}`} className="font-mono text-xs font-bold text-royal-800 hover:underline">
                            {b.reference}
                          </Link>
                        </td>
                        <td className="px-4 py-3">
                          <p className="font-semibold text-ink">{b.passengers[0]?.fullName ?? b.user?.fullName ?? '—'}</p>
                          <p className="text-[11px] text-ink/45">{b.passengers.length} seat{b.passengers.length === 1 ? '' : 's'}</p>
                        </td>
                        <td className="px-4 py-3 text-xs text-ink/60">
                          {b.schedule?.route ? `${b.schedule.route.origin} → ${b.schedule.route.destination}` : '—'}
                        </td>
                        <td className="px-4 py-3 text-right font-bold text-ink">{formatLKR(b.totalAmount)}</td>
                        <td className="px-5 py-3">
                          <Badge tone={bookingStatusTone(b.status)}>{statusLabel(b.status)}</Badge>
                        </td>
                      </tr>
                    ))}
                    {d.recentBookings.length === 0 ? (
                      <tr>
                        <td colSpan={5} className="px-5 py-10 text-center text-sm text-ink/40">
                          No bookings yet.
                        </td>
                      </tr>
                    ) : null}
                  </tbody>
                </table>
              </TableScroll>
            </TableShell>

            <TableShell>
              <div className="flex items-center justify-between border-b border-espresso-900/[0.07] px-5 py-4">
                <div>
                  <h2 className="font-display text-lg font-semibold text-ink">Upcoming departures</h2>
                  <p className="text-xs text-ink/45">Next scheduled trips</p>
                </div>
                <Link href="/admin/schedules" className="inline-flex items-center gap-1 text-xs font-bold text-royal-700 hover:underline">
                  Manage <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              </div>
              <ul className="divide-y divide-espresso-900/[0.06]">
                {d.upcomingDepartures.slice(0, 6).map((s) => (
                  <li key={s.id} className="flex items-center gap-3.5 px-5 py-3.5">
                    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-royal-50 text-royal-700">
                      <CalendarClock className="h-4 w-4" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-bold text-ink">
                        {s.route ? `${s.route.origin} → ${s.route.destination}` : 'Schedule'}
                      </p>
                      <p className="mt-0.5 flex items-center gap-2 text-[11px] text-ink/50">
                        <Clock className="h-3 w-3" /> {formatDate(s.departAt)} · {formatTime(s.departAt)}
                        <span className="text-ink/30">·</span>
                        {s.bus?.name ?? 'Bus'}
                      </p>
                    </div>
                    <span className="shrink-0 rounded-lg bg-espresso-50 px-2 py-1 text-[10px] font-bold text-ink/60">
                      {s.availableSeats ?? '—'}/{s.totalSeats ?? '—'} free
                    </span>
                  </li>
                ))}
                {d.upcomingDepartures.length === 0 ? (
                  <li className="px-5 py-10 text-center text-sm text-ink/40">No upcoming departures.</li>
                ) : null}
              </ul>
            </TableShell>
          </div>

          {/* bus occupancy */}
          <div className="mt-5 rounded-2xl border border-espresso-900/[0.08] bg-white p-5 shadow-[0_1px_0_rgba(23,18,33,0.03),0_14px_34px_-24px_rgba(23,18,33,0.3)]">
            <h2 className="font-display text-lg font-semibold text-ink">Fleet occupancy</h2>
            <p className="text-xs text-ink/45">Seats sold versus capacity per bus</p>
            <div className="mt-4 grid gap-x-8 gap-y-4 sm:grid-cols-2">
              {d.busOccupancy.map((b) => (
                <div key={b.busId}>
                  <div className="flex items-center justify-between gap-3 text-xs">
                    <span className="truncate font-bold text-ink">
                      {b.name} <span className="font-mono font-semibold text-ink/40">{b.registrationNumber}</span>
                    </span>
                    <span className="shrink-0 font-bold text-royal-800">{Math.round(b.occupancyRate)}%</span>
                  </div>
                  <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-espresso-900/[0.07]">
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-royal-600 to-royal-400"
                      style={{ width: `${Math.min(100, Math.max(2, b.occupancyRate))}%` }}
                    />
                  </div>
                  <p className="mt-1 text-[10px] font-semibold text-ink/40">
                    {b.seatsSold} of {b.totalSeats} seats sold
                  </p>
                </div>
              ))}
              {d.busOccupancy.length === 0 ? <p className="text-sm text-ink/40">No occupancy data.</p> : null}
            </div>
          </div>
        </>
      )}
    </div>
  );
}
