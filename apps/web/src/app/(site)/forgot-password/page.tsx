'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { ArrowRight, Mail, MailCheck } from 'lucide-react';
import { forgotPasswordSchema, type ForgotPasswordInput } from '@bustix/validation';
import { api, apiErrorMessage } from '@/lib/api';
import { AuthShell } from '@/components/auth/auth-shell';
import { Button } from '@/components/ui/button';
import { Field, Input } from '@/components/ui/input';
import { Alert } from '@/components/ui/feedback';

interface ForgotResponse {
  sent: boolean;
  devResetToken?: string;
}

export default function ForgotPasswordPage() {
  const [sent, setSent] = useState<ForgotResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<ForgotPasswordInput>({ resolver: zodResolver(forgotPasswordSchema), defaultValues: { email: '' } });

  async function onSubmit(values: ForgotPasswordInput) {
    setError(null);
    try {
      const res = await api<ForgotResponse>('/auth/forgot-password', { method: 'POST', body: values, skipRefresh: true });
      setSent(res);
    } catch (e) {
      setError(apiErrorMessage(e));
    }
  }

  return (
    <AuthShell
      title="Reset your password"
      subtitle="Enter the email linked to your Bustix account and we'll send you a secure reset link."
      footer={
        <>
          Remembered it?{' '}
          <Link href="/login" className="font-bold text-royal-700 hover:underline">
            Back to sign in
          </Link>
        </>
      }
    >
      {sent ? (
        <div className="space-y-4">
          <Alert tone="success" title="Check your inbox" icon={<MailCheck className="h-4 w-4" />}>
            If an account exists for that email, a reset link is on its way. The link expires in 30 minutes.
          </Alert>
          {sent.devResetToken ? (
            <div className="rounded-2xl border border-dashed border-royal-300 bg-royal-50/60 p-4">
              <p className="text-[11px] font-bold uppercase tracking-wider text-royal-700">Development mode</p>
              <p className="mt-1 text-xs leading-relaxed text-ink/60">
                Email delivery is disabled locally, so use your one-time reset link directly.
              </p>
              <Link href={`/reset-password?token=${encodeURIComponent(sent.devResetToken)}`} className="mt-3 inline-block">
                <Button size="sm" variant="espresso">
                  Open reset link <ArrowRight className="h-3.5 w-3.5" />
                </Button>
              </Link>
            </div>
          ) : null}
        </div>
      ) : (
        <form onSubmit={handleSubmit(onSubmit)} className="space-y-5" noValidate>
          {error ? <Alert tone="danger">{error}</Alert> : null}
          <Field label="Email address" htmlFor="email" error={errors.email?.message} required>
            <div className="relative">
              <Mail className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-ink/35" />
              <Input id="email" type="email" autoComplete="email" placeholder="you@example.com" className="pl-10" {...register('email')} />
            </div>
          </Field>
          <Button type="submit" size="lg" className="w-full" loading={isSubmitting}>
            Send reset link
          </Button>
        </form>
      )}
    </AuthShell>
  );
}
