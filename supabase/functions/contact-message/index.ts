import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.1";
import { verifiedAdminId } from "../_shared/admin.ts";
import { corsHeaders, isOriginAllowed, jsonReply } from "../_shared/cors.ts";
import { sha256Hex } from "../_shared/passToken.ts";

const METHODS = "POST, OPTIONS";
const SUPPORT_TO_EMAIL = Deno.env.get("CONTACT_TO_EMAIL") || "pkariuki@onfonmedia.com";
const SUPPORT_FROM_EMAIL = Deno.env.get("CONTACT_FROM_EMAIL") || "TubeTV Support <onboarding@resend.dev>";
const RESEND_API_KEY = Deno.env.get("RESEND_API_KEY") || "";
const MAX_PER_IP_PER_HOUR = 6;

const ALLOWED_TOPICS = new Set([
  "general",
  "payment",
  "creator_access",
  "content_copyright",
  "partnerships",
  "ask_tube_escalation",
]);

const TOPIC_LABELS: Record<string, string> = {
  general: "General Support",
  payment: "Payment / M-Pesa / Card Pass",
  creator_access: "Creator Access & Onboarding",
  content_copyright: "Content / Copyright",
  partnerships: "Business & Partnerships",
  ask_tube_escalation: "Ask Tube Escalation",
};

const memoryHits = new Map<string, { count: number; resetAt: number }>();
function memoryLimited(key: string, max: number): boolean {
  const now = Date.now();
  const hit = memoryHits.get(key);
  if (!hit || now > hit.resetAt) {
    memoryHits.set(key, { count: 1, resetAt: now + 60_000 });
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

function clean(value: unknown, max: number): string {
  return String(value ?? "").replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, " ").trim().slice(0, max);
}

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

async function sendViaResend(params: {
  fullName: string;
  email: string;
  phone: string | null;
  topicLabel: string;
  subject: string;
  message: string;
  source: string;
}): Promise<boolean> {
  if (!RESEND_API_KEY) return false;
  try {
    const html = `
      <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 600px; margin: 0 auto; color: #18181b;">
        <div style="background: #0b0d10; color: #ffffff; padding: 18px 22px; border-radius: 12px 12px 0 0;">
          <strong style="font-size: 16px;">Tube<span style="color: #e50923;">TV</span> Support Desk</strong>
          <div style="font-size: 12px; color: #a1a1aa; margin-top: 4px;">${escapeHtml(params.topicLabel)} · via ${escapeHtml(params.source)}</div>
        </div>
        <div style="border: 1px solid #e4e4e7; border-top: none; padding: 22px; border-radius: 0 0 12px 12px; background: #ffffff;">
          <p style="margin: 0 0 12px;"><strong>From:</strong> ${escapeHtml(params.fullName)} (&lt;${escapeHtml(params.email)}&gt;)</p>
          ${params.phone ? `<p style="margin: 0 0 12px;"><strong>Phone / WhatsApp / M-Pesa:</strong> ${escapeHtml(params.phone)}</p>` : ""}
          <p style="margin: 0 0 12px;"><strong>Subject:</strong> ${escapeHtml(params.subject)}</p>
          <hr style="border: none; border-top: 1px solid #e4e4e7; margin: 16px 0;" />
          <div style="white-space: pre-wrap; line-height: 1.55; font-size: 14px;">${escapeHtml(params.message)}</div>
        </div>
      </div>
    `;
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${RESEND_API_KEY}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from: SUPPORT_FROM_EMAIL,
        to: [SUPPORT_TO_EMAIL],
        reply_to: params.email,
        subject: `[TubeTV ${params.topicLabel}] ${params.subject}`,
        html,
        text: `From: ${params.fullName} <${params.email}>\n${params.phone ? `Phone: ${params.phone}\n` : ""}Topic: ${params.topicLabel}\nSubject: ${params.subject}\n\n${params.message}`,
      }),
      signal: AbortSignal.timeout(15_000),
    });
    if (!res.ok) {
      console.error("contact_resend_failed", { status: res.status });
      return false;
    }
    return true;
  } catch (err) {
    console.error("contact_resend_error", err);
    return false;
  }
}

serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: corsHeaders(req, METHODS) });
  }
  if (req.method !== "POST") return jsonReply(req, { error: "Method not allowed." }, 405, METHODS);
  if (!isOriginAllowed(req)) return jsonReply(req, { error: "Origin not allowed." }, 403, METHODS);

  const supabaseUrl = Deno.env.get("SUPABASE_URL") || "";
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";
  if (!supabaseUrl || !serviceKey) {
    return jsonReply(req, { ok: false, error: "Contact service is not configured." }, 200, METHODS);
  }
  const service = createClient(supabaseUrl, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  const action = String(body.action || "submit");

  // ─── Public: submit a contact message ───
  if (action === "submit") {
    const ip = clientIp(req);
    if (memoryLimited(`contact:${ip}`, 8)) {
      return jsonReply(req, { ok: false, error: "Too many messages right now. Please wait a minute and try again." }, 200, METHODS);
    }

    // Honeypot
    if (clean(body.website, 200)) {
      return jsonReply(req, { ok: true, emailDelivered: false, recipient: SUPPORT_TO_EMAIL }, 200, METHODS);
    }

    const fullName = clean(body.fullName, 120);
    const email = clean(body.email, 200).toLowerCase();
    const phone = clean(body.phone, 40) || null;
    const rawTopic = clean(body.topic, 40);
    const topic = ALLOWED_TOPICS.has(rawTopic) ? rawTopic : "general";
    const subject = clean(body.subject, 160) || TOPIC_LABELS[topic];
    const message = clean(body.message, 4000);
    const source = clean(body.source, 40) || "contact_form";

    if (fullName.length < 2) {
      return jsonReply(req, { ok: false, error: "Please enter your name." }, 200, METHODS);
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) {
      return jsonReply(req, { ok: false, error: "Please enter a valid email address so we can reply to you." }, 200, METHODS);
    }
    if (message.length < 10) {
      return jsonReply(req, { ok: false, error: "Please share a few more details (at least 10 characters)." }, 200, METHODS);
    }

    const ipHash = await sha256Hex(`contact:${ip}`);
    const { count } = await service
      .from("contact_messages")
      .select("id", { count: "exact", head: true })
      .eq("ip_hash", ipHash)
      .gt("created_at", new Date(Date.now() - 3600_000).toISOString());

    if ((count ?? 0) >= MAX_PER_IP_PER_HOUR) {
      return jsonReply(req, { ok: false, error: "You've sent several messages recently. Please wait a bit before sending another." }, 200, METHODS);
    }

    const emailDelivered = await sendViaResend({
      fullName,
      email,
      phone,
      topicLabel: TOPIC_LABELS[topic] || "General Support",
      subject,
      message,
      source,
    });

    const { error } = await service.from("contact_messages").insert({
      full_name: fullName,
      email,
      phone,
      topic,
      subject,
      message,
      source,
      ip_hash: ipHash,
      email_delivered: emailDelivered,
    });

    if (error) {
      console.error("contact_insert_error", error);
      return jsonReply(req, { ok: false, error: "Could not save your message right now. Please try emailing pkariuki@onfonmedia.com directly." }, 200, METHODS);
    }

    return jsonReply(
      req,
      {
        ok: true,
        emailDelivered,
        recipient: SUPPORT_TO_EMAIL,
      },
      200,
      METHODS,
    );
  }

  // ─── Admin-only inbox listing ───
  const adminId = await verifiedAdminId(req);
  if (!adminId) {
    return jsonReply(req, { ok: false, error: "Verified admin access required." }, 403, METHODS);
  }

  if (action === "list") {
    const { data, error } = await service
      .from("contact_messages")
      .select("id, full_name, email, phone, topic, subject, message, source, email_delivered, status, created_at")
      .order("created_at", { ascending: false })
      .limit(100);
    if (error) return jsonReply(req, { ok: false, error: "Could not load contact messages." }, 200, METHODS);
    return jsonReply(req, { ok: true, messages: data || [] }, 200, METHODS);
  }

  return jsonReply(req, { ok: false, error: "Unknown action." }, 400, METHODS);
});
