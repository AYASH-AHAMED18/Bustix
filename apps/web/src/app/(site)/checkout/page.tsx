'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { z } from 'zod';
import {
  ArrowLeft,
  ArrowRight,
  BadgePercent,
  BusFront,
  CalendarDays,
  Check,
  Clock,
  CreditCard,
  Loader2,
  Lock,
  LogIn,
  ShieldCheck,
  Tag,
  Ticket,
  Timer,
  User,
  UserPlus,
  X,
} from 'lucide-react';
import { toast } from 'sonner';
import type { BookingDto, FareQuoteDto, SeatMapDto } from '@bustix/shared-types';
import { api, apiErrorMessage } from '@/lib/api';
import { guestSessionHeaders, isSyntheticEmail, setGuestBookingToken } from '@/lib/guest';
import { startPayment } from '@/lib/payment';
import { useSession } from '@/hooks/use-session';
import { useSeatSelection } from '@/stores/seat-selection-store';
import { useCountdown } from '@/lib/socket';
import { cn, formatDate, formatDuration, formatLKR, formatTime } from '@/lib/utils';
import { BusTypeBadge } from '@/components/bus/bus-bits';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Field, Input } from '@/components/ui/input';
import { GenderSelect } from '@/components/ui/gender-select';
import { Alert, EmptyState } from '@/components/ui/feedback';
import { Skeleton } from '@/components/ui/skeleton';

const PHONE_RE = /^[+0-9][0-9\s\-()]{6,19}$/;
const promoFormSchema = z.object({ code: z.string().trim().min(3, 'Enter a promo code').max(20) });
const optionalEmailSchema = z.union([z.literal(''), z.string().trim().email('Enter a valid email')]).optional();
const optionalPhoneSchema = z.union([z.literal(''), z.string().trim().regex(PHONE_RE, 'Enter a valid phone number')]).optional();
const contactSchema = z
  .object({
    contactEmail: optionalEmailSchema,
    contactPhone: optionalPhoneSchema,
  })
  .refine((v) => Boolean(v.contactEmail || v.contactPhone), {
    message: 'Provide at least an email or phone number',
    path: ['contactEmail'],
  });
const passengerSchema = z
  .object({
    fullName: z.string().trim().min(2, 'Full name is required').max(80),
    gender: z.enum(['MALE', 'FEMALE'], { errorMap: () => ({ message: 'Select a gender' }) }),
    email: optionalEmailSchema,
    phone: optionalPhoneSchema,
    nicPassport: z.string().trim().max(30).optional().or(z.literal('')),
  })
  .refine((v) => Boolean(v.email || v.phone), {
    message: 'Provide an email or phone number',
    path: ['email'],
  });

interface PassengerForm {
  seatId: string;
  seatNumber: string;
  category: string;
  price: number;
  fullName: string;
  gender: string;
  email: string;
  phone: string;
  nicPassport: string;
}

interface HoldResult {
  expiresAt: string;
  holdMinutes: number;
}

