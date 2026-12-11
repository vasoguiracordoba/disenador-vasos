begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;

select plan(14);

insert into public.design_orders
  (id, order_number, request_hash, customer_name, phone, design, image_path, design_revision_source)
values
  ('f0000000-0000-4000-8000-000000000001', 2147483601, 'test-history-1', 'Prueba', '+5493515550123',
   '{"headline":"Versión 1","customerName":"Prueba","customerPhone":"+5493515550123","names":"Ana","cupQuantity":2}', 'test/history-1.template.png', 'cliente'),
  ('f0000000-0000-4000-8000-000000000002', 2147483602, 'test-history-2', 'Prueba', '+5493515550123',
   '{"headline":"Versión A"}', 'test/history-a.template.png', null);

select ok(not has_table_privilege('anon', 'public.order_design_versions', 'select'), 'El historial es privado para visitantes');
select ok(not has_table_privilege('authenticated', 'public.order_design_versions', 'select'), 'La sesión del navegador no lee la tabla directamente');

update public.design_orders set customer_name = 'Contacto vigente'
where id = 'f0000000-0000-4000-8000-000000000001';
select is((select count(*) from public.order_design_versions where order_id = 'f0000000-0000-4000-8000-000000000001'),
  0::bigint, 'Editar el contacto no crea versiones');

set local role service_role;
do $$
begin
  for revision in 2..5 loop
    update public.design_orders
    set design = jsonb_build_object('headline', 'Versión ' || revision, 'names', 'Ana', 'cupQuantity', 2),
        image_path = 'test/history-' || revision || '.template.png',
        design_revision_source = 'equipo'
    where id = 'f0000000-0000-4000-8000-000000000001';
  end loop;
end;
$$;
reset role;

select is((select array_agg(design->>'headline' order by archived_at desc)
  from public.order_design_versions where order_id = 'f0000000-0000-4000-8000-000000000001' and design is not null),
  array['Versión 4', 'Versión 3', 'Versión 2'], 'Quedan las tres versiones anteriores más recientes');
select is((select count(*) from public.order_design_versions where order_id = 'f0000000-0000-4000-8000-000000000001'
  and image_path = 'test/history-1.template.png' and design is null),
  1::bigint, 'La versión más vieja conserva solo la referencia para limpieza');
select ok(not exists (select 1 from public.order_design_versions
  where order_id = 'f0000000-0000-4000-8000-000000000001' and design ?| array['customerName','customerPhone','names','cupQuantity']),
  'El documento archivado omite datos del pedido');

update public.design_orders o
set image_path = v.image_path, design = v.design || '{"names":"Ana","cupQuantity":2}', design_revision_source = 'restauracion'
from public.order_design_versions v
where o.id = v.order_id and o.id = 'f0000000-0000-4000-8000-000000000001' and v.image_path = 'test/history-3.template.png';

select is((select array_agg(design->>'headline' order by archived_at desc)
  from public.order_design_versions where order_id = 'f0000000-0000-4000-8000-000000000001' and design is not null),
  array['Versión 5', 'Versión 4', 'Versión 2'], 'Restaurar conserva la versión que estaba vigente');
select is((select count(*) from public.order_design_versions where order_id = 'f0000000-0000-4000-8000-000000000001'
  and image_path = 'test/history-3.template.png'),
  0::bigint, 'La referencia activa queda fuera de la limpieza');

update public.design_orders
set status = 'en_produccion', production_folder_id = 'test-folder', production_file_id = 'test-file',
    production_source_revision = updated_at, production_exported_at = now()
where id = 'f0000000-0000-4000-8000-000000000001';
select is((select count(*) from public.order_design_versions where order_id = 'f0000000-0000-4000-8000-000000000001' and design is not null),
  0::bigint, 'Al pasar a producción desaparecen todos los documentos históricos');
select is((select image_path from public.design_orders where id = 'f0000000-0000-4000-8000-000000000001'),
  'test/history-3.template.png', 'Producción conserva el arte seleccionado');

update public.design_orders set image_path = 'test/history-b.template.png'
where id = 'f0000000-0000-4000-8000-000000000002';
select is((select count(*) from public.order_design_versions where order_id = 'f0000000-0000-4000-8000-000000000002'),
  0::bigint, 'Una edición de la aplicación anterior no archiva un archivo que será eliminado');
update public.design_orders set image_path = 'test/history-c.template.png', design_revision_source = 'equipo'
where id = 'f0000000-0000-4000-8000-000000000002';
update public.design_orders set status = 'completado'
where id = 'f0000000-0000-4000-8000-000000000002';
select is((select count(*) from public.order_design_versions where order_id = 'f0000000-0000-4000-8000-000000000002' and design is not null),
  0::bigint, 'Completar directamente descarta también las versiones');
select throws_ok($$delete from public.design_orders where id = 'f0000000-0000-4000-8000-000000000002'$$,
  '23503', null, 'El pedido no se puede borrar hasta limpiar sus archivos históricos');

delete from public.order_design_versions where order_id = 'f0000000-0000-4000-8000-000000000002' and design is null;
delete from public.design_orders where id = 'f0000000-0000-4000-8000-000000000002';
select is((select count(*) from public.design_orders where id = 'f0000000-0000-4000-8000-000000000002'),
  0::bigint, 'Se puede eliminar el pedido completado tras limpiar sus versiones');

select * from finish();
rollback;
