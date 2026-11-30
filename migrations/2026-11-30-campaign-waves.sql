-- Saved content for each returning-campaign wave (2026-11-30)
-- One row per (event, audience, wave): the subject, message and early-bird
-- offer most recently sent in that wave, so the admin page can show past
-- waves and start a follow-up from them. Additive only.

create table if not exists public.campaign_waves (
  id          uuid primary key default gen_random_uuid(),
  event_id    uuid not null references public.events(id),
  audience    text not null check (audience in ('registrant', 'sponsor')),
  wave        text not null check (wave ~ '^[a-z0-9][a-z0-9-]{0,39}$'),
  subject     text not null,
  body        text not null,
  -- {"discount_cents": 1000, "deadline": "2027-03-01"} or null
  offer       jsonb,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  unique (event_id, audience, wave)
);
alter table public.campaign_waves enable row level security;
-- No policies: service role only.
