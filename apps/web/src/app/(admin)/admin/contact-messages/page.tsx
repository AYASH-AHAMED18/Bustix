'use client';

import { useEffect, useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, Mail, MailOpen, Search, XCircle } from 'lucide-react';
import { toast } from 'sonner';
import type { ContactMessageDto } from '@bustix/shared-types';
import { api, apiErrorMessage, apiPage } from '@/lib/api';
import { formatDateTime } from '@/lib/utils';
import {
  AdminPageHeader,
  FilterBar,
  PaginationBar,
  TableShell,
  TableSkeleton,
} from '@/components/admin/admin-ui';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/feedback';
import { Input, Select } from '@/components/ui/input';

export default function AdminContactMessagesPage() {
  const queryClient = useQueryClient();
  const [page, setPage] = useState(1);
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [handled, setHandled] = useState('');
  const [expanded, setExpanded] = useState<string | null>(null);
  const [updatingId, setUpdatingId] = useState<string | null>(null);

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
    if (handled) p.set('handled', handled);
    return p.toString();
  }, [page, search, handled]);

  const query = useQuery({
    queryKey: ['admin-contact-messages', params],
    queryFn: () => apiPage<ContactMessageDto>(`/admin/contact-messages?${params}`),
  });

  const items = query.data?.items ?? [];
  const meta = query.data?.meta;

  const toggleHandled = async (msg: ContactMessageDto) => {
    setUpdatingId(msg.id);
    try {
      await api(`/admin/contact-messages/${msg.id}`, { method: 'PATCH', body: { handled: !msg.handled } });
      toast.success(msg.handled ? 'Marked as open' : 'Marked as handled');
      await queryClient.invalidateQueries({ queryKey: ['admin-contact-messages'] });
    } catch (err) {
      toast.error(apiErrorMessage(err));
    } finally {
      setUpdatingId(null);
    }
  };

  return (
    <div>
      <AdminPageHeader
        eyebrow="Operations"
        title="Contact messages"
        description="Enquiries submitted through the public contact form. Mark messages as handled once your team has replied."
      />

      <FilterBar>
        <div className="relative min-w-[200px] flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink/35" />
          <Input value={searchInput} onChange={(e) => setSearchInput(e.target.value)} placeholder="Name, email, subject…" className="pl-9" aria-label="Search messages" />
        </div>
        <Select value={handled} onChange={(e) => { setHandled(e.target.value); setPage(1); }} className="sm:w-40" aria-label="Handled filter">
          <option value="">All messages</option>
          <option value="false">Open</option>
          <option value="true">Handled</option>
        </Select>
        {search || handled ? <Button variant="ghost" size="sm" onClick={() => { setSearchInput(''); setSearch(''); setHandled(''); setPage(1); }}>Clear</Button> : null}
      </FilterBar>

      {query.isLoading ? (
        <TableShell><TableSkeleton rows={5} /></TableShell>
      ) : query.isError ? (
        <EmptyState icon={<XCircle />} title="Could not load messages" description={apiErrorMessage(query.error)} action={<Button onClick={() => void query.refetch()}>Retry</Button>} />
      ) : items.length === 0 ? (
        <EmptyState icon={<Mail />} title="No contact messages" description={search || handled ? 'No messages match these filters.' : 'Enquiries from the contact form will appear here.'} />
      ) : (
        <>
          <div className="space-y-3">
            {items.map((msg) => {
              const open = expanded === msg.id;
              return (
                <article
                  key={msg.id}
                  className={`rounded-2xl border bg-white p-5 shadow-[0_14px_34px_-24px_rgba(23,18,33,0.3)] ${
                    msg.handled ? 'border-espresso-900/[0.07]' : 'border-royal-200'
                  }`}
                >
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <h2 className="font-bold text-ink">{msg.subject}</h2>
                        <Badge tone={msg.handled ? 'success' : 'warning'}>{msg.handled ? 'Handled' : 'Open'}</Badge>
                      </div>
                      <p className="mt-1 text-xs text-ink/50">
                        <span className="font-bold text-ink/70">{msg.name}</span> ·{' '}
                        <a href={`mailto:${msg.email}?subject=${encodeURIComponent(`Re: ${msg.subject}`)}`} className="text-royal-700 hover:underline">
                          {msg.email}
                        </a>{' '}
                        · {formatDateTime(msg.createdAt)}
                      </p>
                    </div>
                    <div className="flex shrink-0 flex-wrap gap-2">
                      <Button variant="outline" size="xs" onClick={() => setExpanded(open ? null : msg.id)}>
                        {open ? <MailOpen className="h-3.5 w-3.5" /> : <Mail className="h-3.5 w-3.5" />} {open ? 'Hide message' : 'Read message'}
                      </Button>
                      <Button
                        variant={msg.handled ? 'ghost' : 'espresso'}
                        size="xs"
                        loading={updatingId === msg.id}
                        onClick={() => void toggleHandled(msg)}
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" /> {msg.handled ? 'Reopen' : 'Mark handled'}
                      </Button>
                    </div>
                  </div>
                  {open ? (
                    <div className="mt-4 whitespace-pre-wrap rounded-xl bg-espresso-50/60 px-4 py-3.5 text-sm leading-relaxed text-ink/75">
                      {msg.message}
                    </div>
                  ) : (
                    <p className="mt-2 line-clamp-1 text-sm text-ink/50">{msg.message}</p>
                  )}
                </article>
              );
            })}
          </div>
          {meta ? <PaginationBar page={meta.page} totalPages={meta.totalPages} total={meta.total} onChange={setPage} /> : null}
        </>
      )}
    </div>
  );
}
