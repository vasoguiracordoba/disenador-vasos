create function public.restrict_vasoguira_signup(event jsonb)
returns jsonb
language sql
stable
set search_path = ''
as $$
  select case
    when lower(event #>> '{user,email}') = 'vasoguiracordoba@gmail.com'
      and event #>> '{user,app_metadata,provider}' = 'google'
    then '{}'::jsonb
    else '{"error":{"http_code":403,"message":"El acceso está reservado a la cuenta de Google de Vaso Güira."}}'::jsonb
  end;
$$;

revoke all on function public.restrict_vasoguira_signup(jsonb) from public, anon, authenticated;
grant execute on function public.restrict_vasoguira_signup(jsonb) to supabase_auth_admin;
