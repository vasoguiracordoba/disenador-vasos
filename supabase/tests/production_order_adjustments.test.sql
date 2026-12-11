begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;

select plan(28);

insert into public.design_orders (id, order_number, request_hash, customer_name, phone, design, image_path)
values ('f1000000-0000-4000-8000-000000000001', 2147483591, 'test-production-adjustments', 'Prueba', '+5493515550123',
  '{"names":"Ana","cupQuantity":2}', 'test/adjustments.template.png');

select ok(not has_table_privilege('authenticated', 'public.production_order_adjustments', 'select'), 'La lista es privada');
select ok(not has_function_privilege('authenticated', 'public.reserve_production_adjustment(uuid,uuid,integer,text,integer,text[],text)', 'execute'),
  'Una sesión del navegador no puede reservar directamente');

set local role service_role;
select is(public.reserve_production_adjustment('f1000000-0000-4000-8000-000000000002',
  'f1000000-0000-4000-8000-000000000001', 0, 'add', 2, array['Luz'], 'extra-file'),
  false, 'Solo se ajustan pedidos en producción');
update public.design_orders
set status = 'en_produccion', production_folder_id = 'order-folder', production_file_id = 'main-file',
    production_source_revision = updated_at, production_exported_at = now()
where id = 'f1000000-0000-4000-8000-000000000001';
select is(public.reserve_production_adjustment('f1000000-0000-4000-8000-000000000002',
  'f1000000-0000-4000-8000-000000000001', 0, 'add', 2, array['Luz'], 'extra-file'),
  true, 'Reserva un archivo adicional');
select is(public.reserve_production_adjustment('f1000000-0000-4000-8000-000000000003',
  'f1000000-0000-4000-8000-000000000001', 0, 'add', 2, array['Sol'], 'other-file'),
  false, 'Bloquea reservas simultáneas');
select throws_ok(
  $$update public.design_orders set status = 'completado' where id = 'f1000000-0000-4000-8000-000000000001'$$,
  '23514', 'Terminá de guardar el ajuste de producción antes de completar el pedido.', 'No se completa un pedido con cambios pendientes');
update public.production_order_adjustments set done = true where id = 'f1000000-0000-4000-8000-000000000002';
select is(public.reserve_production_adjustment('f1000000-0000-4000-8000-000000000003',
  'f1000000-0000-4000-8000-000000000001', 0, 'reduce', 1, array['Ana'], 'main-file'),
  false, 'Rechaza una revisión anterior');
select is(public.reserve_production_adjustment('f1000000-0000-4000-8000-000000000003',
  'f1000000-0000-4000-8000-000000000001', 1, 'reduce', 1, array['Ana'], 'main-file'),
  true, 'La reducción reserva el archivo principal existente');
update public.production_order_adjustments set done = true where id = 'f1000000-0000-4000-8000-000000000003';
update public.design_orders set status = 'completado' where id = 'f1000000-0000-4000-8000-000000000001';
select ok(not has_function_privilege('authenticated', 'public.finish_production_adjustment(uuid,uuid,uuid)', 'execute'),
  'La sesión del navegador no puede confirmar un ajuste');
select is(public.reserve_production_adjustment('f1000000-0000-4000-8000-000000000004',
  'f1000000-0000-4000-8000-000000000001', 2, 'reduce', 1, '{}', 'main-file'),
  false, 'No se pueden quitar vasos ni nombres de un pedido completado');
select is(public.reserve_production_adjustment('f1000000-0000-4000-8000-000000000004',
  'f1000000-0000-4000-8000-000000000001', 2, 'add', 2, array['Sol'], 'another-extra-file'),
  true, 'El pedido completado admite un PDF adicional');
select is((select status from public.design_orders where id = 'f1000000-0000-4000-8000-000000000001'),
  'completado', 'La reserva no reabre el pedido antes de confirmar la carga');
select throws_ok(
  $$update public.design_orders set status = 'en_produccion', production_source_revision = updated_at
    where id = 'f1000000-0000-4000-8000-000000000001'$$,
  '23514', 'El estado de un pedido completado no se puede cambiar.', 'El cambio de estado directo sigue bloqueado');
select throws_ok(
  $$update public.design_orders set deletion_pending = true where id = 'f1000000-0000-4000-8000-000000000001'$$,
  '23514', 'Terminá de guardar el ajuste de producción antes de eliminar el pedido.', 'No se elimina la carpeta de un pedido con adicionales pendientes');
