-- Link help desk tickets to a sponsor, so replies to sponsor emails show who
-- the sponsor is. Nullable; existing tickets are unaffected.

alter table public.help_requests
  add column if not exists sponsor_id uuid references public.sponsors(id) on delete set null;

create index if not exists help_requests_sponsor_id_idx
  on public.help_requests (sponsor_id)
  where sponsor_id is not null;

-- Used by the inbound-email webhook to find an open ticket from the same sender.
create index if not exists help_requests_email_lower_idx
  on public.help_requests (lower(email), created_at desc);
