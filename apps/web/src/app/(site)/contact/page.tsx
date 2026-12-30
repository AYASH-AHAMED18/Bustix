'use client';

import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation } from '@tanstack/react-query';
import { Clock, Mail, MapPin, MessageSquare, Phone, Send } from 'lucide-react';
import { toast } from 'sonner';
import { contactMessageSchema, type ContactMessageInput } from '@bustix/validation';
import { api, apiErrorMessage } from '@/lib/api';
import { Button } from '@/components/ui/button';
import { Field, Input, Textarea } from '@/components/ui/input';
import { Alert } from '@/components/ui/feedback';

const CONTACT_INFO = [
  { icon: Phone, label: 'Call us', value: '+94 11 234 5678', hint: 'Daily · 6:00 AM – 10:00 PM' },
  { icon: Mail, label: 'Email', value: 'support@bustix.lk', hint: 'Replies within a few hours' },
  { icon: MapPin, label: 'Visit', value: '42 Galle Road, Colombo 03', hint: 'Bustix Central Station' },
  { icon: Clock, label: 'Support hours', value: '6:00 AM – 10:00 PM', hint: 'Every day, including holidays' },
];

export default function ContactPage() {
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm<ContactMessageInput>({
    resolver: zodResolver(contactMessageSchema),
    defaultValues: { name: '', email: '', subject: '', message: '' },
  });

  const mutation = useMutation({
    mutationFn: (values: ContactMessageInput) => api('/contact', { method: 'POST', body: values }),
    onSuccess: () => {
      setSent(true);
      setError(null);
      reset();
      toast.success('Message sent — we will be in touch soon');
    },
    onError: (e) => setError(apiErrorMessage(e)),
  });

  return (
    <div className="relative">
      <section className="relative overflow-hidden border-b border-espresso-900/10 bg-hero-radial">
        <div className="pointer-events-none absolute inset-0 bg-grid opacity-60" />
        <div className="container relative py-10 text-center sm:py-16 lg:py-20">
          <p className="text-[11px] font-bold uppercase tracking-[0.24em] text-royal-700">Contact</p>
          <h1 className="heading-page mx-auto mt-3 max-w-2xl">
            We&apos;re here, <span className="italic text-gradient-royal">wherever you&apos;re headed.</span>
          </h1>
          <p className="mx-auto mt-4 max-w-xl text-[15px] leading-relaxed text-ink/60">
            Questions about a booking, a refund, a route or a partnership? Send a note and a real person will get back
            to you.
          </p>
        </div>
      </section>

      <section className="container -mt-8 pb-16">
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {CONTACT_INFO.map((c) => (
            <div key={c.label} className="rounded-2xl border border-espresso-900/10 bg-white p-5 shadow-card">
              <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-royal-50 text-royal-700">
                <c.icon className="h-4.5 w-4.5" style={{ width: 18, height: 18 }} />
              </span>
              <p className="mt-3 text-[11px] font-bold uppercase tracking-wider text-ink/40">{c.label}</p>
              <p className="mt-0.5 text-sm font-bold text-ink">{c.value}</p>
              <p className="mt-0.5 text-xs text-ink/50">{c.hint}</p>
            </div>
          ))}
        </div>

        <div className="mt-12 grid gap-8 lg:grid-cols-[1.1fr_0.9fr]">
          <div className="rounded-2xl border border-espresso-900/10 bg-white p-6 shadow-card sm:p-8">
            <div className="flex items-center gap-3">
              <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-royal-700 text-white">
                <MessageSquare className="h-4.5 w-4.5" style={{ width: 18, height: 18 }} />
              </span>
              <div>
                <h2 className="text-lg font-bold text-ink">Send us a message</h2>
                <p className="text-sm text-ink/55">We usually reply within a few hours.</p>
              </div>
            </div>

            {sent ? (
              <div className="mt-6 space-y-4">
                <Alert tone="success" title="Message received">
                  Thanks for reaching out! Our support team has your message and will reply to the email you provided.
                </Alert>
                <Button variant="outline" onClick={() => setSent(false)}>
                  Send another message
                </Button>
              </div>
            ) : (
              <form onSubmit={handleSubmit((v) => mutation.mutate(v))} className="mt-6 space-y-5" noValidate>
                {error ? <Alert tone="danger">{error}</Alert> : null}
                <div className="grid gap-5 sm:grid-cols-2">
                  <Field label="Your name" htmlFor="c-name" error={errors.name?.message} required>
                    <Input id="c-name" placeholder="Nimal Perera" autoComplete="name" {...register('name')} />
                  </Field>
                  <Field label="Email address" htmlFor="c-email" error={errors.email?.message} required>
                    <Input id="c-email" type="email" placeholder="you@example.com" autoComplete="email" {...register('email')} />
                  </Field>
                </div>
                <Field label="Subject" htmlFor="c-subject" error={errors.subject?.message} required>
                  <Input id="c-subject" placeholder="e.g. Question about my booking" {...register('subject')} />
                </Field>
                <Field label="Message" htmlFor="c-message" error={errors.message?.message} required>
                  <Textarea id="c-message" rows={6} placeholder="Tell us how we can help…" {...register('message')} />
                </Field>
                <Button type="submit" size="lg" loading={mutation.isPending}>
                  <Send className="h-4 w-4" /> Send message
                </Button>
              </form>
            )}
          </div>

          <div className="space-y-6">
            <div className="relative overflow-hidden rounded-2xl border border-espresso-900/10 bg-white p-6 shadow-card">
              <div className="relative h-52 overflow-hidden rounded-xl bg-[#e9e2f3]">
                <div className="absolute inset-0 bg-grid opacity-70" />
                <div className="absolute left-[12%] top-[20%] h-2 w-[76%] -rotate-6 rounded-full bg-white/80" />
                <div className="absolute left-[24%] top-[55%] h-2 w-[70%] rotate-12 rounded-full bg-white/80" />
                <div className="absolute left-[38%] top-[6%] h-[88%] w-2 rotate-6 rounded-full bg-white/70" />
                <div className="absolute left-[45%] top-[36%] flex flex-col items-center">
                  <span className="flex h-10 w-10 animate-bounce items-center justify-center rounded-full bg-royal-700 text-white shadow-lg">
                    <MapPin className="h-5 w-5" />
                  </span>
                  <span className="mt-1 rounded-lg bg-white px-2.5 py-1 text-[10px] font-extrabold text-royal-900 shadow">
                    Bustix Central
                  </span>
                </div>
              </div>
              <h3 className="mt-5 text-[15px] font-bold text-ink">Bustix Central Station</h3>
              <p className="mt-1 text-sm leading-relaxed text-ink/60">
                42 Galle Road, Colombo 03, Sri Lanka. Next to the fort bus terminal — look for the purple Bustix counter.
              </p>
            </div>
            <div className="rounded-2xl bg-royal-950 p-6 text-white">
              <h3 className="font-display text-xl font-semibold">Looking for a quick answer?</h3>
              <p className="mt-2 text-sm leading-relaxed text-white/60">
                Seat holds, refunds, QR tickets and changes are covered in our FAQ.
              </p>
              <a href="/#faq" className="mt-4 inline-flex items-center gap-1.5 text-sm font-bold text-gold-300 hover:gap-2.5 transition-all">
                Read the FAQ →
              </a>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
