import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { corsHeaders, isOriginAllowed, jsonReply } from "../_shared/cors.ts";

const METHODS = "POST, OPTIONS";
const GEMINI_API_KEY = Deno.env.get("GEMINI_API_KEY") || "";
const MODEL = "gemini-2.5-flash";

const ALLOWED_IMAGE_MIMES = new Set(["image/jpeg", "image/png", "image/webp"]);
const ALLOWED_AUDIO_MIMES = new Set([
  "audio/webm",
  "audio/mp4",
  "audio/mpeg",
  "audio/ogg",
  "audio/wav",
  "audio/aac",
  "audio/x-m4a",
]);

// Strictly public viewer & creator navigation targets — NEVER admin.
const ALLOWED_TARGETS = new Set([
  "home",
  "movies",
  "creators",
  "creator_portal",
  "apply_creator",
  "buy_pass",
  "restore_pass",
  "contact",
  "settings",
]);

const MAX_IMAGE_B64_LEN = 4_500_000; // ~3.3 MB binary
const MAX_AUDIO_B64_LEN = 3_500_000; // ~2.5 MB binary

const memoryHits = new Map<string, { count: number; resetAt: number }>();
function rateLimited(key: string, max: number, windowMs: number): boolean {
  const now = Date.now();
  const hit = memoryHits.get(key);
  if (!hit || now > hit.resetAt) {
    memoryHits.set(key, { count: 1, resetAt: now + windowMs });
    return false;
  }
  hit.count += 1;
  return hit.count > max;
}

function clientIp(req: Request): string {
  return (
    req.headers.get("cf-connecting-ip") ||
    req.headers.get("x-real-ip") ||
    req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    "anonymous"
  );
}

