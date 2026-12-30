'use client';

import { useEffect, useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, Pencil, Search, ShieldCheck, Users, XCircle } from 'lucide-react';
import { toast } from 'sonner';
import type { RoleName, UserDto, UserStatus } from '@bustix/shared-types';
import { api, apiErrorMessage, apiPage } from '@/lib/api';
import { formatDate, formatDateTime } from '@/lib/utils';
import { ROLE_LABELS_FALLBACK, initials } from '@/lib/user-utils';
import { useSession } from '@/hooks/use-session';
import { AdminPageHeader, FilterBar, PaginationBar, TableScroll, TableShell, TableSkeleton } from '@/components/admin/admin-ui';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Alert, EmptyState } from '@/components/ui/feedback';
import { Checkbox } from '@/components/ui/controls';
import { Field, Input, Select } from '@/components/ui/input';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { cn } from '@/lib/utils';

interface RoleRow {
  id: string;
  name: RoleName;
  label: string;
  description: string | null;
  userCount: number;
  permissions: string[];
}

interface PermissionRow {
  id: string;
  code: string;
  description: string | null;
}

const ROLES: RoleName[] = ['SUPER_ADMIN', 'ADMIN', 'MANAGER', 'BOOKING_STAFF', 'CUSTOMER'];
const STATUSES: UserStatus[] = ['ACTIVE', 'INACTIVE', 'SUSPENDED'];

export default function AdminUsersPage() {
  const { user: me } = useSession();
  const [tab, setTab] = useState<'users' | 'roles'>('users');

  return (
    <div>
      <AdminPageHeader
        eyebrow="Administration"
        title="Users & roles"
        description="Manage staff and customer accounts, assign roles and fine-tune what each role can do across the admin console."
      />

      <Tabs value={tab} onValueChange={(v) => setTab(v as typeof tab)}>
        <TabsList>
          <TabsTrigger value="users"><Users className="mr-1.5 h-4 w-4" /> Users</TabsTrigger>
          <TabsTrigger value="roles"><ShieldCheck className="mr-1.5 h-4 w-4" /> Roles & permissions</TabsTrigger>
        </TabsList>
        <TabsContent value="users"><UsersPanel me={me} /></TabsContent>
        <TabsContent value="roles"><RolesPanel isSuperAdmin={me?.role === 'SUPER_ADMIN'} /></TabsContent>
      </Tabs>
    </div>
  );
}

