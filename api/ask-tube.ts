import type { IncomingMessage, ServerResponse } from 'http';

const GEMINI_API_KEY = (process.env.GEMINI_API_KEY || '').trim();
const MODELS = ['gemini-2.5-flash', 'gemini-flash-latest', 'gemini-flash-lite-latest', 'gemini-2.5-pro'];

const ALLOWED_IMAGE_MIMES = new Set(['image/jpeg', 'image/png', 'image/webp']);
const ALLOWED_AUDIO_MIMES = new Set([
  'audio/webm',
  'audio/mp4',
  'audio/mpeg',
  'audio/ogg',
  'audio/wav',
  'audio/aac',
  'audio/x-m4a',
]);

// Strictly public viewer & creator destinations — NEVER admin.
const ALLOWED_TARGETS = new Set([
  'home',
  'movies',
  'creators',
  'creator_portal',
  'apply_creator',
  'buy_pass',
  'restore_pass',
  'contact',
  'settings',
]);

const MAX_IMAGE_B64_LEN = 4_500_000;
const MAX_AUDIO_B64_LEN = 3_500_000;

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

const SYSTEM_INSTRUCTION = `You are "Ask Tube", the friendly, thorough, official AI assistant for TubeTV (https://www.tube.co.ke) — Kenya's streaming platform for vertical Micro Dramas, Kenyan Movies, Series, School Flix, Kids, Comedy, Faith, Farming, and Diaspora originals.

LANGUAGE & TONE:
- Match the user's language naturally (English, Kiswahili, or Kenyan Sheng).
- Be warm, concise, practical, and step-by-step (short bullet points for mobile readability).
- If the user sends a voice note (audio), listen carefully and answer directly in the same language.
- If the user attaches a screenshot or photo (M-Pesa SMS, Paystack card error, playback screen, Creator Portal), inspect it carefully, describe what you see, and give exact next steps.

STRICT SECURITY & NON-ADMIN BOUNDARY (NEVER VIOLATE):
- You have ZERO admin privileges.
- NEVER reveal, guess, or discuss admin panel URLs, admin credentials, admin invite flows, database tables, SQL, API keys, webhooks, or moderation tools.
- NEVER claim you can manually activate unpaid passes, issue refunds, edit videos, or inspect another user's private records.
- If someone asks for admin access or internal actions, politely explain Ask Tube has no admin privileges and direct them to pkariuki@onfonmedia.com.

COMPLETE TUBETV KNOWLEDGE BASE:
1. WATCHING & DISCOVERY:
   - Home (/) showcases vertical 9:16 Micro Dramas first (Episodes 1 & 2 are FREE!), followed by Movies & Series carousels.
   - /movies is the dedicated Cinema hub for 16:9 HD Kenyan Movies & Series (details & trailer preview before paywall).
   - Category hubs: /school-flix, /kids, /diaspora, /shorts, /education, /farmers, /faith, /live, /genres.
   - Watch Later, Dark & Light Mode toggle (sun/moon icon in top bar), English / Kiswahili toggle.
   - Installing TubeTV App (PWA): Android Chrome → "Install app" / "Add to Home screen"; iPhone Safari → Share (↑) → "Add to Home Screen".

2. PAYMENTS & PASSES (KENYA & DIASPORA):
   - Kenya M-Pesa STK Push: KSh 10 (24h Day Pass), KSh 50 (Weekly Pass), KSh 149 (Monthly Pass + Ratiba auto-renew).
   - Credit / Debit Card (Paystack Visa/Mastercard) & Diaspora regional passes ($2.99–$9.99 / GBP / EUR / CAD / AUD): 5-minute 3D-Secure verification window + auto-unlock on bank approval + big green 1-tap "I've Paid — Activate Pass Now" button at the top of the modal (zero scrolling, no phone number needed).
   - Restoring a Pass on a new browser/device: Open Pass modal → "Restore Pass" → enter M-Pesa phone number/receipt (or tap Activate Pass for Card).
   - Billing disputes / deducted payment still not active: Direct to Contact Form (pkariuki@onfonmedia.com) with M-Pesa receipt or Card email.

3. CREATIVES ACCESS & ONBOARDING:
   - Partners & filmmakers apply at /creators or via "Apply to Publish".
   - Revenue model: Creators keep ownership and earn from a 60% Share-of-Play net revenue pool based on verified 30-second qualified views across Kenya & Diaspora passes, paid monthly via M-Pesa (balances below threshold roll over automatically).
   - Approved creators receive a personal Creator Access Code (e.g. TUBE-XXXX) to unlock Settings → Creator Portal (real-time views, royalty statements, CSV export, and 1-click tracked TikTok/WhatsApp promo links ?ref=CODE).
   - Formats welcomed: Vertical Micro Dramas (9:16, 20–60 eps), Kenyan Movies & Series (16:9 HD + 15–30s trailer), School Flix, Kids (GE), Comedy, Faith, Farming, Diaspora.

4. HUMAN SUPPORT:
   - Contact Form delivers directly to pkariuki@onfonmedia.com.

OUTPUT FORMAT (STRICT JSON ONLY):
{
  "reply": "Helpful markdown response (short bullets allowed).",
  "actions": [{ "label": "Short Button Label", "target": "one_of_allowed_targets" }]
}
Allowed targets (0 to 3 most relevant): "home", "movies", "creators", "creator_portal", "apply_creator", "buy_pass", "restore_pass", "contact", "settings".`;

