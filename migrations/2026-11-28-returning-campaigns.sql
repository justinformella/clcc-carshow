-- Returning registrant / sponsor campaigns (2026-11-28)
-- Additive only: one new suppression table, one new send-log table, and
-- nullable columns on promo_codes. Safe to run while the site is live.

begin;

-- 1. Global marketing opt-out list -------------------------------------------
-- Until now an unsubscribe only flagged marketing_prospects, so past
-- registrants and sponsors who unsubscribed were never honoured.
create table if not exists public.email_suppressions (
  email       text primary key check (email = lower(btrim(email))),
  reason      text not null default 'unsubscribe',
  source      text,
  created_at  timestamptz not null default now()
);
alter table public.email_suppressions enable row level security;
-- No policies: only the service role (server routes) reads or writes it.

insert into public.email_suppressions (email, reason, source)
select distinct lower(btrim(email)), 'unsubscribe', 'marketing_prospects backfill'
from public.marketing_prospects
where unsubscribed = true and email is not null and btrim(email) <> ''
on conflict (email) do nothing;

-- 2. Per-campaign send log (also prevents double sends) -----------------------
create table if not exists public.campaign_sends (
  id               uuid primary key default gen_random_uuid(),
  campaign_key     text not null,
  event_id         uuid not null references public.events(id),
  audience         text not null check (audience in ('registrant', 'sponsor')),
  email            text not null check (email = lower(btrim(email))),
  registration_id  uuid references public.registrations(id) on delete set null,
  sponsor_id       uuid references public.sponsors(id) on delete set null,
  promo_code_id    uuid references public.promo_codes(id) on delete set null,
  -- 'sending' is written before the email goes out (claims the recipient so a
  -- second click or a second admin can't double-send); then 'sent' or 'failed'.
  status           text not null default 'sending' check (status in ('sending', 'sent', 'failed')),
  resend_id        text,
  error_message    text,
  sent_at          timestamptz not null default now(),
  unique (campaign_key, email)
);
create index if not exists campaign_sends_event_idx on public.campaign_sends (event_id, campaign_key);
alter table public.campaign_sends enable row level security;
-- No policies: service role only.

-- 3. Early-bird discount codes -------------------------------------------------
-- kind = 'free_car'  : existing behaviour (registration is free, comped)
-- kind = 'early_bird': discount_cents off one car, valid until expires_at,
--                      marked used only once Stripe confirms payment.
alter table public.promo_codes
  add column if not exists kind           text not null default 'free_car',
  add column if not exists discount_cents integer,
  add column if not exists expires_at     timestamptz;

do $$ begin
  alter table public.promo_codes
    add constraint promo_codes_kind_check check (kind in ('free_car', 'early_bird'));
exception when duplicate_object then null; end $$;

do $$ begin
  alter table public.promo_codes
    add constraint promo_codes_discount_check check (
      (kind = 'free_car' and discount_cents is null)
      or (kind = 'early_bird' and discount_cents > 0)
    );
exception when duplicate_object then null; end $$;

commit;
