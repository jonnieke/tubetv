import React, { useEffect, useRef, useState } from 'react';
import { ArrowLeft, CheckCircle2, Loader2, Mail, MessageSquare, Phone, Send, X } from 'lucide-react';
import TubeTVLogo from './TubeTVLogo';

export type ContactTopic =
  | 'general'
  | 'payment'
  | 'creator_access'
  | 'content_copyright'
  | 'partnerships'
  | 'ask_tube_escalation';

export interface ContactModalProps {
  onClose?: () => void;
  standalone?: boolean;
  initialTopic?: ContactTopic;
  initialSubject?: string;
  initialMessage?: string;
  source?: string;
}

const TOPICS: Array<[ContactTopic, string]> = [
  ['general', 'General Support'],
  ['payment', 'Payment / M-Pesa / Card Pass'],
  ['creator_access', 'Creator Access & Onboarding'],
  ['content_copyright', 'Content / Copyright'],
  ['partnerships', 'Business & Partnerships'],
  ['ask_tube_escalation', 'Ask Tube Follow-Up'],
];

const SUPPORT_EMAIL = 'pkariuki@onfonmedia.com';

const inputClass =
  'w-full rounded-xl border border-zinc-700 bg-zinc-900 px-3.5 py-2.5 text-sm text-white placeholder:text-zinc-500 focus:border-red-500 focus:outline-none';
const labelClass = 'mb-1.5 block text-xs font-semibold text-zinc-300';

