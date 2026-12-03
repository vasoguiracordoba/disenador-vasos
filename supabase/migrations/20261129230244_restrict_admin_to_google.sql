create function public.is_vasoguira_admin() returns boolean
language sql stable set search_path = '' as $$
  select coalesce(
    lower(auth.jwt()->>'email') = 'vasoguiracordoba@gmail.com'
    and auth.jwt()->'app_metadata'->>'provider' = 'google'
    and auth.jwt()->>'is_anonymous' is distinct from 'true'
    and auth.jwt()->'amr' @> '[{"method":"oauth"}]'::jsonb,
    false
  );
$$;

revoke all on function public.is_vasoguira_admin() from public;
grant execute on function public.is_vasoguira_admin() to authenticated;

alter policy "Team reads design orders" on public.design_orders
  using ((select public.is_vasoguira_admin()));
alter policy "Team edits design orders" on public.design_orders
  using ((select public.is_vasoguira_admin()))
  with check ((select public.is_vasoguira_admin()));
alter policy "Team views finished previews" on storage.objects
  using (bucket_id = 'finished-designs' and (select public.is_vasoguira_admin()));