update public.production_order_adjustments set lease = 'f1000000-0000-4000-8000-000000000005'
where id = 'f1000000-0000-4000-8000-000000000004';
select is(public.finish_production_adjustment('f1000000-0000-4000-8000-000000000001',
  'f1000000-0000-4000-8000-000000000004', 'f1000000-0000-4000-8000-000000000006'),
  null::text, 'Una carga con reserva incorrecta no confirma el ajuste');
select is(public.finish_production_adjustment('f1000000-0000-4000-8000-000000000001',
  'f1000000-0000-4000-8000-000000000004', 'f1000000-0000-4000-8000-000000000005'),
  'en_produccion', 'Confirmar el adicional vuelve a poner el pedido en producción');
select is((select status || '/' || production_folder_id || '/' || production_file_id
  from public.design_orders where id = 'f1000000-0000-4000-8000-000000000001'),
  'en_produccion/order-folder/main-file', 'La reapertura conserva la carpeta y el archivo principal');
select ok((select done from public.production_order_adjustments where id = 'f1000000-0000-4000-8000-000000000004'),
  'El nuevo estado y el adicional se confirman en la misma operación');
update public.design_orders set status = 'completado' where id = 'f1000000-0000-4000-8000-000000000001';
select ok(not has_function_privilege('authenticated', 'public.cancel_production_adjustment(uuid,uuid)', 'execute'),
  'La sesión del navegador no puede cancelar directamente');
select is(public.reserve_production_adjustment('f1000000-0000-4000-8000-000000000007',
  'f1000000-0000-4000-8000-000000000001', 3, 'add', 1, array['Luz'], 'untouched-file'),
  true, 'Se puede reservar un adicional antes de cancelar');
update public.production_order_adjustments set lease = 'f1000000-0000-4000-8000-000000000009', lease_until = now() + interval '5 minutes'
where id = 'f1000000-0000-4000-8000-000000000007';
select is(public.cancel_production_adjustment('f1000000-0000-4000-8000-000000000001', 'f1000000-0000-4000-8000-000000000007'),
  false, 'Una carga activa impide cancelar');
update public.production_order_adjustments set lease = null, lease_until = null
where id = 'f1000000-0000-4000-8000-000000000007';
select is(public.cancel_production_adjustment('f1000000-0000-4000-8000-000000000001', 'f1000000-0000-4000-8000-000000000007'),
  true, 'Antes de escribir en Drive se puede cancelar el adicional');
select is(public.reserve_production_adjustment('f1000000-0000-4000-8000-000000000007',
  'f1000000-0000-4000-8000-000000000001', 4, 'add', 1, array['Luz'], 'untouched-file'),
  false, 'Un reintento tardío no vuelve a reservar el ID cancelado');
do $$
begin
  perform public.reserve_production_adjustment('f1000000-0000-4000-8000-000000000008',
    'f1000000-0000-4000-8000-000000000001', 4, 'add', 1, array['Luz'], 'changed-file');
  update public.production_order_adjustments set drive_write_started = true
  where id = 'f1000000-0000-4000-8000-000000000008';
end;
$$;
select is(public.cancel_production_adjustment('f1000000-0000-4000-8000-000000000001', 'f1000000-0000-4000-8000-000000000008'),
  false, 'Un archivo que pudo escribirse en Drive impide cancelar aun sin reserva activa');
update public.production_order_adjustments set done = true where id = 'f1000000-0000-4000-8000-000000000008';
select is(public.reserve_personalized_production_adjustment('f1000000-0000-4000-8000-000000000010',
  'f1000000-0000-4000-8000-000000000001', 5, 'add', 2, array['Ana','Ana'], 'detailed-file',
  '[{"kind":"team","symbol":"team:19","position":"before"},{"kind":"emoji","symbol":"💜","position":"after"}]'::jsonb),
  true, 'El adicional reserva dos detalles para el mismo texto');
select is((select name_details->1->>'symbol' from public.production_order_adjustments where id = 'f1000000-0000-4000-8000-000000000010'),
  '💜', 'La fila conserva su detalle independiente');
do $$
begin
  perform public.cancel_production_adjustment('f1000000-0000-4000-8000-000000000001','f1000000-0000-4000-8000-000000000010');
end;
$$;
select ok(not exists (select 1 from public.production_order_adjustments where id = 'f1000000-0000-4000-8000-000000000010' and name_details is not null),
  'Al cancelar se descartan los detalles privados');

reset role;
delete from public.design_orders where id = 'f1000000-0000-4000-8000-000000000001';
select is((select count(*) from public.production_order_adjustments where order_id = 'f1000000-0000-4000-8000-000000000001'),
  0::bigint, 'El borrado elimina los ajustes');

select * from finish();
rollback;

