-- KSH Tag Studio, Phase 2: users and print log.
--
-- Private schema `ksh` (not exposed through the Supabase Data API). The app connects as the
-- least-privilege role `ksh_app` (no DDL, no DELETE). RLS is on for every table as defence in
-- depth; only `ksh_app` has policies, and `anon` / `authenticated` have no grants at all.
-- The login password of `ksh_app` is set outside this file (never committed).

-- Role used by the app at runtime. Created without login here; login + password are set separately.
do $$
begin
  if not exists (select 1 from pg_roles where rolname = 'ksh_app') then
    create role ksh_app nologin noinherit;
  end if;
end
$$;

create schema if not exists ksh;
revoke all on schema ksh from public;
revoke all on schema ksh from anon, authenticated;

-- Staff and admins. Username is stored lower-case; the PIN only as a bcrypt hash.
create table ksh.users (
  id bigint generated always as identity primary key,
  username text not null unique
    constraint users_username_format check (username ~ '^[a-z0-9._-]{3,32}$'),
  display_name text not null default '',
  pin_hash text not null constraint users_pin_hash_present check (pin_hash <> ''),
  role text not null default 'staff' constraint users_role_valid check (role in ('admin', 'staff')),
  disabled boolean not null default false,
  failed_attempts integer not null default 0 constraint users_failed_attempts_nonneg check (failed_attempts >= 0),
  locked_until timestamptz,
  -- Bumped on PIN reset / disable: every older session cookie stops working.
  session_version integer not null default 1,
  last_login_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- One row per "OK / Generate" or "Test print".
create table ksh.print_jobs (
  id bigint generated always as identity primary key,
  user_id bigint not null references ksh.users (id),
  kind text not null constraint print_jobs_kind_valid check (kind in ('print', 'test')),
  -- LabelSpec used for the PDF: {"widthMm":75,"lengthMm":125,"orientation":"horizontal"}
  label jsonb not null,
  item_count integer not null constraint print_jobs_item_count_pos check (item_count > 0),
  label_count integer not null constraint print_jobs_label_count_pos check (label_count > 0),
  created_at timestamptz not null default now()
);
create index print_jobs_user_id_idx on ksh.print_jobs (user_id);
create index print_jobs_created_at_idx on ksh.print_jobs (created_at desc);

-- Snapshot of exactly what was printed, so a job can be downloaded again identically.
create table ksh.print_job_items (
  id bigint generated always as identity primary key,
  job_id bigint not null references ksh.print_jobs (id) on delete cascade,
  position integer not null,
  scan_identifier text not null,
  product_name text not null,
  color text not null default '',
  size text not null default '',
  -- Values as read from the KSH price list (our_price before rounding, e.g. 282.10).
  mrp numeric(10, 2) not null constraint print_job_items_mrp_pos check (mrp > 0),
  our_price numeric(10, 2) not null constraint print_job_items_price_pos check (our_price > 0),
  quantity integer not null constraint print_job_items_quantity_range check (quantity between 1 and 999),
  family text not null constraint print_job_items_family_valid check (family in ('old', 'new')),
  variant_ids text[] not null default '{}',
  constraint print_job_items_job_position_key unique (job_id, position)
);
create index print_job_items_scan_identifier_idx on ksh.print_job_items (scan_identifier);

-- Row Level Security: on everywhere; only the app role has policies.
alter table ksh.users enable row level security;
alter table ksh.print_jobs enable row level security;
alter table ksh.print_job_items enable row level security;

create policy users_app_select on ksh.users for select to ksh_app using (true);
create policy users_app_insert on ksh.users for insert to ksh_app with check (true);
create policy users_app_update on ksh.users for update to ksh_app using (true) with check (true);
create policy print_jobs_app_select on ksh.print_jobs for select to ksh_app using (true);
create policy print_jobs_app_insert on ksh.print_jobs for insert to ksh_app with check (true);
create policy print_job_items_app_select on ksh.print_job_items for select to ksh_app using (true);
create policy print_job_items_app_insert on ksh.print_job_items for insert to ksh_app with check (true);

-- Least privilege: no DELETE, no DDL, nothing for anon / authenticated.
grant usage on schema ksh to ksh_app;
grant select, insert, update on ksh.users to ksh_app;
grant select, insert on ksh.print_jobs to ksh_app;
grant select, insert on ksh.print_job_items to ksh_app;