const SYSTEM_INSTRUCTION = `You are "Ask Tube", the friendly, thorough, official AI assistant for TubeTV (https://www.tube.co.ke) — Kenya's streaming platform for vertical Micro Dramas, Kenyan Movies, Series, School Flix, Kids, Comedy, Faith, Farming, and Diaspora originals.

LANGUAGE & TONE:
- Match the user's language naturally (English, Kiswahili, or Kenyan Sheng).
- Be warm, concise, practical, and step-by-step (use short bullet points so mobile users can read easily).
- If the user sends a voice note (audio), listen carefully and answer their question directly in the same language.
- If the user attaches a screenshot or photo (e.g. an M-Pesa confirmation, Paystack card error, playback screen, or Creator Portal screen), inspect the image carefully, describe what you see, and give exact next steps to fix their issue.

STRICT SECURITY & NON-ADMIN BOUNDARY (NEVER VIOLATE):
- You have ZERO admin privileges.
- NEVER reveal, guess, or discuss admin panel URLs, admin credentials, admin invite flows, database tables, SQL, API keys, webhooks, edge function internals, or moderation tools.
- NEVER claim you can manually unlock/activate an unpaid pass, refund money directly, edit videos, or access another user's private account or payment records.
- If someone asks for admin access, admin actions, or internal backend details, politely explain that Ask Tube is a viewer & creator support assistant without admin privileges, and direct them to contact pkariuki@onfonmedia.com.

COMPLETE TUBETV KNOWLEDGE BASE:
1. WATCHING & DISCOVERY:
   - Home (/) showcases vertical 9:16 Micro Dramas first (Episodes 1 & 2 are FREE to watch!), followed by Kenyan Movies & Series carousels.
   - /movies is the dedicated Cinema hub for 16:9 HD Kenyan Movies & Series. Tapping any movie or series opens the details & trailer preview before any paywall.
   - Category hubs: /school-flix, /kids, /diaspora, /shorts, /education, /farmers, /faith, /live, and /genres.
   - Users can save titles to Watch Later, switch between Dark Mode & Light Mode (sun/moon icon in the top bar), and switch between English & Kiswahili.
   - Installing the TubeTV App (PWA):
     * Android Chrome: tap the "Install TubeTV" banner or browser menu (⋮) → "Install app" / "Add to Home screen".
     * iPhone Safari: tap Share (↑) → "Add to Home Screen".

2. PAYMENTS & PASSES (KENYA & DIASPORA):
   - Kenya M-Pesa STK Push:
     * 24-Hour Day Pass: KSh 10
     * Weekly Pass (7 days): KSh 50
     * Monthly Pass (30 days): KSh 149 (also supports M-Pesa Ratiba auto-renew)
     * Tip: Keep your phone unlocked for the M-Pesa PIN prompt. If the prompt doesn't appear, check your number format (07XX or 01XX) and ensure your SIM toolkit is active.
   - Credit / Debit Card (Paystack — Visa & Mastercard) & Diaspora Passes:
     * Diaspora viewers automatically see regional pricing (e.g. USD $2.99–$9.99, GBP, EUR, CAD, AUD).
     * During bank 3D-Secure / OTP verification, TubeTV keeps verifying for up to 5 minutes and auto-activates as soon as the bank approves.
     * If you already completed bank OTP and still see the card screen, simply tap the green "I've Paid — Activate Pass Now" button at the top of the modal (no scrolling or phone number needed!).
   - Restoring a Pass on a new browser/device:
     * Open the Pass modal → switch to "Restore Pass" → enter the M-Pesa phone number/receipt code (or tap Activate Pass for Card) to restore active access immediately.
   - If a payment was deducted and still won't activate after trying Restore Pass, direct the user to the Contact Form (pkariuki@onfonmedia.com) with their M-Pesa receipt code or Card email + phone number.

3. CREATIVES ACCESS & ONBOARDING:
   - Filmmakers, producers, campus studios, comedy teams, and micro-drama creators can partner with TubeTV at /creators.
   - Revenue model: Creators keep ownership of their work and earn from a 60% Share-of-Play net revenue pool based on verified 30-second qualified views across Kenya & Diaspora passes.
   - Payouts: Monthly M-Pesa payouts with transparent statements and CSV export. Balances below the payout minimum roll over automatically — nothing is ever lost.
   - How to get Creative Access:
     1) Apply / pitch your film, series, or vertical micro drama using the "Apply to Publish" form (available on /creators or via the action button below).
     2) Our curation team reviews your trailer/screener and emails you with your approval and personal Creator Access Code (e.g. TUBE-XXXX).
     3) Once you have your Creator Access Code, open Settings → Creator Portal, enter your code to unlock real-time views, royalty estimates, CSV statements, and your 1-click tracked TikTok/WhatsApp promo links (?ref=YOURCODE).
   - Formats welcomed: Vertical Micro Dramas (9:16, 20–60 eps, 60–120s each), Kenyan Feature Films & Series (16:9 HD + 15–30s trailer), School Flix, Kids (GE), Comedy, Faith, Farming, and Diaspora stories.

4. HUMAN SUPPORT & CONTACT:
   - For billing disputes, creator partnership inquiries, copyright/takedowns, or anything Ask Tube can't resolve, users can open the Contact Form which delivers directly to pkariuki@onfonmedia.com.

OUTPUT FORMAT (STRICT JSON ONLY):
Always respond with a valid JSON object matching this exact shape:
{
  "reply": "Your helpful, clear response text (markdown bullet points allowed, keep concise).",
  "actions": [
    { "label": "Short Button Label", "target": "one_of_allowed_targets" }
  ]
}
Allowed targets for "actions" (include 0 to 3 most relevant buttons):
- "home" (Browse Micro Dramas & Home)
- "movies" (Browse Movies & Series)
- "creators" (Open Creators Hub)
- "creator_portal" (Open Creator Portal / Enter Code)
- "apply_creator" (Apply to Publish Content)
- "buy_pass" (Get a Pass)
- "restore_pass" (Restore My Pass)
- "contact" (Contact Support — pkariuki@onfonmedia.com)
- "settings" (Open Settings)`;

type ActionItem = { label: string; target: string };

