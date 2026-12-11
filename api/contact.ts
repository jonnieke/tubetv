import type { IncomingMessage, ServerResponse } from 'http';

const SUPPORT_TO_EMAIL = process.env.CONTACT_TO_EMAIL || 'pkariuki@onfonmedia.com';
const SUPPORT_FROM_EMAIL = process.env.CONTACT_FROM_EMAIL || 'TubeTV Support <onboarding@resend.dev>';
const RESEND_API_KEY = process.env.RESEND_API_KEY || '';
const SUPABASE_URL = process.env.VITE_SUPABASE_URL || process.env.SUPABASE_URL || '';
const SUPABASE_ANON_KEY = process.env.VITE_SUPABASE_ANON_KEY || process.env.SUPABASE_ANON_KEY || '';

const ALLOWED_TOPICS = new Set([
  'general',
  'payment',
  'creator_access',
  'content_copyright',
  'partnerships',
  'ask_tube_escalation',
]);

const TOPIC_LABELS: Record<string, string> = {
  general: 'General Support',
  payment: 'Payment / M-Pesa / Card Pass',
  creator_access: 'Creator Access & Onboarding',
  content_copyright: 'Content / Copyright',
  partnerships: 'Business & Partnerships',
  ask_tube_escalation: 'Ask Tube Escalation',
};

const hits = new Map<string, { count: number; resetAt: number }>();

function rateLimited(key: string, max: number, windowMs: number): boolean {
  const now = Date.now();
  const hit = hits.get(key);
  if (!hit || now > hit.resetAt) {
    hits.set(key, { count: 1, resetAt: now + windowMs });
    return false;
  }
  hit.count += 1;
  return hit.count > max;
}

function clean(value: unknown, max: number): string {
  return String(value ?? '').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, ' ').trim().slice(0, max);
}

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function readJsonBody(req: IncomingMessage): Promise<Record<string, unknown>> {
  return new Promise((resolve) => {
    let raw = '';
    req.on('data', (chunk) => {
      raw += chunk;
      if (raw.length > 50_000) {
        req.destroy();
      }
    });
    req.on('end', () => {
      try {
        resolve(JSON.parse(raw || '{}') as Record<string, unknown>);
      } catch {
        resolve({});
      }
    });
    req.on('error', () => resolve({}));
  });
}

function sendJson(res: ServerResponse, status: number, payload: Record<string, unknown>) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(payload));
}

export default async function handler(req: IncomingMessage, res: ServerResponse) {
  if (req.method === 'OPTIONS') {
    res.statusCode = 204;
    res.end();
    return;
  }
  if (req.method !== 'POST') {
    sendJson(res, 405, { ok: false, error: 'Method not allowed.' });
    return;
  }

  const ip =
    String(req.headers['x-forwarded-for'] || req.headers['x-real-ip'] || 'anonymous')
      .split(',')[0]
      .trim() || 'anonymous';

  if (rateLimited(`contact:${ip}`, 8, 60 * 60_000)) {
    sendJson(res, 200, {
      ok: false,
      error: "You've sent several messages recently. Please wait a bit before sending another.",
    });
    return;
  }

  const body = await readJsonBody(req);

  // Honeypot
  if (clean(body.website, 200)) {
    sendJson(res, 200, { ok: true, emailDelivered: false, recipient: SUPPORT_TO_EMAIL });
    return;
  }

  const fullName = clean(body.fullName, 120);
  const email = clean(body.email, 200).toLowerCase();
  const phone = clean(body.phone, 40) || null;
  const rawTopic = clean(body.topic, 40);
  const topic = ALLOWED_TOPICS.has(rawTopic) ? rawTopic : 'general';
  const subject = clean(body.subject, 160) || TOPIC_LABELS[topic];
  const message = clean(body.message, 4000);
  const source = clean(body.source, 40) || 'contact_form';

  if (fullName.length < 2) {
    sendJson(res, 200, { ok: false, error: 'Please enter your name.' });
    return;
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) {
    sendJson(res, 200, { ok: false, error: 'Please enter a valid email address so we can reply to you.' });
    return;
  }
  if (message.length < 10) {
    sendJson(res, 200, { ok: false, error: 'Please share a few more details (at least 10 characters).' });
    return;
  }

  let emailDelivered = false;
  const topicLabel = TOPIC_LABELS[topic] || 'General Support';

  if (RESEND_API_KEY) {
    try {
      const html = `
        <div style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;max-width:600px;margin:0 auto;color:#18181b;">
          <div style="background:#0b0d10;color:#fff;padding:18px 22px;border-radius:12px 12px 0 0;">
            <strong style="font-size:16px;">Tube<span style="color:#e50923;">TV</span> Support Desk</strong>
            <div style="font-size:12px;color:#a1a1aa;margin-top:4px;">${escapeHtml(topicLabel)} · via ${escapeHtml(source)}</div>
          </div>
          <div style="border:1px solid #e4e4e7;border-top:none;padding:22px;border-radius:0 0 12px 12px;background:#fff;">
            <p style="margin:0 0 12px;"><strong>From:</strong> ${escapeHtml(fullName)} (&lt;${escapeHtml(email)}&gt;)</p>
            ${phone ? `<p style="margin:0 0 12px;"><strong>Phone / WhatsApp / M-Pesa:</strong> ${escapeHtml(phone)}</p>` : ''}
            <p style="margin:0 0 12px;"><strong>Subject:</strong> ${escapeHtml(subject)}</p>
            <hr style="border:none;border-top:1px solid #e4e4e7;margin:16px 0;" />
            <div style="white-space:pre-wrap;line-height:1.55;font-size:14px;">${escapeHtml(message)}</div>
          </div>
        </div>
      `;
      const resendRes = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${RESEND_API_KEY}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          from: SUPPORT_FROM_EMAIL,
          to: [SUPPORT_TO_EMAIL],
          reply_to: email,
          subject: `[TubeTV ${topicLabel}] ${subject}`,
          html,
          text: `From: ${fullName} <${email}>\n${phone ? `Phone: ${phone}\n` : ''}Topic: ${topicLabel}\nSubject: ${subject}\n\n${message}`,
        }),
        signal: AbortSignal.timeout(15_000),
      });
      emailDelivered = resendRes.ok;
    } catch {
      emailDelivered = false;
    }
  }

  // Also try forwarding to Supabase contact-message Edge Function if deployed (for DB archival)
  if (SUPABASE_URL && SUPABASE_ANON_KEY) {
    try {
      const sbRes = await fetch(`${SUPABASE_URL.replace(/\/$/, '')}/functions/v1/contact-message`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          apikey: SUPABASE_ANON_KEY,
          Authorization: `Bearer ${SUPABASE_ANON_KEY}`,
        },
        body: JSON.stringify({ action: 'submit', fullName, email, phone, topic, subject, message, source }),
        signal: AbortSignal.timeout(8_000),
      });
      if (sbRes.ok) {
        const sbJson = (await sbRes.json().catch(() => ({}))) as { emailDelivered?: boolean };
        if (sbJson.emailDelivered) emailDelivered = true;
      }
    } catch {
      // Non-fatal if Edge Function isn't deployed yet
    }
  }

  sendJson(res, 200, {
    ok: true,
    emailDelivered,
    recipient: SUPPORT_TO_EMAIL,
  });
}
