-- Contact system inbox for inquiries sent to pkariuki@onfonmedia.com (and Ask Tube escalations).
CREATE TABLE IF NOT EXISTS public.contact_messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  full_name text NOT NULL,
  email text NOT NULL,
  phone text,
  topic text NOT NULL DEFAULT 'general',
  subject text NOT NULL,
  message text NOT NULL,
  source text NOT NULL DEFAULT 'contact_form',
  ip_hash text,
  email_delivered boolean NOT NULL DEFAULT false,
  status text NOT NULL DEFAULT 'new' CHECK (status IN ('new', 'read', 'replied', 'archived')),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_contact_messages_created_at
  ON public.contact_messages (created_at DESC);

CREATE INDEX IF NOT EXISTS idx_contact_messages_ip_hash_created
  ON public.contact_messages (ip_hash, created_at DESC);

ALTER TABLE public.contact_messages ENABLE ROW LEVEL SECURITY;

-- Only service role (Edge Functions) writes or reads directly; no anonymous table access.
DROP POLICY IF EXISTS "No direct anon access to contact_messages" ON public.contact_messages;
CREATE POLICY "No direct anon access to contact_messages"
  ON public.contact_messages
  FOR ALL
  USING (false)
  WITH CHECK (false);
