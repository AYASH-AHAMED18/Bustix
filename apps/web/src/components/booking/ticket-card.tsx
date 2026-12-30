'use client';

import { useState } from 'react';
import { Download, QrCode } from 'lucide-react';
import { toast } from 'sonner';
import type { BookingDto, TicketDto } from '@bustix/shared-types';
import { downloadTicketPdf } from '@/lib/payment';
import { cn, formatDate, formatDuration, formatLKR, formatTime } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';

export function TicketCard({
  booking,
  ticket,
  className,
  showDownload = true,
}: {
  booking: BookingDto;
  ticket: TicketDto | null | undefined;
  className?: string;
  showDownload?: boolean;
}) {
  const [downloading, setDownloading] = useState(false);
  const schedule = booking.schedule;
  const route = schedule?.route;
  const bus = schedule?.bus;

  const download = async () => {
    setDownloading(true);
    try {
      await downloadTicketPdf(booking.id, `bustix-${booking.reference}.pdf`);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Unable to download ticket');
    } finally {
      setDownloading(false);
    }
  };

  return (
    <div className={cn('print-plain overflow-hidden rounded-[26px] border border-espresso-900/10 bg-white shadow-lift', className)}>
      {/* header strip */}
      <div className="relative overflow-hidden bg-royal-gradient px-4 py-4 text-white sm:px-6 sm:py-5">
        <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(300px_160px_at_85%_0%,rgba(255,255,255,0.22),transparent_70%)]" />
        <div className="relative flex items-center justify-between gap-4">
          <div className="min-w-0">
            <p className="text-[10px] font-bold uppercase tracking-[0.24em] text-gold-300">Bustix e-ticket</p>
            <p className="mt-1 hyphens-auto break-all font-mono text-xs font-bold tracking-wider text-white/85 sm:text-sm">{ticket?.ticketNumber ?? '— — —'}</p>
          </div>
          <div className="min-w-0 text-right">
            <p className="text-[10px] font-bold uppercase tracking-[0.18em] text-white/50">Booking reference</p>
            <p className="hyphens-auto break-all font-mono text-base font-extrabold text-gold-300 sm:text-lg">{booking.reference}</p>
          </div>
        </div>
      </div>

      {/* journey */}
      <div className="relative px-4 pb-5 pt-6 sm:px-6 sm:pb-6 sm:pt-7">
        <div className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-start gap-2 sm:gap-4">
          <div className="min-w-0">
            <p className="break-words font-display text-[22px] font-semibold leading-tight text-ink sm:text-2xl lg:text-3xl">{route?.origin ?? '—'}</p>
            <p className="mt-1.5 text-[10.5px] font-semibold leading-snug text-ink/45 sm:text-xs">
              {formatDate(schedule?.departAt, 'weekday')} · {formatTime(schedule?.departAt)}
            </p>
          </div>
          <div className="flex min-w-0 flex-col items-center pt-1">
            <span className="whitespace-nowrap text-[9px] font-bold uppercase tracking-wide text-ink/35 sm:text-[10px] sm:tracking-wider">
              {formatDuration(schedule?.durationMinutes)}
            </span>
            <div className="relative my-1.5 h-px w-8 bg-gradient-to-r from-royal-400 to-espresso-400 xs:w-14 sm:w-24 lg:w-32">
              <span className="absolute left-1/2 top-1/2 h-2 w-2 -translate-x-1/2 -translate-y-1/2 rotate-45 bg-royal-600" />
            </div>
            <span className="max-w-[88px] truncate text-[9px] font-semibold text-ink/40 sm:max-w-[130px] sm:text-[10px]">{bus?.name ?? 'Bustix coach'}</span>
          </div>
          <div className="min-w-0 text-right">
            <p className="break-words font-display text-[22px] font-semibold leading-tight text-ink sm:text-2xl lg:text-3xl">{route?.destination ?? '—'}</p>
            <p className="mt-1.5 text-[10.5px] font-semibold leading-snug text-ink/45 sm:text-xs">Arrives {formatTime(schedule?.arriveAt)}</p>
          </div>
        </div>

        <div className="mt-5 grid grid-cols-2 gap-2.5 sm:mt-6 sm:grid-cols-4 sm:gap-3">
          {[
            { label: 'Passengers', value: String(booking.passengers.length) },
            { label: 'Seats', value: booking.passengers.map((p) => p.seatNumber).sort().join(', ') || '—' },
            { label: 'Bus', value: bus?.registrationNumber ?? '—' },
            { label: 'Paid', value: formatLKR(booking.totalAmount, { decimals: true }) },
          ].map((item) => (
            <div key={item.label} className="rounded-xl bg-espresso-50/70 px-3 py-2.5">
              <p className="text-[9px] font-bold uppercase tracking-[0.14em] text-ink/40">{item.label}</p>
              <p className="mt-0.5 break-words text-[12.5px] font-extrabold leading-snug text-ink sm:text-[13px]">{item.value}</p>
            </div>
          ))}
        </div>

        {/* tear line */}
        <div className="relative my-5 flex items-center sm:my-6">
          <span className="absolute -left-7 h-5 w-5 rounded-full border border-espresso-900/10 bg-cream sm:-left-9 sm:h-6 sm:w-6" />
          <div className="w-full border-t border-dashed border-espresso-900/15" />
          <span className="absolute -right-7 h-5 w-5 rounded-full border border-espresso-900/10 bg-cream sm:-right-9 sm:h-6 sm:w-6" />
        </div>

        <div className="flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0 flex-1">
            <p className="label-caps">Passengers</p>
            <ul className="mt-2.5 space-y-2">
              {booking.passengers.map((p) => (
                <li key={p.id} className="flex items-center justify-between gap-3 text-sm">
                  <span className="truncate font-bold text-ink">{p.fullName}</span>
                  <Badge tone="royal" className="shrink-0 font-mono">
                    {p.seatNumber}
                  </Badge>
                </li>
              ))}
            </ul>
            <p className="mt-3 text-[11px] leading-relaxed text-ink/45">
              Present this QR code at boarding along with a valid NIC or passport. Arrive at least 30 minutes before departure.
            </p>
          </div>

          <div className="flex shrink-0 flex-col items-center rounded-2xl border border-espresso-900/10 bg-white p-3 shadow-sm">
            {ticket?.qrDataUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={ticket.qrDataUrl} alt={`QR code for ticket ${ticket.ticketNumber}`} className="h-36 w-36" />
            ) : (
              <div className="flex h-36 w-36 flex-col items-center justify-center gap-2 rounded-xl bg-espresso-50 text-ink/35">
                <QrCode className="h-8 w-8" />
                <span className="text-[10px] font-bold uppercase tracking-wider">QR pending</span>
              </div>
            )}
            <p className="mt-2 text-[10px] font-bold uppercase tracking-[0.18em] text-ink/40">Scan at boarding</p>
          </div>
        </div>

        {showDownload && ticket ? (
          <Button variant="espresso" className="mt-6 w-full sm:w-auto" onClick={() => void download()} loading={downloading}>
            <Download className="h-4 w-4" /> Download PDF ticket
          </Button>
        ) : null}
      </div>
    </div>
  );
}
