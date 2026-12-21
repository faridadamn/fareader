-- Lexis calendar stores editorial plans, not copies of content_drafts.
-- Apply to Lexis before deploying the admin route.
CREATE TABLE public.content_calendar (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  planned_date date NOT NULL,
  title text NOT NULL CHECK (length(btrim(title)) BETWEEN 1 AND 500),
  channel text NOT NULL CHECK (channel IN ('Threads','Instagram','LinkedIn','FAReader','Other')),
  category text NOT NULL DEFAULT '' CHECK (length(category) <= 100),
  format text NOT NULL DEFAULT '' CHECK (length(format) <= 100),
  objective text NOT NULL DEFAULT '' CHECK (length(objective) <= 300),
  brief text NOT NULL DEFAULT '' CHECK (length(brief) <= 8000),
  cta text NOT NULL DEFAULT '' CHECK (length(cta) <= 500),
  assignee text NOT NULL DEFAULT '' CHECK (length(assignee) <= 150),
  status text NOT NULL DEFAULT 'planned' CHECK (status IN ('planned','production','review','ready','published','cancelled')),
  draft_id uuid REFERENCES public.content_drafts(id) ON DELETE SET NULL,
  version integer NOT NULL DEFAULT 1 CHECK (version > 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX content_calendar_date_idx ON public.content_calendar (planned_date, id);
CREATE INDEX content_calendar_draft_idx ON public.content_calendar (draft_id) WHERE draft_id IS NOT NULL;
ALTER TABLE public.content_calendar ENABLE ROW LEVEL SECURITY;
-- Admin SQL requests are already authorized by FAReader's server-only admin guard.
-- No direct public/anonymous/authenticated Data API access to editorial plans.
REVOKE ALL ON TABLE public.content_calendar FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.content_calendar TO service_role;

