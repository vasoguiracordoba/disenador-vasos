alter table public.design_orders
  drop constraint design_orders_status_check,
  alter column status set default 'solicitado',
  disable trigger design_orders_updated_at;

update public.design_orders
set status = case when status = 'completo' then 'solicitado' else 'en_revision' end
where status in ('completo', 'incompleto');

-- Historical private drafts stay private and appear as in review to the team.
alter table public.design_orders
  enable trigger design_orders_updated_at,
  add constraint design_orders_status_check
    check (status in ('solicitado', 'en_produccion', 'completado', 'en_revision', 'borrador'));
