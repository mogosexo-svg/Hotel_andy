-- Hotel Andy · rol finanzas (Aleida) = solo dinero y gastos (pedido del cliente, 9 dic 2026: "solo las partes de gastos
-- y de dinero, nada de insumos ni nada"). Sigue viendo Administración (entradas, ganancia, deudas, cierres de caja) y
-- Gastos (incluido el total de las compras de insumos, que es dinero que salió, vía gastos_resumen security definer).
-- Deja de ver: catálogo de productos, categorías, detalle de facturas de insumos y sus fotos, cuadre por producto,
-- ocupación por cuarto, habitaciones, tipos de habitación y reportes de daños.

-- ── Tablas: finanzas fuera de la lectura directa ──
alter policy lee on productos using (privado.rol_en(hotel_id) in ('duena', 'recepcion'));
alter policy lee on categorias using (privado.rol_en(hotel_id) in ('duena', 'recepcion'));
alter policy lee on compras using (privado.rol_en(hotel_id) in ('duena', 'recepcion'));
alter policy lee on compras_lineas using (privado.rol_en(hotel_id) in ('duena', 'recepcion'));
alter policy lee on habitaciones using (privado.rol_en(hotel_id) in ('duena', 'recepcion', 'limpieza'));
alter policy lee on tipos_habitacion using (privado.rol_en(hotel_id) in ('duena', 'recepcion', 'limpieza'));
alter policy lee on reportes_mantenimiento using (privado.rol_en(hotel_id) in ('duena', 'recepcion', 'limpieza'));

-- ── RPC: cuadre por producto y ocupación por cuarto vuelven a ser solo de la dueña ──
-- Mismo cambio quirúrgico que 20261204000400, al revés: '{duena,finanzas}' → '{duena}'.
do $$
declare f regprocedure; d text;
begin
  foreach f in array array['public.cuadre_dia(uuid, date)', 'public.ocupacion_ingresos(uuid, int)']::regprocedure[] loop
    d := pg_get_functiondef(f);
    if array_length(string_to_array(d, '''{duena,finanzas}'''), 1) <> 2 then
      raise exception '% debería pedir el rol {duena,finanzas} exactamente una vez', f;
    end if;
    execute replace(d, '''{duena,finanzas}''', '''{duena}''');
  end loop;
end $$;

-- ── Fotos: finanzas solo ve las de sus gastos (ya no las facturas de insumos) ──
do $$
begin
  if to_regclass('storage.objects') is null then return; end if;
  drop policy if exists hotel_lee on storage.objects;
  create policy hotel_lee on storage.objects for select to authenticated using (
    bucket_id = 'hotel' and case privado.rol_en(((storage.foldername(name))[1])::uuid)
      when 'duena' then true
      when 'recepcion' then (storage.foldername(name))[2] is distinct from 'gastos'
      when 'finanzas' then (storage.foldername(name))[2] = 'gastos'
      else false end);
end $$;
