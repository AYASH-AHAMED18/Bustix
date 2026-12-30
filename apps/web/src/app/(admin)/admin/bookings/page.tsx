'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { CalendarDays, Download, Eye, Search, Ticket, XCircle } from 'lucide-react';
import { toast } from 'sonner';
import type { BookingDto } from '@bustix/shared-types';
import { apiErrorMessage, apiPage } from '@/lib/api';
import { downloadTicketPdf } from '@/lib/payment';
import { bookingStatusTone, formatDate, formatLKR, formatTime, paymentStatusTone, statusLabel } from '@/lib/utils';
import { AdminPageHeader, FilterBar, PaginationBar, TableScroll, TableShell, TableSkeleton } from '@/components/admin/admin-ui';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/feedback';
import { Input, Select } from '@/components/ui/input';

const STATUSES = ['PENDING', 'CONFIRMED', 'CANCELLED', 'EXPIRED'];
const PAY_STATUSES = ['PENDING', 'SUCCESS', 'FAILED', 'REFUNDED', 'REFUND_PENDING', 'CANCELLED'];

export default function AdminBookingsPage() {
  const [page, setPage] = useState(1);
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('');
  const [paymentStatus, setPaymentStatus] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [downloadingId, setDownloadingId] = useState<string | null>(null);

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
    if (paymentStatus) p.set('paymentStatus', paymentStatus);
    if (dateFrom) p.set('dateFrom', dateFrom);
    if (dateTo) p.set('dateTo', dateTo);
    return p.toString();
  }, [page, search, status, paymentStatus, dateFrom, dateTo]);

  const query = useQuery({
    queryKey: ['admin-bookings', params],
    queryFn: () => apiPage<BookingDto>(`/admin/bookings?${params}`),
  });

  const items = query.data?.items ?? [];
  const meta = query.data?.meta;
  const hasFilters = !!(search || status || paymentStatus || dateFrom || dateTo);

  const download = async (bookingId: string, reference: string) => {
    setDownloadingId(bookingId);
    try {
      await downloadTicketPdf(bookingId, `bustix-${reference}.pdf`);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Unable to download ticket');
    } finally {
      setDownloadingId(null);
    }
  };

  const resetFilters = () => {
    setSearchInput('');
    setSearch('');
    setStatus('');
    setPaymentStatus('');
    setDateFrom('');
    setDateTo('');
    setPage(1);
  };

  return (
    <div>
      <AdminPageHeader
        eyebrow="Operations"
        title="Bookings"
        description="Search, inspect and manage every reservation. Cancel confirmed bookings to trigger automatic refunds and seat release."
      />

      <FilterBar>
        <div className="relative min-w-[200px] flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink/35" />
          <Input
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            placeholder="Reference, passenger, email, phone…"
            className="pl-9"
            aria-label="Search bookings"
          />
        </div>
        <Select value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }} className="sm:w-40" aria-label="Booking status">
          <option value="">All statuses</option>
          {STATUSES.map((s) => (
            <option key={s} value={s}>{statusLabel(s)}</option>
          ))}
        </Select>
        <Select value={paymentStatus} onChange={(e) => { setPaymentStatus(e.target.value); setPage(1); }} className="sm:w-44" aria-label="Payment status">
          <option value="">All payments</option>
          {PAY_STATUSES.map((s) => (
            <option key={s} value={s}>{statusLabel(s)}</option>
          ))}
        </Select>
        <div className="flex w-full items-center gap-1.5 sm:w-auto">
          <Input type="date" value={dateFrom} onChange={(e) => { setDateFrom(e.target.value); setPage(1); }} className="min-w-0 flex-1 sm:w-[140px] sm:flex-none" aria-label="From date" />
          <span className="text-xs text-ink/35">–</span>
          <Input type="date" value={dateTo} onChange={(e) => { setDateTo(e.target.value); setPage(1); }} className="min-w-0 flex-1 sm:w-[140px] sm:flex-none" aria-label="To date" />
        </div>
        {hasFilters ? (
          <Button variant="ghost" size="sm" onClick={resetFilters}>
            Clear
          </Button>
        ) : null}
      </FilterBar>

      {query.isLoading ? (
        <TableShell>
          <TableSkeleton rows={6} />
        </TableShell>
      ) : query.isError ? (
        <EmptyState
          icon={<XCircle />}
          title="Could not load bookings"
          description={apiErrorMessage(query.error)}
          action={<Button onClick={() => void query.refetch()}>Retry</Button>}
        />
      ) : items.length === 0 ? (
        <EmptyState
          icon={<Ticket />}
          title="No bookings found"
          description={hasFilters ? 'Try adjusting the filters or search term.' : 'New reservations will appear here as customers book seats.'}
          action={hasFilters ? <Button variant="outline" onClick={resetFilters}>Clear filters</Button> : undefined}
        />
      ) : (
        <>
          <TableShell>
            <TableScroll>
              <table className="w-full min-w-[980px] text-left text-sm">
                <thead className="bg-espresso-50/50 text-[10px] font-bold uppercase tracking-[0.12em] text-ink/40">
                  <tr>
                    <th className="px-5 py-3">Reference</th>
                    <th className="px-4 py-3">Customer / passengers</th>
                    <th className="px-4 py-3">Journey</th>
                    <th className="px-4 py-3">Seats</th>
                    <th className="px-4 py-3 text-right">Total</th>
                    <th className="px-4 py-3">Booking</th>
                    <th className="px-4 py-3">Payment</th>
                    <th className="px-5 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-espresso-900/[0.06]">
                  {items.map((b) => (
                    <tr key={b.id} className="align-top transition hover:bg-royal-50/40">
                      <td className="px-5 py-3.5">
                        <Link href={`/admin/bookings/${b.id}`} className="font-mono text-xs font-bold text-royal-800 hover:underline">
                          {b.reference}
                        </Link>
                        <p className="mt-1 text-[10px] text-ink/40">{formatDate(b.createdAt)}</p>
                      </td>
                      <td className="px-4 py-3.5">
                        <p className="max-w-[180px] truncate font-bold text-ink">{b.passengers[0]?.fullName ?? b.user?.fullName ?? '—'}</p>
                        <p className="max-w-[180px] truncate text-[11px] text-ink/45">{b.contactEmail}</p>
                        <p className="text-[10px] text-ink/35">{b.passengers.length} passenger{b.passengers.length === 1 ? '' : 's'}</p>
                      </td>
                      <td className="px-4 py-3.5">
                        {b.schedule?.route ? (
                          <>
                            <p className="text-xs font-bold text-ink">
                              {b.schedule.route.origin} → {b.schedule.route.destination}
                            </p>
                            <p className="mt-0.5 flex items-center gap-1 text-[11px] text-ink/50">
                              <CalendarDays className="h-3 w-3" /> {formatDate(b.schedule.departAt)} · {formatTime(b.schedule.departAt)}
                            </p>
                          </>
                        ) : (
                          <span className="text-xs text-ink/40">—</span>
                        )}
                      </td>
                      <td className="px-4 py-3.5">
                        <div className="flex flex-wrap gap-1">
                          {b.passengers.map((p) => (
                            <span key={p.id} className="rounded-md bg-royal-50 px-1.5 py-0.5 font-mono text-[10px] font-bold text-royal-800">
                              {p.seatNumber}
                            </span>
                          ))}
                        </div>
                      </td>
                      <td className="px-4 py-3.5 text-right">
                        <p className="font-bold text-ink">{formatLKR(b.totalAmount)}</p>
                        {b.promoCode ? <p className="text-[10px] font-semibold text-emerald-700">{b.promoCode}</p> : null}
                        {b.refundAmount > 0 ? <p className="text-[10px] font-semibold text-rose-600">Refund {formatLKR(b.refundAmount)}</p> : null}
                      </td>
                      <td className="px-4 py-3.5">
                        <Badge tone={bookingStatusTone(b.status)}>{statusLabel(b.status)}</Badge>
                      </td>
                      <td className="px-4 py-3.5">
                        {b.payment ? (
                          <>
                            <Badge tone={paymentStatusTone(b.payment.status)}>{statusLabel(b.payment.status)}</Badge>
                            <p className="mt-1 text-[10px] font-semibold text-ink/40">{b.payment.provider}</p>
                          </>
                        ) : (
                          <span className="text-[11px] text-ink/35">None</span>
                        )}
                      </td>
                      <td className="px-5 py-3.5">
                        <div className="flex items-center justify-end gap-1.5">
                          <Link href={`/admin/bookings/${b.id}`}>
                            <Button variant="outline" size="xs">
                              <Eye className="h-3.5 w-3.5" /> View
                            </Button>
                          </Link>
                          {b.status === 'CONFIRMED' ? (
                            <Button
                              variant="subtle"
                              size="xs"
                              onClick={() => void download(b.id, b.reference)}
                              loading={downloadingId === b.id}
                            >
                              <Download className="h-3.5 w-3.5" /> PDF
                            </Button>
                          ) : null}
                        </div>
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
    </div>
  );
}
