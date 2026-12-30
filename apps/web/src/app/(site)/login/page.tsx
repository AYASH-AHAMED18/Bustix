'use client';

import { Suspense, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useQueryClient } from '@tanstack/react-query';
import { Eye, EyeOff, Lock, Mail, Phone, ShieldCheck } from 'lucide-react';
import { toast } from 'sonner';
import { loginSchema, type LoginInput } from '@bustix/validation';
import type { AuthResponseDto } from '@bustix/shared-types';
import { api, apiErrorMessage } from '@/lib/api';
import { AuthShell } from '@/components/auth/auth-shell';
import { Button } from '@/components/ui/button';
import { Field, Input } from '@/components/ui/input';
import { Alert } from '@/components/ui/feedback';

const DEMOS = [
  { label: 'Customer demo', email: 'customer@bustix.lk', password: 'Customer@12345', tone: 'bg-royal-50 text-royal-800 hover:bg-royal-100' },
  { label: 'Admin demo', email: 'admin@bustix.lk', password: 'Admin@12345', tone: 'bg-espresso-50 text-espresso-800 hover:bg-espresso-100' },
];

function LoginForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const queryClient = useQueryClient();
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const nextParam = searchParams.get('next');

  const {
    register,
    handleSubmit,
    setValue,
    formState: { errors, isSubmitting },
  } = useForm<LoginInput>({ resolver: zodResolver(loginSchema), defaultValues: { email: '', phone: '', password: '' } });

  async function onSubmit(values: LoginInput) {
    setError(null);
    try {
      const res = await api<AuthResponseDto>('/auth/login', { method: 'POST', body: values, skipRefresh: true });
      await queryClient.invalidateQueries({ queryKey: ['session'] });
      toast.success(`Welcome back, ${res.user.fullName.split(' ')[0]}!`);
      const safeNext = nextParam && nextParam.startsWith('/') && !nextParam.startsWith('//') ? nextParam : null;
      const isStaff = ['SUPER_ADMIN', 'ADMIN', 'MANAGER', 'BOOKING_STAFF'].includes(res.user.role);
      router.replace(safeNext ?? (isStaff ? '/admin' : '/'));
      router.refresh();
    } catch (e) {
      setError(apiErrorMessage(e));
    }
  }

  return (
    <AuthShell
      title="Welcome back"
      subtitle="Sign in to manage your trips, pay for held seats and access your e-tickets."
      footer={
        <>
          New to Bustix?{' '}
          <Link href={`/register${nextParam ? `?next=${encodeURIComponent(nextParam)}` : ''}`} className="font-bold text-royal-700 hover:underline">
            Create an account
          </Link>
        </>
      }
    >
      <div className="mb-6 rounded-2xl border border-espresso-900/10 bg-white p-4 shadow-card">
        <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-ink/45">
          <ShieldCheck className="h-3.5 w-3.5 text-royal-600" /> Try the demo accounts
        </div>
        <div className="mt-3 grid grid-cols-2 gap-2">
          {DEMOS.map((d) => (
            <button
              key={d.email}
              type="button"
              onClick={() => {
                setValue('email', d.email, { shouldValidate: true });
                setValue('password', d.password, { shouldValidate: true });
              }}
              className={`rounded-xl px-3 py-2.5 text-left text-xs font-bold transition ${d.tone}`}
            >
              {d.label}
              <span className="mt-0.5 block truncate text-[10px] font-medium opacity-60">{d.email}</span>
            </button>
          ))}
        </div>
      </div>

      <form onSubmit={handleSubmit(onSubmit)} className="space-y-5" noValidate>
        {error ? <Alert tone="danger">{error}</Alert> : null}

        <Field label="Email address" htmlFor="email" error={errors.email?.message}>
          <div className="relative">
            <Mail className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-ink/35" />
            <Input id="email" type="email" autoComplete="email" placeholder="you@example.com" className="pl-10" {...register('email')} />
          </div>
        </Field>

        <Field label="Phone" htmlFor="phone" error={errors.phone?.message} hint="Optional · sign in with phone if email is empty">
          <div className="relative">
            <Phone className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-ink/35" />
            <Input id="phone" type="tel" autoComplete="tel" placeholder="+94 77 123 4567" className="pl-10" {...register('phone')} />
          </div>
        </Field>

        <Field label="Password" htmlFor="password" error={errors.password?.message} required>
          <div className="relative">
            <Lock className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-ink/35" />
            <Input
              id="password"
              type={showPassword ? 'text' : 'password'}
              autoComplete="current-password"
              placeholder="Enter your password"
              className="pl-10 pr-11"
              {...register('password')}
            />
            <button
              type="button"
              onClick={() => setShowPassword((v) => !v)}
              className="absolute right-3 top-1/2 -translate-y-1/2 rounded-md p-1 text-ink/40 transition hover:text-ink"
              aria-label={showPassword ? 'Hide password' : 'Show password'}
            >
              {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
            </button>
          </div>
        </Field>

        <div className="flex items-center justify-end">
          <Link href="/forgot-password" className="text-[13px] font-semibold text-royal-700 hover:underline">
            Forgot password?
          </Link>
        </div>

        <Button type="submit" size="lg" className="w-full" loading={isSubmitting}>
          Sign in
        </Button>
      </form>
    </AuthShell>
  );
}

export default function LoginPage() {
  return (
    <Suspense fallback={null}>
      <LoginForm />
    </Suspense>
  );
}
