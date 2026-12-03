insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('order-transfers', 'order-transfers', false, 4194304, array['application/octet-stream']);

create table public.order_transfers (
  id uuid primary key,
  scope text not null,
  actor text not null,
  size_bytes integer not null check (size_bytes between 1 and 62914560),
  expires_at timestamptz not null default (now() + interval '125 minutes')
);

alter table public.order_transfers enable row level security;
revoke all on public.order_transfers from public, anon, authenticated;
grant select, delete on public.order_transfers to service_role;
create index on public.order_transfers (expires_at);

create function public.reserve_order_transfer(transfer_id uuid, transfer_scope text, transfer_actor text, transfer_size integer)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  parts integer := (transfer_size + 4194303) / 4194304;
begin
  perform pg_catalog.pg_advisory_xact_lock(52260123);
  if (select count(*) from public.order_transfers where actor = transfer_actor) >= 6 then
    return false;
  end if;
  if transfer_scope like 'design:%' and parts + (
    select coalesce(sum((size_bytes + 4194303) / 4194304), 0) from public.order_transfers where scope like 'design:%'
  ) > 60 then
    return false;
  end if;
  if transfer_scope like 'pdf:%' and parts + (
    select coalesce(sum((size_bytes + 4194303) / 4194304), 0) from public.order_transfers where scope like 'pdf:%'
  ) > 45 then
    return false;
  end if;
  insert into public.order_transfers (id, scope, actor, size_bytes)
  values (transfer_id, transfer_scope, transfer_actor, transfer_size);
  return true;
end;
$$;

revoke all on function public.reserve_order_transfer(uuid, text, text, integer) from public, anon, authenticated;
grant execute on function public.reserve_order_transfer(uuid, text, text, integer) to service_role;