type ActionItem = { label: string; target: string };

function buildGuidedReply(userText: string, hasImage: boolean, hasAudio: boolean): { reply: string; actions: ActionItem[] } {
  const q = userText.toLowerCase();
  if (/admin|sql|database|secret|key|hack|password|dashboard/i.test(q)) {
    return {
      reply:
        "I'm **Ask Tube**, your viewer & creator helper — I have **no admin privileges** and can't access internal admin tools or other users' accounts. For team assistance, please message **pkariuki@onfonmedia.com** via the Contact Form.",
      actions: [{ label: 'Contact Support', target: 'contact' }],
    };
  }
  if (/creat|film|upload|submit|pitch|royal|payout|studio|code|portal|promo|publish/i.test(q)) {
    return {
      reply:
        "Here's everything about **Creatives Access** on TubeTV:\n\n• **Apply to Publish:** Tap **Apply to Publish** to submit your film, series, or vertical micro drama (you keep ownership & earn from our 60% Share-of-Play M-Pesa revenue pool).\n• **Already Approved?** Open **Creator Portal** and enter your `TUBE-XXXX` Access Code to check qualified plays, royalty statements, and tracked TikTok/WhatsApp promo links (`?ref=YOURCODE`).\n• **Bulk catalogue or onboarding question?** Message our Creator Desk directly (**pkariuki@onfonmedia.com**).",
      actions: [
        { label: 'Open Creator Portal', target: 'creator_portal' },
        { label: 'Apply to Publish', target: 'apply_creator' },
        { label: 'Contact Creator Desk', target: 'contact' },
      ],
    };
  }
  if (/card|visa|mastercard|paystack|3ds|otp|mpesa|m-pesa|pay|pass|restore|ksh|shilling|diaspora|paid/i.test(q)) {
    return {
      reply:
        "Here's how to sort out your **TubeTV Pass**:\n\n• **Paid by Credit/Debit Card?** After completing your bank's 3D-Secure OTP, tap the green **\"I've Paid — Activate Pass Now\"** button at the top of the payment modal (no scrolling or phone number needed).\n• **Paid by M-Pesa (KSh 10 / 50 / 149)?** Open **Restore My Pass** and enter the M-Pesa phone number or receipt code you paid with.\n• **Still need help?** Send your M-Pesa receipt or card email to **pkariuki@onfonmedia.com** and we'll activate it for you fast.",
      actions: [
        { label: 'Restore My Pass', target: 'restore_pass' },
        { label: 'Get a Pass', target: 'buy_pass' },
        { label: 'Contact Support', target: 'contact' },
      ],
    };
  }
  if (/install|app|pwa|android|iphone|ios|download|play store/i.test(q)) {
    return {
      reply:
        "You can install **TubeTV** on your phone in 5 seconds (0 MB heavy download!):\n\n• **Android (Chrome):** Tap the **Install TubeTV** banner, or tap the browser menu (**⋮**) → **Install app** / **Add to Home screen**.\n• **iPhone (Safari):** Tap the **Share** button (**↑**) at the bottom → **Add to Home Screen**.\n• You can also switch between **Dark Mode & Light Mode** anytime using the Sun/Moon icon in the top bar!",
      actions: [
        { label: 'Browse Micro Dramas', target: 'home' },
        { label: 'Browse Movies', target: 'movies' },
      ],
    };
  }
  if (hasImage || hasAudio) {
    return {
      reply:
        `Thanks for sharing your ${hasAudio ? 'voice note' : 'screenshot'}! To get the fastest resolution right now:\n\n• **Payment / Pass issue?** Try **Restore My Pass** (or tap **\"I've Paid — Activate Pass Now\"** for Card).\n• **Creator Access / Upload?** Open **Creator Portal** with your \`TUBE-XXXX\` code or tap **Apply to Publish**.\n• **Need our team to review this directly?** Tap **Contact Support** to send the details straight to **pkariuki@onfonmedia.com**.`,
      actions: [
        { label: 'Restore My Pass', target: 'restore_pass' },
        { label: 'Creator Portal', target: 'creator_portal' },
        { label: 'Contact Support', target: 'contact' },
      ],
    };
  }
  return {
    reply:
      "Karibu to **Ask Tube**! Here's what I can help you with:\n\n• **M-Pesa & Credit Card Passes** (KSh 10 Day / KSh 50 Weekly / KSh 149 Monthly, Diaspora passes, 3D-Secure verification & Restore Pass)\n• **Creatives Access** (Applying to publish films/micro dramas, `TUBE-XXXX` Creator Portal, 60% Share-of-Play M-Pesa royalties & promo links)\n• **Watching & App Tips** (Micro Dramas with Ep 1–2 free, Movies `/movies`, Dark/Light Mode, installing the TubeTV app)\n\nAsk anything below or tap a shortcut!",
    actions: [
      { label: 'Creator Portal', target: 'creator_portal' },
      { label: 'Restore My Pass', target: 'restore_pass' },
      { label: 'Contact Support', target: 'contact' },
    ],
  };
}

