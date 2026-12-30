'use client';

import { Suspense, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { toast } from 'sonner';
import { Lock } from 'lucide-react';
import { resetPasswordSchema } from '@bustix/validation';
import { api, apiErrorMessage } from '@/lib/api';
import { AuthShell } from '@/components/auth/auth-shell';
import { Button } from '@/components/ui/button';
import { Field, Input } from '@/components/ui/input';
import { Alert } from '@/components/ui/feedback';

const formSchema = resetPasswordSchema
  .extend({ confirmPassword: z.string().min(1, 'Confirm your password') })
  .refine((v) => v.password === v.confirmPassword, { message: 'Passwords do not match', path: ['confirmPassword'] });
type FormValues = z.infer<typeof formSchema>;

function ResetForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const token = searchParams.get('token') ?? '';
  const [error, setError] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<FormValues>({
    resolver: zodResolver(formSchema),
    defaultValues: { token, password: '', confirmPassword: '' },
  });

  async function onSubmit(values: FormValues) {
    setError(null);
    try {
      await api('/auth/reset-password', { method: 'POST', body: { token: values.token || token, password: values.password }, skipRefresh: true });
      toast.success('Password updated — sign in with your new password');
      router.replace('/login');
    } catch (e) {
      setError(apiErrorMessage(e));
    }
  }

  if (!token) {
    return (
      <AuthShell title="Set a new password" subtitle="This reset link is incomplete." footer={<Link href="/forgot-password" className="font-bold text-royal-700 hover:underline">Request a new link</Link>}>
        <Alert tone="warning" title="Missing reset token">
          Open the reset link from your email again, or request a fresh one.
        </Alert>
      </AuthShell>
    );
  }

  return (
    <AuthShell
      title="Choose a new password"
      subtitle="Pick something strong you haven't used before. All other sessions will be signed out."
      footer={
        <>
          Back to{' '}
          <Link href="/login" className="font-bold text-royal-700 hover:underline">
            sign in
          </Link>
        </>
      }
    >
      <form onSubmit={handleSubmit(onSubmit)} className="space-y-5" noValidate>
        {error ? <Alert tone="danger">{error}</Alert> : null}
        <Field label="New password" htmlFor="password" error={errors.password?.message} required hint="At least 8 characters with upper, lower and a number">
          <div className="relative">
            <Lock className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-ink/35" />
            <Input id="password" type="password" autoComplete="new-password" placeholder="New password" className="pl-10" {...register('password')} />
          </div>
        </Field>
        <Field label="Confirm new password" htmlFor="confirmPassword" error={errors.confirmPassword?.message} required>
          <div className="relative">
            <Lock className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-ink/35" />
            <Input id="confirmPassword" type="password" autoComplete="new-password" placeholder="Repeat new password" className="pl-10" {...register('confirmPassword')} />
          </div>
        </Field>
        <Button type="submit" size="lg" className="w-full" loading={isSubmitting}>
          Update password
        </Button>
      </form>
    </AuthShell>
  );
}

export default function ResetPasswordPage() {
  return (
    <Suspense fallback={null}>
      <ResetForm />
    </Suspense>
  );
}
