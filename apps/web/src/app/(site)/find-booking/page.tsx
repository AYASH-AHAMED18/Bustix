'use client';

import { Suspense, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { ArrowRight, Mail, Phone, Search, ShieldCheck, Ticket } from 'lucide-react';
import type { BookingDto } from '@bustix/shared-types';
import { api, apiErrorMessage } from '@/lib/api';
import { guestSessionHeaders, setGuestBookingToken } from '@/lib/guest';
import { Button } from '@/components/ui/button';
import { Field, Input } from '@/components/ui/input';
import { Alert } from '@/components/ui/feedback';

const PHONE_RE = /^[+0-9][0-9\s\-()]{6,19}$/;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function FindBookingForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [reference, setReference] = useState(searchParams.get('reference') ?? '');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const next: Record<string, string> = {};
    const ref = reference.trim().toUpperCase();
    if (!ref) next.reference = 'Enter your booking reference';
    const trimmedEmail = email.trim();
    const trimmedPhone = phone.trim();
    if (!trimmedEmail && !trimmedPhone) {
      next.email = 'Enter the email or phone used at checkout';
    }
    if (trimmedEmail && !EMAIL_RE.test(trimmedEmail)) next.email = 'Enter a valid email address';
    if (trimmedPhone && !PHONE_RE.test(trimmedPhone)) next.phone = 'Enter a valid phone number';
    setErrors(next);
    if (Object.keys(next).length > 0) return;

    setLoading(true);
    try {
      const booking = await api<BookingDto>('/bookings/lookup', {
        method: 'POST',
        headers: guestSessionHeaders(),
        body: {
          reference: ref,
          email: trimmedEmail || undefined,
          phone: trimmedPhone || undefined,
        },
      });
      if (booking.guestAccessToken) {
        setGuestBookingToken(booking.id, booking.guestAccessToken);
        router.push(`/booking-confirmation/${booking.id}`);
      } else {
        router.push(`/my-bookings/${booking.id}`);
      }
    } catch (e) {
      setError(apiErrorMessage(e));
      setLoading(false);
    }
  };

  return (
    <div className="min-h-[calc(100vh-72px)] bg-gradient-to-b from-royal-50/80 via-cream to-cream pb-20">
      <div className="container max-w-lg pt-12">
        <div className="text-center">
          <span className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl bg-royal-700 text-white shadow-lift">
            <Ticket className="h-8 w-8" />
          </span>
          <p className="mt-5 text-[11px] font-bold uppercase tracking-[0.22em] text-royal-700">Guest bookings</p>
          <h1 className="heading-page mt-1">Find your booking</h1>
          <p className="mx-auto mt-2 max-w-md text-sm leading-relaxed text-ink/55">
            No account? No problem. Enter your booking reference and the email or phone number you used at checkout to pull up
            your e-ticket securely.
          </p>
        </div>

        <form onSubmit={submit} className="card-surface mt-7 space-y-5 p-6 sm:p-7" noValidate>
          {error ? <Alert tone="danger">{error}</Alert> : null}
          <Field
            label="Booking reference"
            htmlFor="reference"
            error={errors.reference}
            hint="Example: BTX-AB12CD34EF"
            required
          >
            <Input
              id="reference"
              value={reference}
              onChange={(e) => {
                setReference(e.target.value.toUpperCase());
                setErrors((p) => ({ ...p, reference: '' }));
              }}
              placeholder="BTX-XXXXXXXXXX"
              autoComplete="off"
              className={errors.reference ? 'border-danger ring-4 ring-danger/10' : ''}
            />
          </Field>

          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Email used at checkout" htmlFor="lookup-email" error={errors.email} hint="Email or phone — at least one required">
              <div className="relative">
                <Mail className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-ink/35" />
                <Input
                  id="lookup-email"
                  type="email"
                  value={email}
                  onChange={(e) => {
                    setEmail(e.target.value);
                    setErrors((p) => ({ ...p, email: '' }));
                  }}
                  placeholder="you@example.com"
                  autoComplete="email"
                  className={`pl-10 ${errors.email ? 'border-danger ring-4 ring-danger/10' : ''}`}
                />
              </div>
            </Field>
            <Field label="Phone used at checkout" htmlFor="lookup-phone" error={errors.phone} hint="Optional if email is provided">
              <div className="relative">
                <Phone className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-ink/35" />
                <Input
                  id="lookup-phone"
                  type="tel"
                  value={phone}
                  onChange={(e) => {
                    setPhone(e.target.value);
                    setErrors((p) => ({ ...p, phone: '' }));
                  }}
                  placeholder="+94 77 123 4567"
                  autoComplete="tel"
                  className={`pl-10 ${errors.phone ? 'border-danger ring-4 ring-danger/10' : ''}`}
                />
              </div>
            </Field>
          </div>

          <Button type="submit" size="lg" className="w-full" loading={loading}>
            <Search className="h-4 w-4" /> Find my booking
          </Button>

          <p className="flex items-start gap-2 text-[11px] leading-relaxed text-ink/45">
            <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-royal-500" />
            For your privacy, we only reveal a booking when the reference and the email or phone on the booking both match.
          </p>
        </form>

        <div className="mt-6 flex flex-wrap items-center justify-center gap-x-5 gap-y-2 text-sm text-ink/55">
          <Link href="/buses" className="inline-flex items-center gap-1.5 font-bold text-royal-700 hover:underline">
            Book a new trip <ArrowRight className="h-4 w-4" />
          </Link>
          <Link href="/login?next=/my-bookings" className="font-semibold hover:text-ink">
            Already registered? Sign in
          </Link>
        </div>
      </div>
    </div>
  );
}

export default function FindBookingPage() {
  return (
    <Suspense fallback={null}>
      <FindBookingForm />
    </Suspense>
  );
}
