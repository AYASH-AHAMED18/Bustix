import { redirect } from 'next/navigation';
import type { ReactNode } from 'react';
import { getServerUser } from '@/lib/auth';
import { isAdminRole } from '@/lib/user-utils';
import { AdminShell } from '@/components/admin/admin-shell';

export const dynamic = 'force-dynamic';

export default async function AdminLayout({ children }: { children: ReactNode }) {
  const user = await getServerUser();
  if (!user) redirect('/login?next=/admin');
  if (!isAdminRole(user.role)) redirect('/');
  return <AdminShell user={user}>{children}</AdminShell>;
}
