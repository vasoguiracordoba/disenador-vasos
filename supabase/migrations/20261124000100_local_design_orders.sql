create table public.design_orders (
  id uuid primary key default gen_random_uuid(),
  request_hash text not null unique,
  tracking_code text not null unique default ('VG-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 12))),
  created_at timestamptz not null default now(),
  customer_name text not null,
  phone text not null,
  status text not null default 'completo' check (status in ('borrador','incompleto','completo')),
  design jsonb not null,
  image_path text not null,
  notified_at timestamptz,
  notification_claimed_at timestamptz
);
alter table public.design_orders enable row level security;
revoke all on public.design_orders from public, anon, authenticated;
grant select (id, tracking_code, created_at, customer_name, phone, status, design, image_path, notified_at)
  on public.design_orders to authenticated;
grant update (status, customer_name, phone, design) on public.design_orders to authenticated;
grant all on public.design_orders to service_role;

create policy "Team reads design orders" on public.design_orders for select to authenticated
using ((select auth.jwt())->'app_metadata'->>'vasoguira_role' = 'equipo');
create policy "Team edits design orders" on public.design_orders for update to authenticated
using ((select auth.jwt())->'app_metadata'->>'vasoguira_role' = 'equipo')
with check ((select auth.jwt())->'app_metadata'->>'vasoguira_role' = 'equipo');

insert into storage.buckets (id,name,public,file_size_limit,allowed_mime_types)
values ('finished-designs','finished-designs',false,4194304,array['image/png']);
create policy "Team views finished previews" on storage.objects for select to authenticated
using (bucket_id='finished-designs' and (select auth.jwt())->'app_metadata'->>'vasoguira_role'='equipo');