function UsersPanel({ me }: { me: UserDto | null }) {
  const queryClient = useQueryClient();
  const [page, setPage] = useState(1);
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [role, setRole] = useState('');
  const [status, setStatus] = useState('');
  const [editing, setEditing] = useState<UserDto | null>(null);
  const [form, setForm] = useState<{ role: RoleName; status: UserStatus }>({ role: 'CUSTOMER', status: 'ACTIVE' });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const t = setTimeout(() => {
      setSearch(searchInput.trim());
      setPage(1);
    }, 350);
    return () => clearTimeout(t);
  }, [searchInput]);

  const params = useMemo(() => {
    const p = new URLSearchParams({ page: String(page), pageSize: '12' });
    if (search) p.set('search', search);
    if (role) p.set('role', role);
    if (status) p.set('status', status);
    return p.toString();
  }, [page, search, role, status]);

  const query = useQuery({
    queryKey: ['admin-users', params],
    queryFn: () => apiPage<UserDto>(`/admin/users?${params}`),
  });

  const items = query.data?.items ?? [];
  const meta = query.data?.meta;
  const hasFilters = !!(search || role || status);

  const openEdit = (u: UserDto) => {
    setEditing(u);
    setForm({ role: u.role, status: u.status });
    setError(null);
  };

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editing) return;
    setSaving(true);
    setError(null);
    try {
      await api(`/admin/users/${editing.id}`, { method: 'PATCH', body: form });
      toast.success('User updated');
      setEditing(null);
      await queryClient.invalidateQueries({ queryKey: ['admin-users'] });
    } catch (err) {
      setError(apiErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  const resetFilters = () => {
    setSearchInput('');
    setSearch('');
    setRole('');
    setStatus('');
    setPage(1);
  };

  return (
    <>
      <FilterBar>
        <div className="relative min-w-[200px] flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink/35" />
          <Input value={searchInput} onChange={(e) => setSearchInput(e.target.value)} placeholder="Name, email or phone…" className="pl-9" aria-label="Search users" />
        </div>
        <Select value={role} onChange={(e) => { setRole(e.target.value); setPage(1); }} className="sm:w-44" aria-label="Role">
          <option value="">All roles</option>
          {ROLES.map((r) => <option key={r} value={r}>{ROLE_LABELS_FALLBACK[r]}</option>)}
        </Select>
        <Select value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }} className="sm:w-40" aria-label="Status">
          <option value="">All statuses</option>
          {STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}
        </Select>
        {hasFilters ? <Button variant="ghost" size="sm" onClick={resetFilters}>Clear</Button> : null}
      </FilterBar>

      {query.isLoading ? (
        <TableShell><TableSkeleton rows={6} /></TableShell>
      ) : query.isError ? (
        <EmptyState icon={<XCircle />} title="Could not load users" description={apiErrorMessage(query.error)} action={<Button onClick={() => void query.refetch()}>Retry</Button>} />
      ) : items.length === 0 ? (
        <EmptyState
          icon={<Users />}
          title="No users found"
          description={hasFilters ? 'Try changing the filters.' : 'Registered users will appear here.'}
          action={hasFilters ? <Button variant="outline" onClick={resetFilters}>Clear filters</Button> : undefined}
        />
      ) : (
        <>
          <TableShell>
            <TableScroll>
              <table className="w-full min-w-[900px] text-left text-sm">
                <thead className="bg-espresso-50/50 text-[10px] font-bold uppercase tracking-[0.12em] text-ink/40">
                  <tr>
                    <th className="px-5 py-3">User</th>
                    <th className="px-4 py-3">Contact</th>
                    <th className="px-4 py-3">Role</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3">Bookings</th>
                    <th className="px-4 py-3">Last login</th>
                    <th className="px-4 py-3">Joined</th>
                    <th className="px-5 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-espresso-900/[0.06]">
                  {items.map((u) => (
                    <tr key={u.id} className="transition hover:bg-royal-50/40">
                      <td className="px-5 py-3.5">
                        <div className="flex items-center gap-3">
                          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-royal-50 text-[11px] font-extrabold text-royal-800">
                            {initials(u.fullName)}
                          </span>
                          <div className="min-w-0">
                            <p className="truncate font-bold text-ink">
                              {u.fullName}
                              {u.id === me?.id ? <span className="ml-1.5 text-[10px] font-bold text-royal-600">(you)</span> : null}
                            </p>
                            <p className="truncate text-[11px] text-ink/45">{u.email}</p>
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-3.5 text-xs text-ink/55">{u.phone || '—'}</td>
                      <td className="px-4 py-3.5">
                        <Badge tone={u.role === 'CUSTOMER' ? 'neutral' : u.role === 'SUPER_ADMIN' ? 'gold' : 'royal'}>
                          {ROLE_LABELS_FALLBACK[u.role] ?? u.role}
                        </Badge>
                      </td>
                      <td className="px-4 py-3.5">
                        <Badge tone={u.status === 'ACTIVE' ? 'success' : u.status === 'SUSPENDED' ? 'danger' : 'warning'}>{u.status}</Badge>
                      </td>
                      <td className="px-4 py-3.5 text-xs font-bold text-ink/65">{u._count?.bookings ?? 0}</td>
                      <td className="px-4 py-3.5 text-xs text-ink/50">{u.lastLoginAt ? formatDateTime(u.lastLoginAt) : 'Never'}</td>
                      <td className="px-4 py-3.5 text-xs text-ink/50">{formatDate(u.createdAt)}</td>
                      <td className="px-5 py-3.5 text-right">
                        <Button variant="outline" size="xs" onClick={() => openEdit(u)}>
                          <Pencil className="h-3.5 w-3.5" /> Manage
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </TableScroll>
          </TableShell>
          {meta ? <PaginationBar page={meta.page} totalPages={meta.totalPages} total={meta.total} onChange={setPage} /> : null}
        </>
      )}

      <Dialog open={!!editing} onOpenChange={(open) => { if (!open && !saving) setEditing(null); }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Manage {editing?.fullName}</DialogTitle>
            <DialogDescription>Change this account&apos;s role or access status. Changes take effect on their next request.</DialogDescription>
          </DialogHeader>
          {editing ? (
            <form onSubmit={save} className="space-y-4">
              {error ? <Alert tone="danger">{error}</Alert> : null}
              <div className="flex items-center gap-3 rounded-xl bg-espresso-50/70 px-4 py-3">
                <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-royal-50 text-xs font-extrabold text-royal-800">
                  {initials(editing.fullName)}
                </span>
                <div className="min-w-0">
                  <p className="truncate text-sm font-bold text-ink">{editing.fullName}</p>
                  <p className="truncate text-xs text-ink/50">{editing.email}</p>
                </div>
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Role" htmlFor="user-role" required>
                  <Select id="user-role" value={form.role} onChange={(e) => setForm((f) => ({ ...f, role: e.target.value as RoleName }))} disabled={editing.id === me?.id}>
                    {ROLES.map((r) => <option key={r} value={r}>{ROLE_LABELS_FALLBACK[r]}</option>)}
                  </Select>
                </Field>
                <Field label="Account status" htmlFor="user-status" required>
                  <Select id="user-status" value={form.status} onChange={(e) => setForm((f) => ({ ...f, status: e.target.value as UserStatus }))} disabled={editing.id === me?.id}>
                    {STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}
                  </Select>
                </Field>
              </div>
              {editing.id === me?.id ? (
                <Alert tone="info">You cannot change your own role or status. Ask another administrator to do it.</Alert>
              ) : null}
              <Alert tone="warning">
                Promoting a customer to a staff role grants access to the admin console. Suspended accounts cannot sign in.
              </Alert>
              <DialogFooter>
                <Button type="button" variant="outline" onClick={() => setEditing(null)} disabled={saving}>Cancel</Button>
                <Button type="submit" loading={saving} disabled={editing.id === me?.id}>Save changes</Button>
              </DialogFooter>
            </form>
          ) : null}
        </DialogContent>
      </Dialog>
    </>
  );
}

function RolesPanel({ isSuperAdmin }: { isSuperAdmin: boolean }) {
  const queryClient = useQueryClient();
  const rolesQuery = useQuery({ queryKey: ['admin-roles'], queryFn: () => api<RoleRow[]>('/admin/roles') });
  const permsQuery = useQuery({ queryKey: ['admin-permissions'], queryFn: () => api<PermissionRow[]>('/admin/permissions') });
  const [draft, setDraft] = useState<Record<string, string[]>>({});
  const [savingId, setSavingId] = useState<string | null>(null);

  const roles = rolesQuery.data ?? [];
  const perms = permsQuery.data ?? [];

  const codesFor = (role: RoleRow) => draft[role.id] ?? role.permissions;

  const toggle = (role: RoleRow, code: string) => {
    const current = new Set(codesFor(role));
    if (current.has(code)) current.delete(code);
    else current.add(code);
    setDraft((d) => ({ ...d, [role.id]: Array.from(current) }));
  };

  const dirty = (role: RoleRow) => {
    if (!draft[role.id]) return false;
    const a = new Set(draft[role.id]);
    const b = new Set(role.permissions);
    if (a.size !== b.size) return true;
    for (const c of a) if (!b.has(c)) return true;
    return false;
  };

  const saveRole = async (role: RoleRow) => {
    setSavingId(role.id);
    try {
      await api(`/admin/roles/${role.id}/permissions`, {
        method: 'PUT',
        body: { permissions: codesFor(role) },
      });
      toast.success(`${role.label} permissions updated`);
      setDraft((d) => {
        const next = { ...d };
        delete next[role.id];
        return next;
      });
      await queryClient.invalidateQueries({ queryKey: ['admin-roles'] });
    } catch (err) {
      toast.error(apiErrorMessage(err));
    } finally {
      setSavingId(null);
    }
  };

  if (rolesQuery.isLoading || permsQuery.isLoading) {
    return <TableShell><TableSkeleton rows={4} /></TableShell>;
  }
  if (rolesQuery.isError || permsQuery.isError) {
    return (
      <EmptyState
        icon={<XCircle />}
        title="Could not load roles"
        description={apiErrorMessage(rolesQuery.error ?? permsQuery.error)}
        action={<Button onClick={() => { void rolesQuery.refetch(); void permsQuery.refetch(); }}>Retry</Button>}
      />
    );
  }

  return (
    <div className="space-y-5">
      <Alert tone="info">
        {isSuperAdmin
          ? 'Tick the capabilities each role should have. Changes apply to every user with that role. Super Admin always keeps full access.'
          : 'Only a Super Admin can change role permissions. You can review the current access matrix below.'}
      </Alert>
      <div className="grid gap-4 xl:grid-cols-2">
        {roles.map((role) => {
          const active = codesFor(role);
          const locked = role.name === 'SUPER_ADMIN';
          const changed = dirty(role);
          return (
            <div key={role.id} className="rounded-2xl border border-espresso-900/[0.08] bg-white p-5 shadow-[0_14px_34px_-24px_rgba(23,18,33,0.3)]">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2">
                    <h3 className="font-display text-xl font-semibold text-ink">{role.label}</h3>
                    <Badge tone={role.name === 'CUSTOMER' ? 'neutral' : 'royal'}>{role.userCount} user{role.userCount === 1 ? '' : 's'}</Badge>
                  </div>
                  {role.description ? <p className="mt-1 text-xs text-ink/50">{role.description}</p> : null}
                </div>
                {isSuperAdmin && !locked ? (
                  <Button size="xs" onClick={() => void saveRole(role)} loading={savingId === role.id} disabled={!changed}>
                    <Check className="h-3.5 w-3.5" /> Save
                  </Button>
                ) : locked ? (
                  <Badge tone="gold">Locked · full access</Badge>
                ) : null}
              </div>

              <div className="mt-4 grid gap-1.5 sm:grid-cols-2">
                {perms.map((perm) => {
                  const checked = locked || active.includes(perm.code);
                  return (
                    <label
                      key={perm.code}
                      title={perm.description ?? perm.description ?? perm.code}
                      className={cn(
                        'flex items-start gap-2.5 rounded-xl border px-3 py-2 text-xs transition',
                        checked ? 'border-royal-200 bg-royal-50/50' : 'border-espresso-900/[0.07] bg-espresso-50/30',
                        (!isSuperAdmin || locked) && 'cursor-default',
                        isSuperAdmin && !locked && 'cursor-pointer hover:border-royal-300',
                      )}
                    >
                      <Checkbox
                        checked={checked}
                        disabled={!isSuperAdmin || locked}
                        onCheckedChange={() => { if (isSuperAdmin && !locked) toggle(role, perm.code); }}
                        className="mt-0.5"
                      />
                      <span className="min-w-0">
                        <span className="block font-mono text-[10px] font-bold text-royal-800">{perm.code}</span>
                        <span className="block leading-snug text-ink/55">{perm.description}</span>
                      </span>
                    </label>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