export default function CheckoutPage() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const { user, isLoading: sessionLoading } = useSession();
  const scheduleId = useSeatSelection((s) => s.scheduleId);
  const seatIds = useSeatSelection((s) => s.seatIds);
  const holdExpiresAt = useSeatSelection((s) => s.holdExpiresAt);
  const setHold = useSeatSelection((s) => s.setHold);
  const resetSelection = useSeatSelection((s) => s.reset);

  const [hydrated, setHydrated] = useState(false);
  const [promoInput, setPromoInput] = useState('');
  const [appliedPromo, setAppliedPromo] = useState<string | null>(null);
  const [promoError, setPromoError] = useState<string | null>(null);
  const [contactEmail, setContactEmail] = useState('');
  const [contactPhone, setContactPhone] = useState('');
  const [passengers, setPassengers] = useState<PassengerForm[]>([]);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [holdError, setHoldError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const initKeyRef = useRef('');
  const refreshedHoldRef = useRef(false);

  useEffect(() => {
    if (useSeatSelection.persist.hasHydrated()) {
      setHydrated(true);
      return;
    }
    const unsub = useSeatSelection.persist.onFinishHydration(() => setHydrated(true));
    return unsub;
  }, []);

  const seatKey = seatIds.join(',');

  const seatMapQuery = useQuery({
    queryKey: ['seat-map', scheduleId],
    enabled: hydrated && !!scheduleId && seatIds.length > 0,
    queryFn: () => api<SeatMapDto>(`/schedules/${scheduleId}/seats`, { headers: guestSessionHeaders() }),
    staleTime: 10_000,
  });

  const quoteKey = ['quote', scheduleId, seatKey, appliedPromo ?? ''];
  const quoteQuery = useQuery({
    queryKey: quoteKey,
    enabled: hydrated && !!scheduleId && seatIds.length > 0,
    queryFn: () => {
      const qs = new URLSearchParams({ scheduleId: scheduleId!, seatIds: seatKey });
      if (appliedPromo) qs.set('promoCode', appliedPromo);
      return api<FareQuoteDto>(`/pricing/quote?${qs.toString()}`);
    },
    staleTime: 10_000,
  });

  const countdown = useCountdown(holdExpiresAt);
  const holdActive = Boolean(holdExpiresAt && !countdown.expired);

  const selectedSeats = useMemo(() => {
    if (!seatMapQuery.data) return [];
    return seatIds
      .map((id) => seatMapQuery.data!.seats.find((s) => s.seatId === id))
      .filter((s): s is NonNullable<typeof s> => Boolean(s));
  }, [seatMapQuery.data, seatIds]);

  // Prefill contact & passenger forms when the seat data (and session, if signed in) are ready
  useEffect(() => {
    if (sessionLoading || !seatMapQuery.data || selectedSeats.length === 0) return;
    const identity = user?.id ?? 'guest';
    const key = `${scheduleId}:${seatKey}:${identity}`;
    if (initKeyRef.current === key) return;
    initKeyRef.current = key;
    const profileEmail = user && !isSyntheticEmail(user.email) ? user.email : '';
    const profilePhone = user?.phone ?? '';
    const profileGender = user && (user.gender === 'MALE' || user.gender === 'FEMALE') ? user.gender : '';
    setContactEmail(profileEmail);
    setContactPhone(profilePhone);
    setPassengers(
      selectedSeats.map((s, i) => ({
        seatId: s.seatId,
        seatNumber: s.seatNumber,
        category: s.category,
        price: s.price,
        fullName: i === 0 ? user?.fullName ?? '' : '',
        gender: i === 0 ? profileGender : '',
        email: i === 0 ? profileEmail : '',
        phone: i === 0 ? profilePhone : '',
        nicPassport: '',
      })),
    );
  }, [sessionLoading, user, seatMapQuery.data, selectedSeats, scheduleId, seatKey]);

  // Ensure a valid hold exists (re-hold when returning to checkout or after expiry)
  const refreshHold = async (silent = false) => {
    if (!scheduleId || seatIds.length === 0) return;
    try {
      const res = await api<HoldResult>('/seat-locks/hold', {
        method: 'POST',
        headers: guestSessionHeaders(),
        body: { scheduleId, seatIds },
      });
      setHold(res.expiresAt, res.holdMinutes);
      setHoldError(null);
      if (!silent) toast.success(`Seats held for ${res.holdMinutes} minutes`);
      void queryClient.invalidateQueries({ queryKey: ['seat-map', scheduleId] });
    } catch (e) {
      setHoldError(apiErrorMessage(e));
    }
  };

  useEffect(() => {
    if (!hydrated || !scheduleId || seatIds.length === 0 || sessionLoading) return;
    if (refreshedHoldRef.current) return;
    refreshedHoldRef.current = true;
    const active = holdExpiresAt ? new Date(holdExpiresAt).getTime() > Date.now() : false;
    if (!active) void refreshHold(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hydrated, scheduleId, seatIds.length, sessionLoading]);

  const removeSeat = (seatId: string) => {
    const st = useSeatSelection.getState();
    st.setSeats(st.seatIds.filter((id) => id !== seatId));
    if (st.seatIds.length <= 1) {
      setHold(null);
      router.push(scheduleId ? `/seat-selection/${scheduleId}` : '/buses');
    }
  };

  const applyPromo = async (e: React.FormEvent) => {
    e.preventDefault();
    setPromoError(null);
    const parsed = promoFormSchema.safeParse({ code: promoInput });
    if (!parsed.success) {
      setPromoError(parsed.error.issues[0]?.message ?? 'Enter a promo code');
      return;
    }
    if (!scheduleId) return;
    const code = parsed.data.code.toUpperCase();
    try {
      const qs = new URLSearchParams({ scheduleId, seatIds: seatKey, promoCode: code });
      const quote = await api<FareQuoteDto>(`/pricing/quote?${qs.toString()}`);
      if (!quote.promoCode || quote.promoDiscount <= 0) {
        setPromoError('This code is not applicable to your selection.');
        return;
      }
      queryClient.setQueryData(['quote', scheduleId, seatKey, code], quote);
      setAppliedPromo(code);
      setPromoInput(code);
      toast.success(`${code} applied — you saved ${formatLKR(quote.promoDiscount)}`);
    } catch (err) {
      setPromoError(apiErrorMessage(err));
    }
  };

  const clearPromo = () => {
    setAppliedPromo(null);
    setPromoInput('');
    setPromoError(null);
  };

  const updatePassenger = (index: number, field: keyof PassengerForm, value: string) => {
    setPassengers((prev) => prev.map((p, i) => (i === index ? { ...p, [field]: value } : p)));
    setErrors((prev) => {
      const next = { ...prev };
      delete next[`p${index}.${field}`];
      return next;
    });
  };

  const validate = () => {
    const next: Record<string, string> = {};
    const contact = contactSchema.safeParse({ contactEmail, contactPhone });
    if (!contact.success) {
      for (const issue of contact.error.issues) next[String(issue.path[0])] = issue.message;
    }
    passengers.forEach((p, i) => {
      const res = passengerSchema.safeParse(p);
      if (!res.success) {
        for (const issue of res.error.issues) next[`p${i}.${String(issue.path[0])}`] = issue.message;
      }
    });
    setErrors(next);
    return Object.keys(next).length === 0;
  };

  const payNow = async () => {
    if (!scheduleId || !holdActive) {
      toast.error('Your seat hold has expired — re-hold your seats first');
      return;
    }
    if (!validate()) {
      toast.error('Please check the highlighted fields');
      return;
    }
    setSubmitting(true);
    let booking: BookingDto | null = null;
    try {
      booking = await api<BookingDto>('/bookings', {
        method: 'POST',
        headers: guestSessionHeaders(),
        body: {
          scheduleId,
          seatIds,
          contactEmail: contactEmail.trim(),
          contactPhone: contactPhone.trim(),
          promoCode: appliedPromo ?? undefined,
          passengers: passengers.map((p) => ({
            fullName: p.fullName.trim(),
            gender: p.gender,
            email: p.email.trim(),
            phone: p.phone.trim(),
            nicPassport: p.nicPassport.trim() || undefined,
          })),
        },
      });
      if (booking.guestAccessToken) setGuestBookingToken(booking.id, booking.guestAccessToken);
      const outcome = await startPayment(booking.id);
      if (outcome.kind === 'sandbox') {
        router.push(`/checkout/sandbox/${outcome.paymentId}`);
      } else {
        const { submitPayHereForm } = await import('@/lib/payment');
        submitPayHereForm(outcome.url, outcome.fields);
      }
    } catch (err) {
      toast.error(apiErrorMessage(err));
      if (booking) {
        router.push(booking.userId ? `/my-bookings/${booking.id}` : `/booking-confirmation/${booking.id}`);
      } else {
        void seatMapQuery.refetch();
        void quoteQuery.refetch();
      }
      setSubmitting(false);
    }
  };

  if (!hydrated || sessionLoading) {
    return (
      <div className="container py-10">
        <Skeleton className="h-8 w-52" />
        <div className="mt-6 grid gap-6 lg:grid-cols-[1fr_360px]">
          <div className="space-y-4">
            <Skeleton className="h-44 w-full rounded-2xl" />
            <Skeleton className="h-64 w-full rounded-2xl" />
          </div>
          <Skeleton className="h-[420px] w-full rounded-2xl" />
        </div>
      </div>
    );
  }

  if (!scheduleId || seatIds.length === 0) {
    return (
      <div className="container py-16">
        <EmptyState
          icon={<Ticket />}
          title="You don't have seats to check out yet"
          description="Pick a trip and choose your seats in 3D — then we'll hold them while you pay."
          action={
            <Link href="/buses">
              <Button>
                Find a trip <ArrowRight className="h-4 w-4" />
              </Button>
            </Link>
          }
        />
      </div>
    );
  }

  const loading = seatMapQuery.isLoading || quoteQuery.isLoading;
  const quote = quoteQuery.data;
  const schedule = seatMapQuery.data?.schedule;
  const route = schedule?.route;
  const bus = schedule?.bus;

  return (
    <div className="bg-gradient-to-b from-royal-50/70 via-cream to-cream pb-16">
      <div className="container pt-6">
        <Link
          href={`/seat-selection/${scheduleId}`}
          className="inline-flex items-center gap-1.5 text-sm font-semibold text-ink/60 transition hover:text-royal-700"
        >
          <ArrowLeft className="h-4 w-4" /> Change seats
        </Link>
        <div className="mt-4 flex flex-wrap items-end justify-between gap-3">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-[0.2em] text-royal-700">Secure checkout</p>
            <h1 className="heading-page mt-1">Almost on board.</h1>
          </div>
          <ol className="hidden items-center gap-2 text-xs font-bold sm:flex">
            {[
              { n: 1, label: 'Seats', done: true },
              { n: 2, label: 'Details', active: true },
              { n: 3, label: 'Payment' },
            ].map((step, i) => (
              <li key={step.n} className="flex items-center gap-2">
                {i > 0 ? <span className="h-px w-6 bg-espresso-900/15" /> : null}
                <span
                  className={cn(
                    'flex h-6 w-6 items-center justify-center rounded-full text-[11px]',
                    step.done ? 'bg-emerald-500 text-white' : step.active ? 'bg-royal-700 text-white' : 'bg-espresso-100 text-ink/45',
                  )}
                >
                  {step.done ? <Check className="h-3.5 w-3.5" /> : step.n}
                </span>
                <span className={step.active || step.done ? 'text-ink' : 'text-ink/40'}>{step.label}</span>
              </li>
            ))}
          </ol>
        </div>
      </div>

      <div className="container mt-6 grid gap-6 lg:grid-cols-[minmax(0,1fr)_360px]">
        <div className="min-w-0 space-y-5">
          {holdError ? (
            <Alert tone="danger" title="We couldn't hold your seats">
              <p>{holdError}</p>
              <div className="mt-3 flex flex-wrap gap-2">
                <Button size="sm" variant="outline" onClick={() => void refreshHold()}>
                  Try holding again
                </Button>
                <Link href={`/seat-selection/${scheduleId}`}>
                  <Button size="sm" variant="ghost">
                    Pick different seats
                  </Button>
                </Link>
              </div>
            </Alert>
          ) : !holdActive ? (
            <Alert tone="warning" title="Re-holding your seats">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span>Your hold expired or is not active. Re-hold now to keep these seats.</span>
                <Button size="sm" variant="outline" onClick={() => void refreshHold()}>
                  Hold seats now
                </Button>
              </div>
            </Alert>
          ) : (
            <Alert tone="success" icon={<Timer className="h-4 w-4" />}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-semibold">
                  Your seat{seatIds.length > 1 ? 's are' : ' is'} locked and held for <span className="font-mono font-extrabold">{countdown.label}</span> while you pay.
                </span>
                <span className="text-xs opacity-75">Held automatically until the timer runs out</span>
              </div>
            </Alert>
          )}

          {loading ? (
            <>
              <Skeleton className="h-52 w-full rounded-2xl" />
              <Skeleton className="h-72 w-full rounded-2xl" />
            </>
          ) : (
            <>
              {/* passenger details */}
              <section className="rounded-2xl border border-espresso-900/10 bg-white p-5 shadow-card sm:p-6">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h2 className="text-lg font-extrabold text-ink">Passenger details</h2>
                    <p className="mt-0.5 text-sm text-ink/55">
                      {seatIds.length} passenger{seatIds.length > 1 ? 's' : ''} · details should match the ID presented at boarding.
                    </p>
                  </div>
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-royal-50 text-royal-700">
                    <User className="h-5 w-5" />
                  </span>
                </div>

                {user ? (
                  <div className="mt-5 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3">
                    <div className="flex min-w-0 items-center gap-2.5">
                      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-emerald-500 text-white">
                        <Check className="h-4 w-4" />
                      </span>
                      <div className="min-w-0">
                        <p className="text-sm font-bold text-emerald-900">Signed in as {user.fullName}</p>
                        <p className="truncate text-xs text-emerald-800/70">
                          Lead passenger details are pre-filled from your profile — edit them for this trip if needed.
                        </p>
                      </div>
                    </div>
                    <Badge tone="success">Profile auto-filled</Badge>
                  </div>
                ) : (
                  <div className="mt-5 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-royal-200 bg-royal-50/70 px-4 py-3">
                    <div className="flex min-w-0 items-start gap-2.5">
                      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-royal-700 text-white">
                        <UserPlus className="h-4 w-4" />
                      </span>
                      <div className="min-w-0">
                        <p className="text-sm font-bold text-royal-950">Checking out as guest</p>
                        <p className="mt-0.5 text-xs leading-relaxed text-ink/60">
                          No account needed — your e-ticket and updates go to the contact details below.{' '}
                          <span className="font-semibold text-royal-800">Save your booking reference to manage it later.</span>
                        </p>
                      </div>
                    </div>
                    <Link href={`/login?next=${encodeURIComponent('/checkout')}`}>
                      <Button size="sm" variant="outline">
                        <LogIn className="h-4 w-4" /> Sign in to auto-fill
                      </Button>
                    </Link>
                  </div>
                )}

                <div className="mt-5 grid gap-4 sm:grid-cols-2">
                  <Field
                    label="Contact email"
                    htmlFor="contactEmail"
                    error={errors.contactEmail}
                    hint="Email or phone — at least one required. E-ticket & updates go here."
                  >
                    <Input
                      id="contactEmail"
                      type="email"
                      value={contactEmail}
                      onChange={(e) => {
                        setContactEmail(e.target.value);
                        setErrors((p) => ({ ...p, contactEmail: '' }));
                      }}
                      placeholder="you@example.com"
                      className={errors.contactEmail ? 'border-danger ring-4 ring-danger/10' : ''}
                    />
                  </Field>
                  <Field
                    label="Contact phone"
                    htmlFor="contactPhone"
                    error={errors.contactPhone}
                    hint="Optional if email is provided. Used for SMS updates & recovery."
                  >
                    <Input
                      id="contactPhone"
                      type="tel"
                      value={contactPhone}
                      onChange={(e) => {
                        setContactPhone(e.target.value);
                        setErrors((p) => ({ ...p, contactPhone: '' }));
                      }}
                      placeholder="+94 77 123 4567"
                      className={errors.contactPhone ? 'border-danger ring-4 ring-danger/10' : ''}
                    />
                  </Field>
                </div>

                <div className="mt-6 space-y-4">
                  {passengers.map((p, i) => (
                    <div key={p.seatId} className="rounded-2xl border border-espresso-900/10 bg-espresso-50/40 p-4 sm:p-5">
                      <div className="mb-4 flex items-center justify-between gap-3">
                        <div className="flex items-center gap-2.5">
                          <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-royal-700 text-xs font-extrabold text-white">
                            {p.seatNumber}
                          </span>
                          <div>
                            <p className="text-sm font-bold text-ink">Passenger {i + 1}</p>
                            <p className="text-[11px] font-semibold text-ink/45">
                              Seat {p.seatNumber} · {p.category === 'PREMIUM' ? 'Premium' : 'Standard'} · {formatLKR(p.price)}
                            </p>
                          </div>
                        </div>
                        {i === 0 ? <Badge tone="royal">Lead passenger</Badge> : null}
                      </div>
                      <div className="grid gap-4 sm:grid-cols-2">
                        <Field label="Full name" htmlFor={`p-${i}-name`} error={errors[`p${i}.fullName`]} required className="sm:col-span-2">
                          <Input
                            id={`p-${i}-name`}
                            value={p.fullName}
                            onChange={(e) => updatePassenger(i, 'fullName', e.target.value)}
                            placeholder="As shown on your NIC / passport"
                            autoComplete={i === 0 ? 'name' : 'off'}
                            className={errors[`p${i}.fullName`] ? 'border-danger ring-4 ring-danger/10' : ''}
                          />
                        </Field>
                        <Field label="Gender" required className="sm:col-span-2">
                          <GenderSelect
                            name={`p-${i}-gender`}
                            ariaLabel={`Passenger ${i + 1} gender`}
                            value={p.gender}
                            onChange={(v) => updatePassenger(i, 'gender', v)}
                            error={errors[`p${i}.gender`]}
                          />
                        </Field>
                        <Field
                          label="Email"
                          htmlFor={`p-${i}-email`}
                          error={errors[`p${i}.email`]}
                          hint="Optional if phone is given"
                        >
                          <Input
                            id={`p-${i}-email`}
                            type="email"
                            value={p.email}
                            onChange={(e) => updatePassenger(i, 'email', e.target.value)}
                            placeholder="passenger@example.com"
                            autoComplete={i === 0 ? 'email' : 'off'}
                            className={errors[`p${i}.email`] ? 'border-danger ring-4 ring-danger/10' : ''}
                          />
                        </Field>
                        <Field
                          label="Phone"
                          htmlFor={`p-${i}-phone`}
                          error={errors[`p${i}.phone`]}
                          hint="Optional if email is given"
                        >
                          <Input
                            id={`p-${i}-phone`}
                            type="tel"
                            value={p.phone}
                            onChange={(e) => updatePassenger(i, 'phone', e.target.value)}
                            placeholder="+94 77 123 4567"
                            autoComplete={i === 0 ? 'tel' : 'off'}
                            className={errors[`p${i}.phone`] ? 'border-danger ring-4 ring-danger/10' : ''}
                          />
                        </Field>
                        <Field label="NIC / Passport" htmlFor={`p-${i}-nic`} error={errors[`p${i}.nicPassport`]} hint="Optional" className="sm:col-span-2">
                          <Input
                            id={`p-${i}-nic`}
                            value={p.nicPassport}
                            onChange={(e) => updatePassenger(i, 'nicPassport', e.target.value)}
                            placeholder="e.g. 200012345678 or N1234567"
                          />
                        </Field>
                      </div>
                    </div>
                  ))}
                </div>
              </section>

              {/* promo */}
              <section className="rounded-2xl border border-espresso-900/10 bg-white p-5 shadow-card sm:p-6">
                <div className="flex items-center gap-2.5">
                  <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-gold-50 text-gold-700">
                    <Tag className="h-4 w-4" />
                  </span>
                  <div>
                    <h2 className="text-[15px] font-extrabold text-ink">Have a promo code?</h2>
                    <p className="text-xs text-ink/50">Apply a discount before you pay.</p>
                  </div>
                </div>
                {appliedPromo ? (
                  <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3">
                    <span className="inline-flex items-center gap-2 text-sm font-bold text-emerald-800">
                      <BadgePercent className="h-4 w-4" /> {appliedPromo} applied — saving {formatLKR(quote?.promoDiscount ?? 0)}
                    </span>
                    <button type="button" onClick={clearPromo} className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-bold text-emerald-800 hover:bg-emerald-100">
                      <X className="h-3.5 w-3.5" /> Remove
                    </button>
                  </div>
                ) : (
                  <form onSubmit={applyPromo} className="mt-4 flex flex-col gap-2 sm:flex-row">
                    <Input
                      value={promoInput}
                      onChange={(e) => {
                        setPromoInput(e.target.value.toUpperCase());
                        setPromoError(null);
                      }}
                      placeholder="e.g. WELCOME10"
                      className="sm:flex-1"
                      aria-label="Promo code"
                    />
                    <Button type="submit" variant="espresso" className="sm:w-32">
                      Apply code
                    </Button>
                  </form>
                )}
                {promoError ? <p className="mt-2 text-xs font-semibold text-danger">{promoError}</p> : null}
                {!appliedPromo ? (
                  <p className="mt-2 text-[11px] text-ink/40">
                    Try <span className="font-bold text-ink/60">WELCOME10</span> for 10% off your first trip.
                  </p>
                ) : null}
              </section>
            </>
          )}
        </div>

        {/* summary */}
        <aside className="lg:sticky lg:top-24 lg:self-start">
          <div className="rounded-2xl border border-espresso-900/10 bg-white p-5 shadow-card sm:p-6">
            {schedule && route ? (
              <div className="border-b border-dashed border-espresso-900/10 pb-4">
                <div className="flex items-center justify-between gap-2">
                  <p className="label-caps">Your trip</p>
                  {bus ? <BusTypeBadge busType={bus.busType} /> : null}
                </div>
                <p className="mt-2 flex items-center gap-2 font-display text-xl font-semibold text-ink">
                  {route.origin} <ArrowRight className="h-4 w-4 text-royal-500" /> {route.destination}
                </p>
                <p className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs font-semibold text-ink/50">
                  <span className="inline-flex items-center gap-1">
                    <CalendarDays className="h-3.5 w-3.5 text-royal-600" /> {formatDate(schedule.departAt, 'weekday')}
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <Clock className="h-3.5 w-3.5 text-royal-600" /> {formatTime(schedule.departAt)} – {formatTime(schedule.arriveAt)}
                  </span>
                  <span>{formatDuration(schedule.durationMinutes)}</span>
                </p>
                <p className="mt-2 flex items-center gap-1.5 text-xs text-ink/45">
                  <BusFront className="h-3.5 w-3.5" /> {bus?.name}
                </p>
              </div>
            ) : null}

            <div className="border-b border-dashed border-espresso-900/10 py-4">
              <p className="label-caps">Seats ({selectedSeats.length})</p>
              <div className="mt-2.5 flex flex-wrap gap-1.5">
                {selectedSeats.map((s) => (
                  <span key={s.seatId} className="inline-flex items-center gap-1.5 rounded-lg border border-royal-200 bg-royal-50 px-2.5 py-1 text-xs font-extrabold text-royal-900">
                    {s.seatNumber}
                    <button type="button" onClick={() => removeSeat(s.seatId)} aria-label={`Remove seat ${s.seatNumber}`} className="text-royal-400 hover:text-rose-600">
                      <X className="h-3 w-3" />
                    </button>
                  </span>
                ))}
              </div>
            </div>

            <div className="space-y-2 py-4 text-sm">
              {loading || !quote ? (
                <div className="space-y-2.5">
                  <Skeleton className="h-4 w-full" />
                  <Skeleton className="h-4 w-5/6" />
                  <Skeleton className="h-4 w-2/3" />
                </div>
              ) : (
                <>
                  <div className="flex justify-between text-ink/60">
                    <span>Subtotal</span>
                    <span className="font-semibold text-ink">{formatLKR(quote.subtotal, { decimals: true })}</span>
                  </div>
                  {quote.discountAmount > 0 ? (
                    <div className="flex justify-between text-emerald-700">
                      <span>Route discount</span>
                      <span className="font-semibold">− {formatLKR(quote.discountAmount, { decimals: true })}</span>
                    </div>
                  ) : null}
                  {quote.surchargeAmount > 0 ? (
                    <div className="flex justify-between text-espresso-700">
                      <span>Seasonal surcharge</span>
                      <span className="font-semibold">+ {formatLKR(quote.surchargeAmount, { decimals: true })}</span>
                    </div>
                  ) : null}
                  {quote.promoDiscount > 0 ? (
                    <div className="flex justify-between text-emerald-700">
                      <span className="inline-flex items-center gap-1">
                        Promo {quote.promoCode} <BadgePercent className="h-3.5 w-3.5" />
                      </span>
                      <span className="font-semibold">− {formatLKR(quote.promoDiscount, { decimals: true })}</span>
                    </div>
                  ) : null}
                  <div className="flex justify-between text-ink/60">
                    <span>Booking fee</span>
                    <span className="font-semibold text-ink">{formatLKR(quote.bookingFee, { decimals: true })}</span>
                  </div>
                  <div className="mt-2 flex items-center justify-between border-t border-espresso-900/10 pt-3">
                    <span className="font-bold text-ink">Total payable</span>
                    <span className="font-display text-3xl font-semibold text-royal-900">{formatLKR(quote.total, { decimals: true })}</span>
                  </div>
                </>
              )}
            </div>

            {holdActive ? (
              <div className="mb-4 flex items-center justify-between rounded-xl bg-espresso-50 px-3.5 py-2.5 text-xs font-bold text-espresso-800">
                <span className="inline-flex items-center gap-1.5">
                  <Timer className="h-4 w-4 text-royal-600" /> Seats held for
                </span>
                <span className="font-mono text-sm">{countdown.label}</span>
              </div>
            ) : null}

            <Button size="lg" className="w-full" onClick={payNow} disabled={submitting || !holdActive || loading || !quote}>
              {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Lock className="h-4 w-4" />}
              {submitting ? 'Reserving your seats…' : quote ? `Pay ${formatLKR(quote.total, { decimals: true })}` : 'Pay securely'}
            </Button>
            <p className="mt-3 flex items-start gap-2 text-[11px] leading-relaxed text-ink/45">
              <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-royal-500" />
              Payments are processed securely by PayHere. Bustix never stores your card details. By paying you agree to the booking
              terms and cancellation policy.
            </p>
            <div className="mt-4 flex items-center justify-center gap-2 rounded-xl border border-espresso-900/10 bg-espresso-50/50 px-3 py-2 text-[11px] font-bold text-ink/55">
              <CreditCard className="h-4 w-4 text-royal-600" /> Visa · Mastercard · AMEX · Online Banking · eZ Cash
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
}
