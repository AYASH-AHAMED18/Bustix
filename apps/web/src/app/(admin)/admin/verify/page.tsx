'use client';

import { useRef, useState } from 'react';
import { CheckCircle2, ScanLine, ShieldAlert, ShieldCheck, XCircle } from 'lucide-react';
import { toast } from 'sonner';
import type { TicketVerificationDto } from '@bustix/shared-types';
import { api, apiErrorMessage } from '@/lib/api';
import { formatDate, formatDateTime, formatLKR, formatTime, statusLabel } from '@/lib/utils';
import { AdminPageHeader } from '@/components/admin/admin-ui';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Field, Input } from '@/components/ui/input';
import { cn } from '@/lib/utils';

interface ScanRecord {
  code: string;
  result: TicketVerificationDto | null;
  error: string | null;
  at: string;
}

export default function AdminTicketVerifyPage() {
  const [code, setCode] = useState('');
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<TicketVerificationDto | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [history, setHistory] = useState<ScanRecord[]>([]);
  const inputRef = useRef<HTMLInputElement>(null);

  const verify = async (e?: React.FormEvent) => {
    e?.preventDefault();
    const trimmed = code.trim();
    if (!trimmed) {
      toast.error('Enter or scan a ticket code');
      inputRef.current?.focus();
      return;
    }
    setLoading(true);
    setError(null);
    setResult(null);
    try {
      const res = await api<TicketVerificationDto>('/tickets/verify', {
        method: 'POST',
        body: { code: trimmed },
      });
      setResult(res);
      setHistory((h) => [{ code: trimmed, result: res, error: null, at: new Date().toISOString() }, ...h].slice(0, 8));
    } catch (err) {
      const message = apiErrorMessage(err);
      setError(message);
      setHistory((h) => [{ code: trimmed, result: null, error: message, at: new Date().toISOString() }, ...h].slice(0, 8));
    } finally {
      setLoading(false);
      setCode('');
      inputRef.current?.focus();
    }
  };

  const valid = result?.valid === true;

  return (
    <div className="mx-auto max-w-4xl">
      <AdminPageHeader
        eyebrow="Operations"
        title="Ticket verification"
        description="Scan or enter the QR code value printed on an e-ticket to validate it at boarding. Every scan is recorded."
      />

      <div className="grid gap-5 lg:grid-cols-[1fr_0.9fr]">
        <div className="rounded-2xl border border-espresso-900/[0.08] bg-white p-6 shadow-[0_14px_34px_-24px_rgba(23,18,33,0.3)]">
          <div className="flex items-center gap-3">
            <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-royal-gradient text-white shadow-lift">
              <ScanLine className="h-5 w-5" />
            </span>
            <div>
              <h2 className="font-display text-xl font-semibold text-ink">Scan a ticket</h2>
              <p className="text-xs text-ink/45">Ticket number, verification code or QR payload</p>
            </div>
          </div>

          <form onSubmit={verify} className="mt-5 space-y-3">
            <Field label="Ticket code" htmlFor="ticket-code" hint="Use a handheld QR scanner (acts as a keyboard) or type the code from the ticket">
              <Input
                ref={inputRef}
                id="ticket-code"
                value={code}
                onChange={(e) => setCode(e.target.value)}
                placeholder="e.g. BTX-TKT-… or paste QR payload"
                autoFocus
                autoComplete="off"
                spellCheck={false}
                className="h-12 font-mono text-[15px]"
              />
            </Field>
            <div className="flex flex-wrap gap-2">
              <Button type="submit" size="lg" loading={loading} className="flex-1">
                <ShieldCheck className="h-4 w-4" /> Verify ticket
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="lg"
                onClick={() => {
                  setCode('');
                  setResult(null);
                  setError(null);
                  inputRef.current?.focus();
                }}
              >
                Clear
              </Button>
            </div>
          </form>

          <div className="mt-6 rounded-2xl border-2 border-dashed border-espresso-900/10 bg-espresso-50/40 p-5 text-center">
            <p className="text-xs font-semibold leading-relaxed text-ink/45">
              Point your scanner at the customer&apos;s e-ticket QR code. The scanner types the code into the box above and presses
              Enter automatically.
            </p>
          </div>

          {result ? (
            <div
              className={cn(
                'mt-5 animate-fade-up rounded-2xl border-2 p-5',
                valid ? 'border-emerald-300 bg-emerald-50/80' : 'border-rose-300 bg-rose-50/80',
              )}
            >
              <div className="flex items-center gap-3">
                <span className={cn('flex h-11 w-11 items-center justify-center rounded-full', valid ? 'bg-emerald-500 text-white' : 'bg-rose-500 text-white')}>
                  {valid ? <CheckCircle2 className="h-6 w-6" /> : <ShieldAlert className="h-6 w-6" />}
                </span>
                <div>
                  <p className={cn('font-display text-2xl font-semibold', valid ? 'text-emerald-900' : 'text-rose-900')}>
                    {valid ? 'Valid ticket — allow boarding' : 'Invalid ticket — do not board'}
                  </p>
                  <p className={cn('text-sm font-semibold', valid ? 'text-emerald-800/80' : 'text-rose-800/80')}>
                    {valid ? 'Ticket is confirmed and paid for the correct journey.' : result.reason || 'Verification failed'}
                  </p>
                </div>
              </div>

              <div className="mt-4 grid gap-2.5 rounded-xl bg-white/80 p-4 text-sm sm:grid-cols-2">
                <Detail label="Ticket number" value={result.ticketNumber} mono />
                <Detail label="Booking" value={result.bookingReference} mono />
                <Detail label="Passengers" value={result.passengerNames.join(', ') || '—'} />
                <Detail label="Seats" value={result.seatNumbers.join(', ') || '—'} />
                <Detail label="Route" value={`${result.origin} → ${result.destination}`} />
                <Detail label="Bus" value={`${result.busName} (${result.registrationNumber})`} />
                <Detail label="Departure" value={`${formatDate(result.departAt, 'long')} · ${formatTime(result.departAt)}`} />
                <Detail label="Amount" value={formatLKR(result.totalAmount, { decimals: true })} />
                <Detail label="Booking status" value={statusLabel(result.bookingStatus)} />
                <Detail label="Payment status" value={statusLabel(result.paymentStatus)} />
                <Detail label="Verified at" value={formatDateTime(result.verifiedAt)} />
              </div>

            </div>
          ) : null}

          {error ? (
            <div className="mt-5 animate-fade-up rounded-2xl border-2 border-rose-300 bg-rose-50/80 p-5">
              <div className="flex items-center gap-3">
                <span className="flex h-11 w-11 items-center justify-center rounded-full bg-rose-500 text-white">
                  <XCircle className="h-6 w-6" />
                </span>
                <div>
                  <p className="font-display text-2xl font-semibold text-rose-900">Ticket not recognised</p>
                  <p className="text-sm font-semibold text-rose-800/80">{error}</p>
                </div>
              </div>
            </div>
          ) : null}
        </div>

        <div className="rounded-2xl border border-espresso-900/[0.08] bg-white p-5 shadow-[0_14px_34px_-24px_rgba(23,18,33,0.3)]">
          <h2 className="font-display text-lg font-semibold text-ink">Recent scans</h2>
          <p className="mt-0.5 text-xs text-ink/45">This session only</p>
          {history.length === 0 ? (
            <div className="mt-6 flex flex-col items-center justify-center rounded-xl border border-dashed border-espresso-900/10 py-10 text-center">
              <ScanLine className="h-7 w-7 text-ink/20" />
              <p className="mt-2 text-sm font-semibold text-ink/40">No scans yet</p>
              <p className="mt-1 max-w-[200px] text-xs text-ink/35">Verified tickets will be listed here for quick review.</p>
            </div>
          ) : (
            <ul className="mt-4 space-y-2.5">
              {history.map((h, i) => (
                <li key={i} className="flex items-start gap-2.5 rounded-xl border border-espresso-900/[0.07] bg-espresso-50/40 px-3.5 py-3">
                  <span className={cn('mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full', h.result?.valid ? 'bg-emerald-100 text-emerald-700' : 'bg-rose-100 text-rose-700')}>
                    {h.result?.valid ? <CheckCircle2 className="h-3.5 w-3.5" /> : <XCircle className="h-3.5 w-3.5" />}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-mono text-[11px] font-bold text-ink">{h.result?.ticketNumber ?? h.code}</p>
                    <p className="text-[11px] text-ink/50">
                      {h.result?.valid
                        ? `${h.result.bookingReference} · ${h.result.passengerNames.join(', ')}`
                        : h.error || h.result?.reason || 'Invalid'}
                    </p>
                    <p className="mt-0.5 text-[10px] text-ink/35">{formatDateTime(h.at)}</p>
                  </div>
                  {h.result ? (
                    <Badge tone={h.result.valid ? 'success' : 'danger'}>{h.result.valid ? 'Valid' : 'Invalid'}</Badge>
                  ) : (
                    <Badge tone="danger">Error</Badge>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}

function Detail({ label, value, mono }: { label: string; value: string; mono?: boolean }) {
  return (
    <div>
      <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-ink/40">{label}</p>
      <p className={cn('mt-0.5 font-semibold text-ink', mono && 'font-mono text-xs')}>{value}</p>
    </div>
  );
}
