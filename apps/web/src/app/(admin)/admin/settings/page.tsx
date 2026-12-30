'use client';

import { useEffect, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Building2, Clock, CreditCard, Globe2, Save, Settings2, ShieldAlert, Ticket, XCircle } from 'lucide-react';
import { toast } from 'sonner';
import type { PublicSettingsDto, SettingsDto } from '@bustix/shared-types';
import { api, apiErrorMessage } from '@/lib/api';
import { formatLKR } from '@/lib/utils';
import { useSession } from '@/hooks/use-session';
import { AdminPageHeader, TableShell, TableSkeleton } from '@/components/admin/admin-ui';
import { Alert, EmptyState } from '@/components/ui/feedback';
import { Button } from '@/components/ui/button';
import { Field, Input } from '@/components/ui/input';

interface SettingsForm {
  companyName: string;
  supportEmail: string;
  supportPhone: string;
  holdMinutes: string;
  maxSeatsPerBooking: string;
  bookingFee: string;
  journeyReminderHours: string;
}

export default function AdminSettingsPage() {
  const { user } = useSession();
  const queryClient = useQueryClient();
  const canEdit = user?.role === 'SUPER_ADMIN' || user?.role === 'ADMIN';

  const query = useQuery({
    queryKey: ['admin-settings'],
    queryFn: () => api<SettingsDto>('/admin/settings'),
  });
  const publicQuery = useQuery({
    queryKey: ['public-settings'],
    queryFn: () => api<PublicSettingsDto>('/settings/public'),
    staleTime: 60_000,
  });

  const [form, setForm] = useState<SettingsForm | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (query.data) {
      const s = query.data;
      setForm({
        companyName: s.companyName,
        supportEmail: s.supportEmail,
        supportPhone: s.supportPhone,
        holdMinutes: String(s.holdMinutes),
        maxSeatsPerBooking: String(s.maxSeatsPerBooking),
        bookingFee: String(s.bookingFee),
        journeyReminderHours: String(s.journeyReminderHours),
      });
    }
  }, [query.data]);

  const update = (patch: Partial<SettingsForm>) => setForm((f) => (f ? { ...f, ...patch } : f));

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form) return;
    setError(null);
    setSaving(true);
    try {
      const updated = await api<SettingsDto>('/admin/settings', {
        method: 'PUT',
        body: {
          companyName: form.companyName.trim(),
          supportEmail: form.supportEmail.trim(),
          supportPhone: form.supportPhone.trim(),
          holdMinutes: Number(form.holdMinutes),
          maxSeatsPerBooking: Number(form.maxSeatsPerBooking),
          bookingFee: Number(form.bookingFee),
          journeyReminderHours: Number(form.journeyReminderHours),
        },
      });
      queryClient.setQueryData(['admin-settings'], updated);
      await queryClient.invalidateQueries({ queryKey: ['public-settings'] });
      toast.success('Settings saved — new bookings use the updated rules immediately');
    } catch (err) {
      setError(apiErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  const pub = publicQuery.data;

  return (
    <div className="mx-auto max-w-5xl">
      <AdminPageHeader
        eyebrow="Administration"
        title="System settings"
        description="Tune booking rules, fees and support contacts. Changes apply instantly to new bookings and customer-facing pages."
      />

      {query.isLoading ? (
        <TableShell><TableSkeleton rows={6} /></TableShell>
      ) : query.isError || !form ? (
        <EmptyState icon={<XCircle />} title="Could not load settings" description={apiErrorMessage(query.error)} action={<Button onClick={() => void query.refetch()}>Retry</Button>} />
      ) : (
        <div className="grid gap-5 lg:grid-cols-[1.4fr_0.8fr]">
          <form onSubmit={save} className="rounded-2xl border border-espresso-900/[0.08] bg-white p-6 shadow-[0_14px_34px_-24px_rgba(23,18,33,0.3)]">
            {error ? <Alert tone="danger" className="mb-4">{error}</Alert> : null}
            {!canEdit ? (
              <Alert tone="warning" className="mb-4" icon={<ShieldAlert className="h-4 w-4" />}>
                You can review settings, but only Administrators and Super Admins can change them.
              </Alert>
            ) : null}

            <div className="flex items-center gap-2.5">
              <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-royal-50 text-royal-700"><Building2 className="h-4 w-4" /></span>
              <h2 className="font-display text-xl font-semibold text-ink">Company & support</h2>
            </div>
            <div className="mt-4 grid gap-4 sm:grid-cols-2">
              <Field label="Company name" htmlFor="set-company" required className="sm:col-span-2">
                <Input id="set-company" value={form.companyName} onChange={(e) => update({ companyName: e.target.value })} disabled={!canEdit} maxLength={80} />
              </Field>
              <Field label="Support email" htmlFor="set-email" required>
                <Input id="set-email" type="email" value={form.supportEmail} onChange={(e) => update({ supportEmail: e.target.value })} disabled={!canEdit} maxLength={160} />
              </Field>
              <Field label="Support phone" htmlFor="set-phone" required>
                <Input id="set-phone" value={form.supportPhone} onChange={(e) => update({ supportPhone: e.target.value })} disabled={!canEdit} maxLength={20} placeholder="+94 11 234 5678" />
              </Field>
            </div>

            <div className="mt-7 flex items-center gap-2.5 border-t border-espresso-900/[0.07] pt-6">
              <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-gold-50 text-gold-700"><Settings2 className="h-4 w-4" /></span>
              <h2 className="font-display text-xl font-semibold text-ink">Booking rules</h2>
            </div>
            <div className="mt-4 grid gap-4 sm:grid-cols-2">
              <Field label="Seat hold duration (minutes)" htmlFor="set-hold" required hint="How long unpaid seats stay reserved at checkout (1–60)">
                <div className="relative">
                  <Clock className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-ink/35" />
                  <Input id="set-hold" type="number" min={1} max={60} value={form.holdMinutes} onChange={(e) => update({ holdMinutes: e.target.value })} disabled={!canEdit} className="pl-10" />
                </div>
              </Field>
              <Field label="Max seats per booking" htmlFor="set-maxseats" required hint="1–10 seats in one reservation">
                <div className="relative">
                  <Ticket className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-ink/35" />
                  <Input id="set-maxseats" type="number" min={1} max={10} value={form.maxSeatsPerBooking} onChange={(e) => update({ maxSeatsPerBooking: e.target.value })} disabled={!canEdit} className="pl-10" />
                </div>
              </Field>
              <Field label="Booking fee (LKR)" htmlFor="set-fee" required hint="Per-booking service fee (0–1000)">
                <div className="relative">
                  <CreditCard className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-ink/35" />
                  <Input id="set-fee" type="number" min={0} max={1000} step="1" value={form.bookingFee} onChange={(e) => update({ bookingFee: e.target.value })} disabled={!canEdit} className="pl-10" />
                </div>
              </Field>
              <Field label="Journey reminder (hours before departure)" htmlFor="set-reminder" required hint="1–72 hours">
                <div className="relative">
                  <Clock className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-ink/35" />
                  <Input id="set-reminder" type="number" min={1} max={72} value={form.journeyReminderHours} onChange={(e) => update({ journeyReminderHours: e.target.value })} disabled={!canEdit} className="pl-10" />
                </div>
              </Field>
            </div>

            {canEdit ? (
              <div className="mt-6 flex justify-end">
                <Button type="submit" loading={saving} size="lg">
                  <Save className="h-4 w-4" /> Save settings
                </Button>
              </div>
            ) : null}
          </form>

          <aside className="space-y-4">
            <div className="rounded-2xl border border-espresso-900/[0.08] bg-white p-5 shadow-[0_14px_34px_-24px_rgba(23,18,33,0.3)]">
              <div className="flex items-center gap-2">
                <Globe2 className="h-4 w-4 text-royal-600" />
                <h3 className="font-display text-lg font-semibold text-ink">Live customer-facing values</h3>
              </div>
              <p className="mt-1 text-xs text-ink/45">Served publicly via <code className="rounded bg-espresso-50 px-1 py-0.5 text-[10px]">/settings/public</code></p>
              {pub ? (
                <dl className="mt-4 space-y-2.5 text-sm">
                  <Row label="Company" value={pub.companyName} />
                  <Row label="Currency" value={pub.currency} />
                  <Row label="Hold window" value={`${pub.holdMinutes} minutes`} />
                  <Row label="Max seats" value={`${pub.maxSeatsPerBooking} per booking`} />
                  <Row label="Booking fee" value={formatLKR(pub.bookingFee, { decimals: true })} />
                  <Row label="Payment provider" value={pub.paymentProvider} />
                  <Row label="Payment mode" value={pub.paymentMode === 'live' ? 'Live' : 'Sandbox'} />
                </dl>
              ) : (
                <div className="mt-4 h-40 animate-pulse rounded-xl bg-espresso-900/[0.05]" />
              )}
            </div>

            <div className="rounded-2xl border border-espresso-900/[0.08] bg-white p-5 text-xs leading-relaxed text-ink/55">
              <h3 className="font-display text-base font-semibold text-ink">How these values are used</h3>
              <ul className="mt-2.5 list-inside list-disc space-y-1.5">
                <li>The hold window sets both the countdown on checkout and when expired PENDING bookings are auto-released.</li>
                <li>The booking fee is added once per booking on top of seat fares, discounts and promo savings.</li>
                <li>Journey reminders power scheduled email notifications before departure.</li>
                <li>Payment provider and mode come from server environment configuration.</li>
              </ul>
            </div>
          </aside>
        </div>
      )}
    </div>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-center justify-between gap-3">
      <dt className="text-ink/45">{label}</dt>
      <dd className="font-bold text-ink">{value}</dd>
    </div>
  );
}
