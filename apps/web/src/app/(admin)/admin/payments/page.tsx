'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckCheck, CreditCard, ExternalLink, Landmark, RotateCcw, Search, XCircle } from 'lucide-react';
import { toast } from 'sonner';
import type { PaymentDto, PaymentStatus } from '@bustix/shared-types';
import { api, apiErrorMessage, apiPage } from '@/lib/api';
import { formatDateTime, formatLKR, paymentStatusTone, statusLabel } from '@/lib/utils';
import { AdminPageHeader, ConfirmDialog, FilterBar, PaginationBar, TableScroll, TableShell, TableSkeleton } from '@/components/admin/admin-ui';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/feedback';
import { Field, Input, Select, Textarea } from '@/components/ui/input';

interface AdminPayment extends PaymentDto {
  bookingReference: string;
  bookingStatus: string;
  userName: string;
  userEmail: string;
  scheduleRoute: string;
}

const STATUSES: PaymentStatus[] = ['PENDING', 'SUCCESS', 'FAILED', 'REFUNDED', 'REFUND_PENDING', 'CANCELLED'];

export default function AdminPaymentsPage() {
  const queryClient = useQueryClient();
  const [page, setPage] = useState(1);
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('');
  const [provider, setProvider] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');

  const [refundTarget, setRefundTarget] = useState<AdminPayment | null>(null);
  const [reason, setReason] = useState('');
  const [refunding, setRefunding] = useState(false);
  const [settleTarget, setSettleTarget] = useState<AdminPayment | null>(null);
  const [settling, setSettling] = useState(false);

  useEffect(() => {
    const t = setTimeout(() => {
      setSearch(searchInput.trim());
      setPage(1);
    }, 350);
    return () => clearTimeout(t);
  }, [searchInput]);

  const params = useMemo(() => {
    const p = new URLSearchParams({ page: String(page), pageSize: '15' });
    if (search) p.set('search', search);
    if (status) p.set('status', status);
    if (provider) p.set('provider', provider);
    if (dateFrom) p.set('dateFrom', dateFrom);
    if (dateTo) p.set('dateTo', dateTo);
    return p.toString();
  }, [page, search, status, provider, dateFrom, dateTo]);

  const query = useQuery({
    queryKey: ['admin-payments', params],
    queryFn: () => apiPage<AdminPayment>(`/admin/payments?${params}`),
  });

  const items = query.data?.items ?? [];
  const meta = query.data?.meta;
  const hasFilters = !!(search || status || provider || dateFrom || dateTo);

  const resetFilters = () => {
    setSearchInput('');
    setSearch('');
    setStatus('');
    setProvider('');
    setDateFrom('');
    setDateTo('');
    setPage(1);
  };

  const afterAction = async () => {
    await queryClient.invalidateQueries({ queryKey: ['admin-payments'] });
    await queryClient.invalidateQueries({ queryKey: ['admin-bookings'] });
    await queryClient.invalidateQueries({ queryKey: ['admin-dashboard'] });
  };

  const submitRefund = async () => {
    if (!refundTarget) return;
    setRefunding(true);
    try {
      await api(`/admin/payments/${refundTarget.id}/refund`, {
        method: 'POST',
        body: { reason: reason.trim() || undefined },
      });
      toast.success(
        refundTarget.provider === 'SANDBOX'
          ? 'Refund processed immediately (sandbox)'
          : 'Refund initiated — settle it after completing the bank refund',
      );
      setRefundTarget(null);
      setReason('');
      await afterAction();
    } catch (e) {
      toast.error(apiErrorMessage(e));
    } finally {
      setRefunding(false);
    }
  };

  const submitSettle = async () => {
    if (!settleTarget) return;
    setSettling(true);
    try {
      await api(`/admin/payments/${settleTarget.id}/mark-refunded`, { method: 'POST', body: {} });
      toast.success('Refund marked as settled');
      setSettleTarget(null);
      await afterAction();
    } catch (e) {
      toast.error(apiErrorMessage(e));
    } finally {
      setSettling(false);
    }
  };

  return (
    <div>
      <AdminPageHeader
        eyebrow="Operations"
        title="Payments"
        description="Monitor transactions, issue refunds for successful payments and settle pending PayHere refunds once transferred."
      />

      <FilterBar>
        <div className="relative min-w-[200px] flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink/35" />
          <Input
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            placeholder="Booking ref, customer, email, transaction…"
            className="pl-9"
            aria-label="Search payments"
          />
        </div>
        <Select value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }} className="sm:w-44" aria-label="Payment status">
          <option value="">All statuses</option>
          {STATUSES.map((s) => (
            <option key={s} value={s}>{statusLabel(s)}</option>
          ))}
        </Select>
        <Select value={provider} onChange={(e) => { setProvider(e.target.value); setPage(1); }} className="sm:w-36" aria-label="Provider">
          <option value="">All providers</option>
          <option value="PAYHERE">PayHere</option>
          <option value="SANDBOX">Sandbox</option>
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
          title="Could not load payments"
          description={apiErrorMessage(query.error)}
          action={<Button onClick={() => void query.refetch()}>Retry</Button>}
        />
      ) : items.length === 0 ? (
        <EmptyState
          icon={<CreditCard />}
          title="No payments found"
          description={hasFilters ? 'Try adjusting your filters.' : 'Payments will show up here once customers start checking out.'}
          action={hasFilters ? <Button variant="outline" onClick={resetFilters}>Clear filters</Button> : undefined}
        />
      ) : (
        <>
          <TableShell>
            <TableScroll>
              <table className="w-full min-w-[1000px] text-left text-sm">
                <thead className="bg-espresso-50/50 text-[10px] font-bold uppercase tracking-[0.12em] text-ink/40">
                  <tr>
                    <th className="px-5 py-3">Booking</th>
                    <th className="px-4 py-3">Customer</th>
                    <th className="px-4 py-3">Route</th>
                    <th className="px-4 py-3">Provider</th>
                    <th className="px-4 py-3 text-right">Amount</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3">Created</th>
                    <th className="px-5 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-espresso-900/[0.06]">
                  {items.map((p) => (
                    <tr key={p.id} className="align-top transition hover:bg-royal-50/40">
                      <td className="px-5 py-3.5">
                        <Link href={`/admin/bookings/${p.bookingId}`} className="inline-flex items-center gap-1 font-mono text-xs font-bold text-royal-800 hover:underline">
                          {p.bookingReference} <ExternalLink className="h-3 w-3" />
                        </Link>
                        <p className="mt-0.5 text-[10px] text-ink/40">{statusLabel(p.bookingStatus)}</p>
                      </td>
                      <td className="px-4 py-3.5">
                        <p className="max-w-[160px] truncate font-semibold text-ink">{p.userName}</p>
                        <p className="max-w-[160px] truncate text-[11px] text-ink/45">{p.userEmail}</p>
                      </td>
                      <td className="px-4 py-3.5 text-xs text-ink/60">{p.scheduleRoute}</td>
                      <td className="px-4 py-3.5">
                        <Badge tone={p.provider === 'PAYHERE' ? 'gold' : 'neutral'}>{p.provider}</Badge>
                        {p.providerRef ? <p className="mt-1 max-w-[130px] truncate font-mono text-[10px] text-ink/40">{p.providerRef}</p> : null}
                      </td>
                      <td className="px-4 py-3.5 text-right">
                        <p className="font-bold text-ink">{formatLKR(p.amount, { decimals: true })}</p>
                        {p.refundedAmount > 0 ? <p className="text-[10px] font-semibold text-emerald-700">Refunded {formatLKR(p.refundedAmount)}</p> : null}
                      </td>
                      <td className="px-4 py-3.5">
                        <Badge tone={paymentStatusTone(p.status)}>{statusLabel(p.status)}</Badge>
                        {p.failureReason ? <p className="mt-1 max-w-[150px] truncate text-[10px] text-rose-600">{p.failureReason}</p> : null}
                      </td>
                      <td className="px-4 py-3.5 text-xs text-ink/50">
                        <p>{formatDateTime(p.createdAt)}</p>
                        {p.paidAt ? <p className="mt-0.5 text-[10px] text-emerald-700">Paid {formatDateTime(p.paidAt)}</p> : null}
                      </td>
                      <td className="px-5 py-3.5">
                        <div className="flex flex-col items-end gap-1.5">
                          {p.status === 'SUCCESS' ? (
                            <Button variant="outline" size="xs" onClick={() => { setRefundTarget(p); setReason(''); }}>
                              <RotateCcw className="h-3.5 w-3.5" /> Refund
                            </Button>
                          ) : null}
                          {p.status === 'REFUND_PENDING' ? (
                            <Button variant="espresso" size="xs" onClick={() => setSettleTarget(p)}>
                              <CheckCheck className="h-3.5 w-3.5" /> Mark refunded
                            </Button>
                          ) : null}
                          {p.status !== 'SUCCESS' && p.status !== 'REFUND_PENDING' ? (
                            <span className="text-[10px] font-semibold text-ink/30">No actions</span>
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

      <ConfirmDialog
        open={!!refundTarget}
        onOpenChange={(open) => { if (!open) setRefundTarget(null); }}
        title={`Refund ${refundTarget ? formatLKR(refundTarget.amount, { decimals: true }) : ''}?`}
        description={
          refundTarget ? (
            <>
              Booking <span className="font-mono font-bold text-ink">{refundTarget.bookingReference}</span> via {refundTarget.provider}.{' '}
              {refundTarget.provider === 'SANDBOX'
                ? 'Sandbox refunds settle instantly and mark the booking payment as refunded.'
                : 'A PayHere refund will be requested and left pending until you confirm the bank transfer.'}
            </>
          ) : null
        }
        confirmLabel="Issue refund"
        loading={refunding}
        onConfirm={() => void submitRefund()}
      >
        <Field label="Reason" htmlFor="refund-reason" hint="Stored in the audit log and shown on the payment record">
          <Textarea
            id="refund-reason"
            rows={2}
            maxLength={300}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="e.g. Customer requested cancellation"
          />
        </Field>
      </ConfirmDialog>

      <ConfirmDialog
        open={!!settleTarget}
        onOpenChange={(open) => { if (!open) setSettleTarget(null); }}
        title="Mark refund as settled?"
        description={
          settleTarget ? (
            <>
              Confirm you have completed the manual bank refund of{' '}
              <span className="font-bold text-ink">{formatLKR(settleTarget.amount, { decimals: true })}</span> for{' '}
              <span className="font-mono font-bold text-ink">{settleTarget.bookingReference}</span>. This finalises the payment as refunded.
            </>
          ) : null
        }
        confirmLabel="Mark as refunded"
        variant="default"
        loading={settling}
        onConfirm={() => void submitSettle()}
      >
        <div className="flex items-center gap-2 rounded-xl bg-amber-50 px-3.5 py-3 text-xs font-semibold text-amber-800">
          <Landmark className="h-4 w-4" /> Only settle after the customer has actually received the funds.
        </div>
      </ConfirmDialog>
    </div>
  );
}