export default function ContactModal({
  onClose,
  standalone = false,
  initialTopic = 'general',
  initialSubject = '',
  initialMessage = '',
  source = 'contact_form',
}: ContactModalProps) {
  const dialogRef = useRef<HTMLDivElement>(null);
  const [form, setForm] = useState({
    fullName: '',
    email: '',
    phone: '',
    topic: initialTopic as ContactTopic,
    subject: initialSubject,
    message: initialMessage,
    website: '', // honeypot
  });
  const [status, setStatus] = useState<'idle' | 'sending' | 'done'>('idle');
  const [error, setError] = useState('');
  const [emailDelivered, setEmailDelivered] = useState(false);

  useEffect(() => {
    if (standalone || !onClose) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose, standalone]);

  const set =
    (key: keyof typeof form) =>
    (event: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) =>
      setForm((prev) => ({ ...prev, [key]: event.target.value }));

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError('');
    setStatus('sending');
    try {
      const response = await fetch('/api/contact', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'submit',
          fullName: form.fullName,
          email: form.email,
          phone: form.phone,
          topic: form.topic,
          subject: form.subject,
          message: form.message,
          source,
          website: form.website,
        }),
      });
      const result = (await response.json().catch(() => ({}))) as {
        ok?: boolean;
        emailDelivered?: boolean;
        error?: string;
      };
      if (result.ok) {
        setEmailDelivered(Boolean(result.emailDelivered));
        setStatus('done');
      } else {
        setStatus('idle');
        setError(result.error || `Could not send right now. Please email ${SUPPORT_EMAIL} directly.`);
      }
    } catch {
      setStatus('idle');
      setError(`Could not reach the support desk right now. Please email ${SUPPORT_EMAIL} directly.`);
    }
  };

  const mailtoHref = `mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent(
    form.subject || 'TubeTV Support Inquiry',
  )}&body=${encodeURIComponent(
    `${form.message}\n\nName: ${form.fullName}\nPhone: ${form.phone}`,
  )}`;

  const cardBody = (
    <div
      ref={dialogRef}
      role={standalone ? undefined : 'dialog'}
      aria-modal={standalone ? undefined : true}
      aria-labelledby="contact-form-title"
      className={
        standalone
          ? 'mx-auto w-full max-w-2xl rounded-2xl border border-zinc-800 bg-zinc-950 p-6 shadow-2xl md:p-8'
          : 'relative max-h-[92vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-zinc-800 bg-zinc-950 p-5 shadow-2xl md:p-7'
      }
    >
      {!standalone && onClose && (
        <button
          type="button"
          onClick={onClose}
          aria-label="Close contact form"
          className="absolute right-4 top-4 rounded-full p-1.5 text-zinc-400 hover:bg-zinc-800 hover:text-white cursor-pointer"
        >
          <X size={18} />
        </button>
      )}

      {status === 'done' ? (
        <div className="flex flex-col items-center py-8 text-center">
          <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-full bg-emerald-500/15 border border-emerald-500/30">
            <CheckCircle2 className="h-8 w-8 text-emerald-400" />
          </div>
          <h2 className="font-serif text-2xl font-bold text-white">Message Received!</h2>
          <p className="mt-2 max-w-md text-sm text-zinc-300 leading-relaxed">
            {emailDelivered ? (
              <>
                Your message has been delivered to our team at{' '}
                <strong className="text-white">{SUPPORT_EMAIL}</strong>. We'll reply to{' '}
                <strong className="text-white">{form.email}</strong> shortly.
              </>
            ) : (
              <>
                Your message has been logged with the TubeTV support desk ({SUPPORT_EMAIL}). We'll reply to{' '}
                <strong className="text-white">{form.email}</strong> shortly.
              </>
            )}
          </p>
          <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
            {onClose && (
              <button type="button" className="cinema-primary cursor-pointer" onClick={onClose}>
                Back to TubeTV
              </button>
            )}
            <a
              href={mailtoHref}
              className="inline-flex items-center gap-1.5 rounded-full border border-zinc-700 px-4 py-2.5 text-xs font-semibold text-zinc-200 hover:border-red-500 transition-colors"
            >
              <Mail size={14} />
              <span>Email {SUPPORT_EMAIL} directly</span>
            </a>
          </div>
        </div>
      ) : (
        <form onSubmit={submit} noValidate>
          <div className="flex items-center gap-2 text-red-400">
            <MessageSquare size={17} />
            <span className="text-[11px] font-bold uppercase tracking-wider">TubeTV Support Desk</span>
          </div>
          <h2 id="contact-form-title" className="mt-2 font-serif text-2xl font-bold text-white">
            Contact Us
          </h2>
          <p className="mt-1 text-sm text-zinc-400">
            Need help with a Pass, Creator Access, or a partnership? Send a message straight to{' '}
            <a href={`mailto:${SUPPORT_EMAIL}`} className="font-semibold text-white underline decoration-red-500/60 hover:text-red-400">
              {SUPPORT_EMAIL}
            </a>
            .
          </p>

          <div className="mt-5 grid grid-cols-1 gap-4 md:grid-cols-2">
            <div>
              <label className={labelClass} htmlFor="ct-name">
                Your name *
              </label>
              <input
                id="ct-name"
                className={inputClass}
                value={form.fullName}
                onChange={set('fullName')}
                placeholder="e.g. Amina Wanjiku"
                autoComplete="name"
                required
              />
            </div>
            <div>
              <label className={labelClass} htmlFor="ct-email">
                Email address *
              </label>
              <input
                id="ct-email"
                type="email"
                className={inputClass}
                value={form.email}
                onChange={set('email')}
                placeholder="you@example.com"
                autoComplete="email"
                required
              />
            </div>
            <div>
              <label className={labelClass} htmlFor="ct-phone">
                Phone / WhatsApp / M-Pesa (optional)
              </label>
              <div className="relative">
                <Phone size={14} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-zinc-500" />
                <input
                  id="ct-phone"
                  type="tel"
                  className={`${inputClass} pl-9`}
                  value={form.phone}
                  onChange={set('phone')}
                  placeholder="0712 345 678"
                  autoComplete="tel"
                />
              </div>
            </div>
            <div>
              <label className={labelClass} htmlFor="ct-topic">
                Topic *
              </label>
              <select
                id="ct-topic"
                className={inputClass}
                value={form.topic}
                onChange={set('topic')}
              >
                {TOPICS.map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="mt-4">
            <label className={labelClass} htmlFor="ct-subject">
              Subject
            </label>
            <input
              id="ct-subject"
              className={inputClass}
              value={form.subject}
              onChange={set('subject')}
              placeholder="Short summary (e.g. Creator Portal access or M-Pesa pass help)"
            />
          </div>

          <div className="mt-4">
            <label className={labelClass} htmlFor="ct-message">
              Message *
            </label>
            <textarea
              id="ct-message"
              rows={5}
              className={`${inputClass} resize-y`}
              value={form.message}
              onChange={set('message')}
              placeholder="Tell us how we can help. For payment issues, include your M-Pesa receipt code or card email."
              required
            />
          </div>

          {/* Honeypot */}
          <input
            type="text"
            tabIndex={-1}
            autoComplete="off"
            aria-hidden="true"
            className="hidden"
            value={form.website}
            onChange={set('website')}
          />

          {error && (
            <div className="mt-4 rounded-xl border border-red-500/40 bg-red-950/50 px-3.5 py-2.5 text-xs text-red-200">
              {error}
            </div>
          )}

          <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
            <a
              href={`mailto:${SUPPORT_EMAIL}`}
              className="inline-flex items-center gap-1.5 text-xs text-zinc-400 hover:text-white transition-colors"
            >
              <Mail size={13} />
              <span>Direct email: {SUPPORT_EMAIL}</span>
            </a>
            <button
              type="submit"
              disabled={status === 'sending'}
              className="cinema-primary inline-flex items-center gap-2 cursor-pointer disabled:opacity-60"
            >
              {status === 'sending' ? <Loader2 size={16} className="animate-spin" /> : <Send size={15} />}
              <span>{status === 'sending' ? 'Sending...' : 'Send Message'}</span>
            </button>
          </div>
        </form>
      )}
    </div>
  );

  if (standalone) {
    return (
      <div className="legal-page min-h-screen overflow-y-auto">
        <header className="legal-header">
          <button
            type="button"
            onClick={onClose}
            className="cinema-logo cursor-pointer"
            aria-label="TubeTV home"
          >
            <TubeTVLogo iconSize={26} />
          </button>
          <button
            type="button"
            onClick={onClose}
            className="legal-back inline-flex items-center gap-1.5 cursor-pointer"
          >
            <ArrowLeft size={15} />
            <span>Back to TubeTV</span>
          </button>
        </header>
        <main className="mx-auto max-w-3xl px-4 py-10 md:py-14">{cardBody}</main>
      </div>
    );
  }

  return (
    <div
      className="fixed inset-0 z-[155] flex items-center justify-center bg-black/85 p-3 backdrop-blur-sm"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && onClose) onClose();
      }}
    >
      {cardBody}
    </div>
  );
}