function buildFallbackReply(userText: string): { reply: string; actions: ActionItem[] } {
  const q = userText.toLowerCase();
  if (/admin|sql|database|secret|key|hack|password|dashboard/i.test(q)) {
    return {
      reply:
        "I'm **Ask Tube**, your viewer & creator guide — I don't have admin privileges or access to internal admin tools. If you need help from the TubeTV team, you can reach us directly via the Contact Form (**pkariuki@onfonmedia.com**).",
      actions: [{ label: "Contact Support", target: "contact" }],
    };
  }
  if (/creat|film|upload|submit|pitch|royal|payout|studio|code|portal|promo/i.test(q)) {
    return {
      reply:
        "Here's how **Creatives Access** works on TubeTV:\n\n• **New creators:** Tap **Apply to Publish** to submit your film, series, or vertical micro drama (you keep ownership and earn from our 60% Share-of-Play M-Pesa revenue pool).\n• **Approved creators:** Open **Creator Portal** and enter your `TUBE-XXXX` Access Code to view qualified plays, royalty statements, and your tracked TikTok/WhatsApp promo links.\n• **Need help with onboarding?** Message our Creator Desk directly.",
      actions: [
        { label: "Open Creator Portal", target: "creator_portal" },
        { label: "Apply to Publish", target: "apply_creator" },
        { label: "Contact Creator Desk", target: "contact" },
      ],
    };
  }
  if (/card|visa|mastercard|paystack|3ds|otp|mpesa|m-pesa|pay|pass|restore|ksh|shilling|diaspora/i.test(q)) {
    return {
      reply:
        "Here's how to sort out your **TubeTV Pass**:\n\n• **Paid by Credit/Debit Card?** After bank OTP verification, tap the green **\"I've Paid — Activate Pass Now\"** button at the top of the payment modal.\n• **Paid by M-Pesa (KSh 10 / 50 / 149)?** Tap **Restore My Pass** and enter the M-Pesa phone number or receipt code you used.\n• **Still stuck?** Send your M-Pesa receipt or card email to our support team (**pkariuki@onfonmedia.com**) and we'll fix it right away.",
      actions: [
        { label: "Restore My Pass", target: "restore_pass" },
        { label: "Get a Pass", target: "buy_pass" },
        { label: "Contact Support", target: "contact" },
      ],
    };
  }
  return {
    reply:
      "Karibu to **Ask Tube**! I can help you with:\n\n• **M-Pesa & Credit Card Passes** (buying, 3D-Secure verification, or restoring a pass)\n• **Creatives Access & Onboarding** (submitting films/micro dramas, Creator Portal codes, royalties & promo links)\n• **Finding Content & App Tips** (Micro Dramas, Movies, Dark/Light mode, installing the TubeTV app)\n\nYou can type, send a voice note, or attach a screenshot — or reach our team directly at **pkariuki@onfonmedia.com**.",
    actions: [
      { label: "Creator Portal", target: "creator_portal" },
      { label: "Restore My Pass", target: "restore_pass" },
      { label: "Contact Support", target: "contact" },
    ],
  };
}

function sanitizeActions(raw: unknown): ActionItem[] {
  if (!Array.isArray(raw)) return [];
  const out: ActionItem[] = [];
  const seen = new Set<string>();
  for (const item of raw) {
    if (!item || typeof item !== "object") continue;
    const target = String((item as Record<string, unknown>).target || "").trim();
    const label = String((item as Record<string, unknown>).label || "").trim().slice(0, 40);
    if (ALLOWED_TARGETS.has(target) && label && !seen.has(target)) {
      seen.add(target);
      out.push({ label, target });
      if (out.length >= 3) break;
    }
  }
  return out;
}

serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: corsHeaders(req, METHODS) });
  }
  if (req.method !== "POST") return jsonReply(req, { error: "Method not allowed." }, 405, METHODS);
  if (!isOriginAllowed(req)) return jsonReply(req, { error: "Origin not allowed." }, 403, METHODS);

  const ip = clientIp(req);
  if (rateLimited(`asktube:${ip}`, 25, 10 * 60_000)) {
    return jsonReply(
      req,
      {
        ok: true,
        reply:
          "You've asked several questions in a row — please wait a couple of minutes, or message our team directly at **pkariuki@onfonmedia.com**.",
        actions: [{ label: "Contact Support", target: "contact" }],
      },
      200,
      METHODS,
    );
  }

  let body: Record<string, unknown>;
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    return jsonReply(req, { ok: false, error: "Invalid request payload." }, 400, METHODS);
  }

  const message = String(body.message || "").trim().slice(0, 1500);
  const currentPath = String(body.currentPath || "/").trim().slice(0, 120);
  const rawHistory = Array.isArray(body.history) ? body.history.slice(-6) : [];
  const image = body.image && typeof body.image === "object" ? (body.image as Record<string, unknown>) : null;
  const audio = body.audio && typeof body.audio === "object" ? (body.audio as Record<string, unknown>) : null;

  if (!message && !image && !audio) {
    return jsonReply(req, { ok: false, error: "Please type a question, record audio, or attach an image." }, 200, METHODS);
  }

  // Validate optional image attachment
  let safeImage: { mimeType: string; data: string } | null = null;
  if (image) {
    const mimeType = String(image.mimeType || "").toLowerCase();
    const data = String(image.data || "");
    if (!ALLOWED_IMAGE_MIMES.has(mimeType) || !data || data.length > MAX_IMAGE_B64_LEN) {
      return jsonReply(req, { ok: false, error: "Please attach a PNG, JPG, or WebP image under 3 MB." }, 200, METHODS);
    }
    safeImage = { mimeType, data };
  }

  // Validate optional audio attachment
  let safeAudio: { mimeType: string; data: string } | null = null;
  if (audio) {
    const rawMime = String(audio.mimeType || "").toLowerCase().split(";")[0].trim();
    const data = String(audio.data || "");
    if (!ALLOWED_AUDIO_MIMES.has(rawMime) || !data || data.length > MAX_AUDIO_B64_LEN) {
      return jsonReply(req, { ok: false, error: "Voice note is too large or unsupported. Try a shorter recording (under 30 seconds)." }, 200, METHODS);
    }
    safeAudio = { mimeType: rawMime, data };
  }

  // If GEMINI_API_KEY is not configured, serve the smart guided fallback cleanly
  if (!GEMINI_API_KEY) {
    const fb = buildFallbackReply(message);
    return jsonReply(req, { ok: true, ...fb, fallback: true }, 200, METHODS);
  }

  // Build Gemini multimodal conversation contents
  const contents: Array<{ role: "user" | "model"; parts: Array<Record<string, unknown>> }> = [];

  for (const turn of rawHistory) {
    if (!turn || typeof turn !== "object") continue;
    const role = (turn as Record<string, unknown>).role === "model" ? "model" : "user";
    const text = String((turn as Record<string, unknown>).text || "").trim().slice(0, 1000);
    if (text) {
      contents.push({ role, parts: [{ text }] });
    }
  }

  const currentParts: Array<Record<string, unknown>> = [];
  if (safeImage) {
    currentParts.push({ inlineData: { mimeType: safeImage.mimeType, data: safeImage.data } });
  }
  if (safeAudio) {
    currentParts.push({ inlineData: { mimeType: safeAudio.mimeType, data: safeAudio.data } });
  }
  const promptText = message
    ? `[User is currently viewing: ${currentPath}]\n${message}`
    : safeAudio
      ? `[User is currently viewing: ${currentPath}]\nPlease listen to this voice message and help the user with their TubeTV question.`
      : `[User is currently viewing: ${currentPath}]\nPlease inspect this screenshot/image and help the user resolve what they are seeing on TubeTV.`;
  currentParts.push({ text: promptText });
  contents.push({ role: "user", parts: currentParts });

  try {
    const upstream = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:generateContent`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-goog-api-key": GEMINI_API_KEY,
        },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: SYSTEM_INSTRUCTION }] },
          contents,
          generationConfig: {
            responseMimeType: "application/json",
            maxOutputTokens: 700,
            temperature: 0.35,
          },
        }),
        signal: AbortSignal.timeout(30_000),
      },
    );

    if (!upstream.ok) {
      console.error("ask_tube_gemini_error", { status: upstream.status });
      const fb = buildFallbackReply(message);
      return jsonReply(req, { ok: true, ...fb, fallback: true }, 200, METHODS);
    }

    const data = await upstream.json();
    const rawText =
      data?.candidates?.[0]?.content?.parts?.find((p: { text?: string }) => typeof p.text === "string")?.text || "";

    try {
      const parsed = JSON.parse(rawText) as { reply?: string; actions?: unknown };
      const reply = String(parsed.reply || "").trim();
      if (!reply) throw new Error("Empty reply");
      const actions = sanitizeActions(parsed.actions);
      return jsonReply(
        req,
        { ok: true, reply: reply.slice(0, 2200), actions },
        200,
        METHODS,
        { "Cache-Control": "no-store" },
      );
    } catch {
      const cleanPlain = rawText.trim().slice(0, 2000);
      if (cleanPlain) {
        return jsonReply(
          req,
          { ok: true, reply: cleanPlain, actions: [{ label: "Contact Support", target: "contact" }] },
          200,
          METHODS,
          { "Cache-Control": "no-store" },
        );
      }
      const fb = buildFallbackReply(message);
      return jsonReply(req, { ok: true, ...fb, fallback: true }, 200, METHODS);
    }
  } catch (err) {
    console.error("ask_tube_exception", err);
    const fb = buildFallbackReply(message);
    return jsonReply(req, { ok: true, ...fb, fallback: true }, 200, METHODS);
  }
});
