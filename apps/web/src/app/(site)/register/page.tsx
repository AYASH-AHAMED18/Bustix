'use client';

import { Suspense, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useQueryClient } from '@tanstack/react-query';
import { z } from 'zod';
import { Eye, EyeOff, Lock, Mail, Phone, User } from 'lucide-react';
import { toast } from 'sonner';
import { registerSchema } from '@bustix/validation';
import type { AuthResponseDto } from '@bustix/shared-types';
import { api, apiErrorMessage } from '@/lib/api';
import { AuthShell } from '@/components/auth/auth-shell';
import { Button } from '@/components/ui/button';
import { Field, Input } from '@/components/ui/input';
import { GenderSelect } from '@/components/ui/gender-select';
import { Alert } from '@/components/ui/feedback';

const formSchema = registerSchema
  .innerType()
  .extend({ confirmPassword: z.string().min(1, 'Confirm your password') })
  .refine((v) => v.password === v.confirmPassword, { message: 'Passwords do not match', path: ['confirmPassword'] });
type FormValues = z.infer<typeof formSchema>;

function RegisterForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const queryClient = useQueryClient();
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const nextParam = searchParams.get('next');

  const {
    register,
    handleSubmit,
    watch,
    setValue,
    formState: { errors, isSubmitting },
  } = useForm<FormValues>({
    resolver: zodResolver(formSchema),
    defaultValues: { fullName: '', email: '', phone: '', password: '', confirmPassword: '', gender: undefined },
  });
  const password = watch('password') ?? '';
  const checks = [
    { ok: password.length >= 8, label: '8+ characters' },
    { ok: /[A-Z]/.test(password), label: 'Uppercase' },
    { ok: /[a-z]/.test(password), label: 'Lowercase' },
    { ok: /[0-9]/.test(password), label: 'Number' },
  ];

  async function onSubmit(values: FormValues) {
    setError(null);
    try {
      const res = await api<AuthResponseDto>('/auth/register', {
        method: 'POST',
        body: {
          fullName: values.fullName,
          email: values.email || undefined,
          phone: values.phone || undefined,
          password: values.password,
          gender: values.gender,
        },
        skipRefresh: true,
      });
      await queryClient.invalidateQueries({ queryKey: ['session'] });
      toast.success(`Welcome to Bustix, ${res.user.fullName.split(' ')[0]}!`);
      const safeNext = nextParam && nextParam.startsWith('/') && !nextParam.startsWith('//') ? nextParam : '/';
      router.replace(safeNext);
      router.refresh();
    } catch (e) {
      setError(apiErrorMessage(e));
    }
  }

  return (
    <AuthShell
      title="Create your account"
      subtitle="Save your details, hold seats while you pay and keep every ticket in one place."
      footer={
        <>
          Already have an account?{' '}
          <Link href={`/login${nextParam ? `?next=${encodeURIComponent(nextParam)}` : ''}`} className="font-bold text-royal-700 hover:underline">
            Sign in
          </Link>
        </>
      }
    >
      <form onSubmit={handleSubmit(onSubmit)} className="space-y-5" noValidate>
        {error ? <Alert tone="danger">{error}</Alert> : null}

        <Field label="Full name" htmlFor="fullName" error={errors.fullName?.message} required>
          <div className="relative">
            <User className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-ink/35" />
            <Input id="fullName" autoComplete="name" placeholder="e.g. Nimal Perera" className="pl-10" {...register('fullName')} />
          </div>
        </Field>

        <div className="grid gap-5 sm:grid-cols-2">
          <Field
            label="Email address"
            htmlFor="email"
            error={errors.email?.message}
            hint="Email or phone — at least one required"
          >
            <div className="relative">
              <Mail className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-ink/35" />
              <Input id="email" type="email" autoComplete="email" placeholder="you@example.com" className="pl-10" {...register('email')} />
            </div>
          </Field>
          <Field label="Phone" htmlFor="phone" error={errors.phone?.message} hint="Optional if email is provided · Sri Lankan mobile">
            <div className="relative">
              <Phone className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-ink/35" />
              <Input id="phone" type="tel" autoComplete="tel" placeholder="+94 77 123 4567" className="pl-10" {...register('phone')} />
            </div>
          </Field>
        </div>

        <Field label="Gender" required>
          <GenderSelect
            name="gender"
            ariaLabel="Your gender"
            value={watch('gender') ?? ''}
            onChange={(v) => setValue('gender', v, { shouldValidate: true })}
            error={errors.gender?.message}
          />
        </Field>

        <Field label="Password" htmlFor="password" error={errors.password?.message} required>
          <div className="relative">
            <Lock className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-ink/35" />
            <Input
              id="password"
              type={showPassword ? 'text' : 'password'}
              autoComplete="new-password"
              placeholder="Create a strong password"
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

        <div className="flex flex-wrap gap-1.5">
          {checks.map((c) => (
            <span
              key={c.label}
              className={`rounded-full px-2.5 py-1 text-[10.5px] font-bold uppercase tracking-wide transition ${
                c.ok ? 'bg-emerald-50 text-emerald-700' : 'bg-espresso-50 text-ink/40'
              }`}
            >
              {c.label}
            </span>
          ))}
        </div>

        <Field label="Confirm password" htmlFor="confirmPassword" error={errors.confirmPassword?.message} required>
          <div className="relative">
            <Lock className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-ink/35" />
            <Input
              id="confirmPassword"
              type={showPassword ? 'text' : 'password'}
              autoComplete="new-password"
              placeholder="Repeat your password"
              className="pl-10 pr-11"
              {...register('confirmPassword')}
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

        <Button type="submit" size="lg" className="w-full" loading={isSubmitting}>
          Create account
        </Button>
        <p className="text-center text-xs leading-relaxed text-ink/40">
          By creating an account you agree to Bustix&apos;s booking terms and privacy policy.
        </p>
      </form>
    </AuthShell>
  );
}

export default function RegisterPage() {
  return (
    <Suspense fallback={null}>
      <RegisterForm />
    </Suspense>
  );
}