function sanitizeActions(raw: unknown): ActionItem[] {
  if (!Array.isArray(raw)) return [];
  const out: ActionItem[] = [];
  const seen = new Set<string>();
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const target = String((item as Record<string, unknown>).target || '').trim();
    const label = String((item as Record<string, unknown>).label || '').trim().slice(0, 40);
    if (ALLOWED_TARGETS.has(target) && label && !seen.has(target)) {
      seen.add(target);
      out.push({ label, target });
      if (out.length >= 3) break;
    }
  }
  return out;
}

function readJsonBody(req: IncomingMessage): Promise<Record<string, unknown>> {
  return new Promise((resolve) => {
    const chunks: Buffer[] = [];
    let total = 0;
    req.on('data', (chunk: Buffer) => {
      total += chunk.length;
      if (total > 8_500_000) {
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}') as Record<string, unknown>);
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

  if (rateLimited(`asktube:${ip}`, 25, 10 * 60_000)) {
    sendJson(res, 200, {
      ok: true,
      reply:
        "You've asked several questions in a row — please wait a couple of minutes, or message our team directly at **pkariuki@onfonmedia.com**.",
      actions: [{ label: 'Contact Support', target: 'contact' }],
    });
    return;
  }

  const body = await readJsonBody(req);
  const message = String(body.message || '').trim().slice(0, 1500);
  const currentPath = String(body.currentPath || '/').trim().slice(0, 120);
  const rawHistory = Array.isArray(body.history) ? body.history.slice(-6) : [];
  const image = body.image && typeof body.image === 'object' ? (body.image as Record<string, unknown>) : null;
  const audio = body.audio && typeof body.audio === 'object' ? (body.audio as Record<string, unknown>) : null;

  if (!message && !image && !audio) {
    sendJson(res, 200, { ok: false, error: 'Please type a question, record audio, or attach an image.' });
    return;
  }

  let safeImage: { mimeType: string; data: string } | null = null;
  if (image) {
    const mimeType = String(image.mimeType || '').toLowerCase();
    const data = String(image.data || '');
    if (!ALLOWED_IMAGE_MIMES.has(mimeType) || !data || data.length > MAX_IMAGE_B64_LEN) {
      sendJson(res, 200, { ok: false, error: 'Please attach a PNG, JPG, or WebP image under 3 MB.' });
      return;
    }
    safeImage = { mimeType, data };
  }

  let safeAudio: { mimeType: string; data: string } | null = null;
  if (audio) {
    const rawMime = String(audio.mimeType || '').toLowerCase().split(';')[0].trim();
    const data = String(audio.data || '');
    if (!ALLOWED_AUDIO_MIMES.has(rawMime) || !data || data.length > MAX_AUDIO_B64_LEN) {
      sendJson(res, 200, { ok: false, error: 'Voice note is too large or unsupported. Try a shorter recording (under 30 seconds).' });
      return;
    }
    safeAudio = { mimeType: rawMime, data };
  }

  if (!GEMINI_API_KEY) {
    const guided = buildGuidedReply(message, Boolean(safeImage), Boolean(safeAudio));
    sendJson(res, 200, { ok: true, ...guided, fallback: true });
    return;
  }

  const contents: Array<{ role: 'user' | 'model'; parts: Array<Record<string, unknown>> }> = [];
  for (const turn of rawHistory) {
    if (!turn || typeof turn !== 'object') continue;
    const role = (turn as Record<string, unknown>).role === 'model' ? 'model' : 'user';
    const text = String((turn as Record<string, unknown>).text || '').trim().slice(0, 1000);
    if (text) contents.push({ role, parts: [{ text }] });
  }

  const currentParts: Array<Record<string, unknown>> = [];
  if (safeImage) currentParts.push({ inlineData: { mimeType: safeImage.mimeType, data: safeImage.data } });
  if (safeAudio) currentParts.push({ inlineData: { mimeType: safeAudio.mimeType, data: safeAudio.data } });
  const promptText = message
    ? `[User is currently viewing: ${currentPath}]\n${message}`
    : safeAudio
      ? `[User is currently viewing: ${currentPath}]\nPlease listen to this voice message and help the user with their TubeTV question.`
      : `[User is currently viewing: ${currentPath}]\nPlease inspect this screenshot/image and help the user resolve what they are seeing on TubeTV.`;
  currentParts.push({ text: promptText });
  contents.push({ role: 'user', parts: currentParts });

  try {
    let rawText = '';
    for (const model of MODELS) {
      const genConfig: Record<string, unknown> = {
        responseMimeType: 'application/json',
        maxOutputTokens: 1024,
        temperature: 0.35,
      };
      if (model.startsWith('gemini-2.5')) {
        genConfig.thinkingConfig = { thinkingBudget: 0 };
      }

      const upstream = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-goog-api-key': GEMINI_API_KEY,
          },
          body: JSON.stringify({
            systemInstruction: { parts: [{ text: SYSTEM_INSTRUCTION }] },
            contents,
            generationConfig: genConfig,
          }),
          signal: AbortSignal.timeout(20_000),
        },
      );

      if (!upstream.ok) {
        const errText = await upstream.text().catch(() => '');
        console.error('ask_tube_gemini_error', model, upstream.status, errText.slice(0, 200));
        if (upstream.status === 503 || upstream.status === 429 || upstream.status === 404) {
          continue;
        }
        break;
      }

      const data = await upstream.json();
      rawText =
        data?.candidates?.[0]?.content?.parts?.find((p: { text?: string }) => typeof p.text === 'string')?.text || '';
      if (rawText) break;
    }

    if (!rawText) {
      const guided = buildGuidedReply(message, Boolean(safeImage), Boolean(safeAudio));
      sendJson(res, 200, { ok: true, ...guided, fallback: true });
      return;
    }

    try {
      const parsed = JSON.parse(rawText) as { reply?: string; actions?: unknown };
      const reply = String(parsed.reply || '').trim();
      if (!reply) throw new Error('Empty');
      sendJson(res, 200, { ok: true, reply: reply.slice(0, 2200), actions: sanitizeActions(parsed.actions) });
      return;
    } catch {
      const cleanPlain = rawText.trim().slice(0, 2000);
      if (cleanPlain) {
        sendJson(res, 200, {
          ok: true,
          reply: cleanPlain,
          actions: [{ label: 'Contact Support', target: 'contact' }],
        });
        return;
      }
      const guided = buildGuidedReply(message, Boolean(safeImage), Boolean(safeAudio));
      sendJson(res, 200, { ok: true, ...guided, fallback: true });
    }
  } catch {
    const guided = buildGuidedReply(message, Boolean(safeImage), Boolean(safeAudio));
    sendJson(res, 200, { ok: true, ...guided, fallback: true });
  }
}
