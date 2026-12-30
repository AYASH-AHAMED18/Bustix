'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Bell,
  CheckCircle2,
  KeyRound,
  Lock,
  LogOut,
  Mail,
  Phone,
  Save,
  ShieldCheck,
  Ticket,
  User as UserIcon,
} from 'lucide-react';
import { toast } from 'sonner';
import type { UserDto } from '@bustix/shared-types';
import { api, apiErrorMessage } from '@/lib/api';
import { isSyntheticEmail } from '@/lib/guest';
import { useLogout, useSession } from '@/hooks/use-session';
import { useNotificationSocket } from '@/lib/socket';
import { formatDate } from '@/lib/utils';
import { ROLE_LABELS_FALLBACK, initials } from '@/lib/user-utils';
import { Button } from '@/components/ui/button';
import { Alert } from '@/components/ui/feedback';
import { Field, Input } from '@/components/ui/input';
import { GenderSelect } from '@/components/ui/gender-select';
import { Skeleton } from '@/components/ui/skeleton';
import { Badge } from '@/components/ui/badge';

export default function ProfilePage() {
  const queryClient = useQueryClient();
  const session = useSession();
  const logout = useLogout();
  const user = session.user;

  const notifQuery = useQuery({
    queryKey: ['notifications'],
    queryFn: () => api<{ items: { id: string; readAt: string | null }[]; unreadCount: number }>('/notifications?pageSize=20'),
    enabled: !!user,
  });
  const [notifTick, setNotifTick] = useState(0);
  useNotificationSocket(() => setNotifTick((t) => t + 1), !!user);
  void notifTick;

  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [gender, setGender] = useState('');
  const [profileError, setProfileError] = useState<string | null>(null);
  const [savingProfile, setSavingProfile] = useState(false);

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [passwordError, setPasswordError] = useState<string | null>(null);
  const [savingPassword, setSavingPassword] = useState(false);

  useEffect(() => {
    if (user) {
      setFullName(user.fullName ?? '');
      setPhone(user.phone ?? '');
      setGender(user.gender === 'MALE' || user.gender === 'FEMALE' ? user.gender : '');
    }
  }, [user]);

  const saveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setProfileError(null);
    if (fullName.trim().length < 2) {
      setProfileError('Please enter your full name.');
      return;
    }
    if (gender !== 'MALE' && gender !== 'FEMALE') {
      setProfileError('Please select your gender.');
      return;
    }
    setSavingProfile(true);
    try {
      const updated = await api<UserDto>('/auth/me', {
        method: 'PATCH',
        body: { fullName: fullName.trim(), phone: phone.trim(), gender },
      });
      queryClient.setQueryData(['session', 'me'], updated);
      toast.success('Profile updated');
      void session.refetch();
    } catch (err) {
      setProfileError(apiErrorMessage(err));
    } finally {
      setSavingProfile(false);
    }
  };

  const savePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setPasswordError(null);
    if (newPassword.length < 8) {
      setPasswordError('New password must be at least 8 characters with letters and numbers.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setPasswordError('New password and confirmation do not match.');
      return;
    }
    setSavingPassword(true);
    try {
      await api('/auth/change-password', {
        method: 'POST',
        body: { currentPassword, newPassword },
      });
      toast.success('Password changed successfully');
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
    } catch (err) {
      setPasswordError(apiErrorMessage(err));
    } finally {
      setSavingPassword(false);
    }
  };

  if (session.isLoading) {
    return (
      <div className="container max-w-5xl space-y-5 py-10">
        <Skeleton className="h-36 rounded-3xl" />
        <div className="grid gap-5 lg:grid-cols-2">
          <Skeleton className="h-80 rounded-2xl" />
          <Skeleton className="h-80 rounded-2xl" />
        </div>
      </div>
    );
  }

  if (!user) {
    return (
      <div className="container max-w-md py-24 text-center">
        <span className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl bg-royal-50 text-royal-700">
          <Lock className="h-7 w-7" />
        </span>
        <h1 className="heading-page mt-5">Please sign in</h1>
        <p className="mt-2 text-sm text-ink/55">Sign in to manage your profile and preferences.</p>
        <Link href="/login?next=/profile" className="mt-6 inline-block">
          <Button>Sign in</Button>
        </Link>
      </div>
    );
  }

  const unread = notifQuery.data?.unreadCount ?? 0;

  return (
    <div className="bg-gradient-to-b from-royal-50/70 via-cream to-cream pb-20">
      <div className="container max-w-5xl pt-10">
        <p className="label-caps text-royal-700">Account</p>
        <h1 className="heading-page mt-2">Your profile</h1>

        {/* identity banner */}
        <div className="card-surface mt-7 flex flex-col gap-5 p-6 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-4">
            <span className="flex h-16 w-16 items-center justify-center rounded-2xl bg-royal-gradient font-display text-2xl font-semibold text-white shadow-lift">
              {initials(user.fullName)}
            </span>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="truncate font-display text-2xl font-semibold text-ink">{user.fullName}</h2>
                <Badge tone={user.role === 'CUSTOMER' ? 'royal' : 'gold'}>{ROLE_LABELS_FALLBACK[user.role] ?? user.role}</Badge>
              </div>
              <p className="mt-0.5 truncate text-sm text-ink/55">
                {isSyntheticEmail(user.email) ? user.phone || 'Phone account' : user.email}
              </p>
              <p className="mt-1 text-xs text-ink/40">Member since {formatDate(user.createdAt, 'long')}</p>
            </div>
          </div>
          <div className="flex flex-wrap gap-2.5">
            <Link href="/my-bookings">
              <Button variant="outline">
                <Ticket className="h-4 w-4" /> My bookings
              </Button>
            </Link>
            <Button variant="ghost" onClick={() => void logout()} className="text-rose-700 hover:bg-rose-50 hover:text-rose-800">
              <LogOut className="h-4 w-4" /> Sign out
            </Button>
          </div>
        </div>

        <div className="mt-6 grid gap-5 lg:grid-cols-2">
          {/* personal info */}
          <form onSubmit={saveProfile} className="card-surface p-6">
            <div className="flex items-center gap-2.5">
              <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-royal-50 text-royal-700">
                <UserIcon className="h-4 w-4" />
              </span>
              <div>
                <h3 className="font-display text-xl font-semibold text-ink">Personal information</h3>
                <p className="text-xs text-ink/45">Used on tickets and booking receipts</p>
              </div>
            </div>
            {profileError ? <Alert tone="danger" className="mt-4">{profileError}</Alert> : null}
            <div className="mt-5 space-y-4">
              <Field label="Full name" htmlFor="fullName" required>
                <Input id="fullName" value={fullName} onChange={(e) => setFullName(e.target.value)} autoComplete="name" maxLength={100} />
              </Field>
              <Field label="Email address" htmlFor="email" hint="Email is used to sign in and cannot be changed here">
                <div className="relative">
                  <Mail className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-ink/35" />
                  <Input
                    id="email"
                    value={isSyntheticEmail(user.email) ? '' : user.email}
                    placeholder={isSyntheticEmail(user.email) ? 'Not set — you sign in with your phone' : undefined}
                    disabled
                    className="pl-10"
                  />
                </div>
              </Field>
              <Field label="Gender" required>
                <GenderSelect
                  name="profile-gender"
                  ariaLabel="Your gender"
                  value={gender}
                  onChange={setGender}
                />
              </Field>
              <Field label="Phone number" htmlFor="phone">
                <div className="relative">
                  <Phone className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-ink/35" />
                  <Input
                    id="phone"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="+94 77 123 4567"
                    autoComplete="tel"
                    maxLength={20}
                    className="pl-10"
                  />
                  <p className="mt-1 text-xs text-ink/45">Used to pre-fill checkout and for SMS booking updates.</p>
                </div>
              </Field>
            </div>
            <Button type="submit" className="mt-5" loading={savingProfile}>
              <Save className="h-4 w-4" /> Save changes
            </Button>
          </form>

          {/* password */}
          <form onSubmit={savePassword} className="card-surface p-6">
            <div className="flex items-center gap-2.5">
              <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-gold-50 text-gold-700">
                <KeyRound className="h-4 w-4" />
              </span>
              <div>
                <h3 className="font-display text-xl font-semibold text-ink">Security</h3>
                <p className="text-xs text-ink/45">Change your account password</p>
              </div>
            </div>
            {passwordError ? <Alert tone="danger" className="mt-4">{passwordError}</Alert> : null}
            <div className="mt-5 space-y-4">
              <Field label="Current password" htmlFor="currentPassword" required>
                <Input
                  id="currentPassword"
                  type="password"
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                  autoComplete="current-password"
                />
              </Field>
              <Field label="New password" htmlFor="newPassword" required hint="Minimum 8 characters with letters and numbers">
                <Input
                  id="newPassword"
                  type="password"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  autoComplete="new-password"
                />
              </Field>
              <Field label="Confirm new password" htmlFor="confirmPassword" required>
                <Input
                  id="confirmPassword"
                  type="password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  autoComplete="new-password"
                />
              </Field>
            </div>
            <Button type="submit" variant="espresso" className="mt-5" loading={savingPassword}>
              <ShieldCheck className="h-4 w-4" /> Update password
            </Button>
          </form>
        </div>

        <div className="mt-6 grid gap-5 sm:grid-cols-2">
          <Link href="/notifications" className="card-surface group flex items-center justify-between gap-4 p-5 transition hover:border-royal-200 hover:shadow-lift">
            <div className="flex items-center gap-3.5">
              <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-royal-50 text-royal-700">
                <Bell className="h-5 w-5" />
              </span>
              <div>
                <p className="font-bold text-ink">Notifications</p>
                <p className="text-xs text-ink/50">{unread > 0 ? `${unread} unread update${unread === 1 ? '' : 's'}` : 'You are all caught up'}</p>
              </div>
            </div>
            {unread > 0 ? <Badge tone="royal">{unread} new</Badge> : <CheckCircle2 className="h-5 w-5 text-emerald-500" />}
          </Link>
          <Link href="/contact" className="card-surface group flex items-center justify-between gap-4 p-5 transition hover:border-royal-200 hover:shadow-lift">
            <div className="flex items-center gap-3.5">
              <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-gold-50 text-gold-700">
                <Phone className="h-5 w-5" />
              </span>
              <div>
                <p className="font-bold text-ink">Need help?</p>
                <p className="text-xs text-ink/50">Our support team replies within 24 hours</p>
              </div>
            </div>
            <span className="text-xs font-bold text-royal-700 group-hover:underline">Contact us</span>
          </Link>
        </div>
      </div>
    </div>
  );
}
