-- Additive studio migration. Existing calendar plans remain intact.
create table if not exists public.content_ideas (
 id uuid primary key default gen_random_uuid(),
 title text not null check (length(btrim(title)) between 1 and 500),
 category text not null default '',
 objective text not null default '',
 brief text not null default '',
 source_kind text not null check (source_kind in ('original','book','insight','knowledge','research','repo','external')),
 source_id text,
 source_title text not null default '',
 source_url text,
 master_checks jsonb not null default '{}'::jsonb check (jsonb_typeof(master_checks)='object'),
 archived boolean not null default false,
 version integer not null default 1 check (version>0),
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 check ((source_kind='original' and source_url is null) or (source_kind<>'original' and source_url is not null and source_url ~ '^https?://'))
);
create table if not exists public.content_source_catalog (
 id uuid primary key default gen_random_uuid(),
 title text not null,
 category text not null,
 source_url text not null unique check (source_url ~ '^https?://'),
 created_at timestamptz not null default now()
);
alter table public.content_ideas enable row level security;
alter table public.content_source_catalog enable row level security;
revoke all on public.content_ideas, public.content_source_catalog from public, anon, authenticated;
grant select,insert,update,delete on public.content_ideas, public.content_source_catalog to service_role;
alter table public.content_calendar add column if not exists idea_id uuid references public.content_ideas(id) on delete restrict;
alter table public.content_calendar add column if not exists asset_type text;
alter table public.content_calendar add column if not exists checklist jsonb not null default '{}'::jsonb;
alter table public.content_calendar add column if not exists artifact_url text;
alter table public.content_calendar add column if not exists published_url text;
alter table public.content_calendar add column if not exists published_date date;
alter table public.content_calendar add column if not exists metrics jsonb not null default '{}'::jsonb;
alter table public.content_calendar add column if not exists measured_date date;
alter table public.content_calendar add column if not exists production_notes text not null default '';
alter table public.content_calendar alter column planned_date drop not null;
alter table public.content_calendar drop constraint if exists content_calendar_channel_check;
alter table public.content_calendar add constraint content_calendar_channel_check check (channel in ('Threads','Instagram','LinkedIn','FAReader','Other','YouTube','TikTok','Podcast','Facebook','X'));
alter table public.content_calendar add constraint content_calendar_studio_fields_check check (
  (idea_id is null and planned_date is not null) or (idea_id is not null and asset_type is not null)
);
create index if not exists content_calendar_idea_idx on public.content_calendar(idea_id);
create index if not exists content_ideas_updated_idx on public.content_ideas(updated_at desc);
