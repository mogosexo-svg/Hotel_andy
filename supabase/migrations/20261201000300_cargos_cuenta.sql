-- Hotel Andy · cargos extra a la cuenta de la estadía ("Toalla extraviada $10", "Excedente") y cuenta tipo factura
-- (pedido del cliente, 1 dic 2026). Un cargo es un consumo: entra al saldo, se cobra en el check-out, sale en el
-- reporte de caja y se anula con anular_consumo. Cargo libre = sin producto (no toca inventario).

alter table consumos
  alter column producto_id drop not null,
  add column concepto text,
  add constraint consumo_producto_o_concepto check (
    (producto_id is not null or concepto is not null)
    and (concepto is null or (btrim(concepto) <> '' and char_length(concepto) <= 80)));

-- Nombre que se muestra: el concepto escrito gana (un cargo con producto dice "Toalla extraviada", no "Toallas").

-- ── RPC ─────────────────────────────────────────────────────────────────────

-- Cargo a la cuenta de una reserva (no cancelada; también finalizada: la toalla se descubre al limpiar).
-- Con p_producto descuenta esa cantidad del inventario como `uso`. Queda cargado a la habitación (medio null).
create function public.agregar_cargo(p_reserva uuid, p_concepto text, p_precio_unitario_centavos int,
  p_cantidad numeric default 1, p_producto uuid default null) returns public.consumos
language plpgsql security definer set search_path = '' as $$
declare
  r public.reservas := privado.reserva_para(p_reserva, '{duena,recepcion}');
  v_concepto text := btrim(p_concepto);
  p public.productos;
  c public.consumos;
begin
  if r.estado = 'cancelada' then raise exception 'La reserva % está cancelada: no se le pueden agregar cargos', r.codigo; end if;
  if coalesce(v_concepto, '') = '' then raise exception 'Escribe qué se está cobrando'; end if;
  if char_length(v_concepto) > 80 then raise exception 'El concepto puede tener hasta 80 letras'; end if;
  if p_precio_unitario_centavos is null or p_precio_unitario_centavos <= 0 then raise exception 'El precio tiene que ser mayor que 0'; end if;
  if p_cantidad is null or p_cantidad <= 0 then raise exception 'La cantidad tiene que ser mayor que 0'; end if;
  if p_producto is not null then
    select * into p from public.productos where id = p_producto and hotel_id = r.hotel_id and activo;
    if not found then raise exception 'Ese producto no está activo en este hotel'; end if;
  end if;

  insert into public.consumos (hotel_id, producto_id, concepto, cantidad, precio_unit_centavos, costo_unit_centavos, reserva_id)
  values (r.hotel_id, p.id, v_concepto, p_cantidad, p_precio_unitario_centavos,
    case when p.id is null then 0 else p.precio_compra_centavos end, r.id)  -- libre: sin costo
  returning * into c;
  if p.id is not null then
    insert into public.movimientos_insumo (hotel_id, producto_id, tipo, cantidad, consumo_id, nota)
    values (r.hotel_id, p.id, 'uso', -p_cantidad, c.id, v_concepto);
  end if;
  return c;
end $$;

-- Anular: el cargo libre no devuelve stock (no lo tomó).
create or replace function public.anular_consumo(p_consumo uuid, p_motivo text default null) returns void
language plpgsql security definer set search_path = '' as $$
declare c public.consumos;
begin
  select * into c from public.consumos where id = p_consumo for update;
  if not found then raise exception 'No encontramos esa venta'; end if;
  perform privado.exigir_rol(c.hotel_id, '{duena,recepcion}');
  if c.anulado_en is not null then raise exception 'Esa venta ya está anulada'; end if;
  update public.consumos set anulado_en = now(), anulado_por = auth.uid(), motivo_anulacion = p_motivo where id = c.id;
  if c.producto_id is not null then
    insert into public.movimientos_insumo (hotel_id, producto_id, tipo, cantidad, consumo_id, nota)
    values (c.hotel_id, c.producto_id, 'anulacion', c.cantidad, c.id, coalesce(p_motivo, 'Venta anulada'));
  end if;
end $$;

-- Cuenta tipo factura: campos de siempre + items (hospedaje primero, luego consumos y cargos no anulados, pagados o no)
-- y el desglose de IVA del reporte de caja (por línea: valor = round(total / (1 + pct/100)), iva = total − valor).
create or replace function public.cuenta_reserva(p_reserva uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  r public.reservas := privado.reserva_para(p_reserva, '{duena,recepcion}');
  v_pagado int := (select coalesce(sum(monto_centavos), 0) from public.pagos where reserva_id = r.id);
  v_pendientes jsonb;
  v_pend int;
  v_items jsonb;
  v_subtotal int;
  v_total int;
begin
  select coalesce(jsonb_agg(jsonb_build_object('id', c.id, 'producto', coalesce(c.concepto, p.nombre), 'cantidad', c.cantidad,
           'total_centavos', c.total_centavos, 'creado_en', c.creado_en) order by c.creado_en), '[]'),
         coalesce(sum(c.total_centavos), 0)
  into v_pendientes, v_pend
  from public.consumos c left join public.productos p on p.id = c.producto_id
  where c.reserva_id = r.id and c.medio is null and c.anulado_en is null;

  with l as (
    select 0 as orden, 'hospedaje' as tipo, null::uuid as id,
      format('Hospedaje · %s %s · habitación %s', r.salida - r.entrada,
        case when r.salida - r.entrada = 1 then 'noche' else 'noches' end, h.numero) as concepto,
      1::numeric as cantidad, r.total_centavos as precio_unitario, r.total_centavos as total,
      r.total_centavos is not null and v_pagado >= r.total_centavos as pagado,  -- los pagos de la reserva son del hospedaje
      r.creado_en, privado.iva_pct(r.hotel_id, 'hospedaje_pct') as pct
    from public.habitaciones h where h.id = r.habitacion_id
    union all
    select 1, case when c.concepto is null then 'consumo' else 'cargo' end, c.id, coalesce(c.concepto, p.nombre),
      c.cantidad, c.precio_unit_centavos, c.total_centavos, c.medio is not null, c.creado_en,
      privado.iva_pct(r.hotel_id, 'consumos_pct')
    from public.consumos c left join public.productos p on p.id = c.producto_id
    where c.reserva_id = r.id and c.anulado_en is null)
  select jsonb_agg(jsonb_build_object('tipo', tipo, 'id', id, 'concepto', concepto, 'cantidad', cantidad,
           'precio_unitario', precio_unitario, 'total', total, 'pagado', pagado, 'creado_en', creado_en)
           order by orden, creado_en, id),
         coalesce(sum(round(coalesce(total, 0) / (1 + pct / 100))), 0),
         coalesce(sum(total), 0)
  into v_items, v_subtotal, v_total
  from l;

  return jsonb_build_object('total_centavos', r.total_centavos, 'pagado_centavos', v_pagado,
    'consumos_pendientes', v_pendientes, 'consumos_pendientes_centavos', v_pend,
    'saldo_centavos', coalesce(r.total_centavos, 0) + v_pend - v_pagado,
    'items', coalesce(v_items, '[]'), 'subtotal', v_subtotal, 'iva', v_total - v_subtotal, 'total_cuenta', v_total);
end $$;

-- Cuadre del día: el cargo va en la categoría "Cargos" (el libre, sin costo).
create or replace function public.cuadre_dia(p_hotel uuid, p_fecha date default null) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v_dia date := coalesce(p_fecha, privado.hoy());
begin
  perform privado.exigir_rol(p_hotel, '{duena,recepcion}');
  return (
    with c as (
      select c.*, coalesce(c.concepto, p.nombre) as producto,
             case when c.concepto is not null then 'Cargos' else k.nombre end as categoria,
             round(c.cantidad * coalesce(c.costo_unit_centavos, 0))::int as costo
      from public.consumos c
      left join public.productos p on p.id = c.producto_id
      left join public.categorias k on k.id = p.categoria_id
      where c.hotel_id = p_hotel and c.anulado_en is null and (c.creado_en at time zone 'America/Guayaquil')::date = v_dia
    )
    select jsonb_build_object(
      'fecha', v_dia,
      'total_centavos', coalesce(sum(total_centavos), 0),
      'costo_centavos', coalesce(sum(costo), 0),
      'margen_centavos', coalesce(sum(total_centavos - costo), 0),
      'sin_costo', count(*) filter (where costo_unit_centavos is null),
      'por_producto', coalesce((select jsonb_agg(x order by x.total_centavos desc) from (
        select producto, categoria, sum(cantidad) as cantidad, sum(total_centavos) as total_centavos,
               sum(total_centavos - costo) as margen_centavos from c group by producto, categoria) x), '[]'),
      'por_categoria', coalesce((select jsonb_agg(x order by x.total_centavos desc) from (
        select categoria, sum(total_centavos) as total_centavos from c group by categoria) x), '[]'),
      'por_medio', coalesce((select jsonb_agg(x order by x.medio) from (
        select coalesce(medio::text, 'al_cuarto') as medio, sum(total_centavos) as total_centavos from c group by 1) x), '[]'))
    from c);
end $$;

-- Cobros de caja (resumen, cierre y reporte): el cargo sale con su concepto y el IVA de consumos.
create or replace function privado.cobros_caja(p_hotel uuid, p_desde timestamptz, p_hasta timestamptz)
returns table (hora timestamptz, detalle text, medio public.medio_pago, total_centavos int, iva_pct numeric,
  reserva_id uuid, habitacion text, personas int, cliente text, concepto text, cantidad numeric)
language sql stable security definer set search_path = '' as $$
  select p.creado_en, format('Pago reserva %s · cuarto %s', r.codigo, h.numero), p.medio, p.monto_centavos,
    privado.iva_pct(p_hotel, 'hospedaje_pct'), r.id, h.numero, r.personas, coalesce(g.nombre, 'Consumidor final'),
    -- Antes de entrar (sin check-in o pagado antes) es anticipo; después, hospedaje.
    case when r.check_in_en is null or p.creado_en < r.check_in_en then 'Anticipo' else 'Hospedaje' end, null::numeric
  from public.pagos p join public.reservas r on r.id = p.reserva_id join public.habitaciones h on h.id = r.habitacion_id
  left join public.huespedes g on g.id = r.huesped_id
  where p.hotel_id = p_hotel and p.creado_en > p_desde and p.creado_en <= p_hasta
  union all
  select c.pagado_en, format('%s %s', replace(trim_scale(c.cantidad)::text, '.', ','),
      privado.plural(coalesce(c.concepto, pr.nombre), c.cantidad))
    || coalesce(' · cuarto ' || h.numero, ''), c.medio, c.total_centavos,
    privado.iva_pct(p_hotel, 'consumos_pct'), r.id, h.numero, r.personas, coalesce(g.nombre, 'Consumidor final'),
    coalesce(c.concepto, pr.nombre), c.cantidad
  from public.consumos c left join public.productos pr on pr.id = c.producto_id
  left join public.reservas r on r.id = c.reserva_id left join public.habitaciones h on h.id = r.habitacion_id
  left join public.huespedes g on g.id = r.huesped_id
  where c.hotel_id = p_hotel and c.anulado_en is null and c.medio is not null
    and c.pagado_en > p_desde and c.pagado_en <= p_hasta
$$;

-- Cierre de caja: igual que en …20261123000100_cierres_caja.sql; la línea "Ventas" incluye los cargos por su concepto.
create or replace function public.cerrar_caja(p_hotel uuid, p_turno text, p_efectivo_contado_centavos int, p_nota text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  t record;
  v_fecha date;
  v_desde timestamptz;
  v_efectivo int;
  v_transf int;
  v_nota text := nullif(trim(p_nota), '');
  v_local timestamp := now() at time zone 'America/Guayaquil';
  v_lineas text[];
  v_dif int;
  v_ventas text;
  v_ventas_total int;
  v_ocupadas int;
  v_cuartos int;
  v_llegadas int;
  v_salidas int;
  v_quien text;
  c public.cierres_caja;
begin
  perform privado.exigir_rol(p_hotel, '{duena,recepcion}');
  if p_turno is null or p_turno not in ('tarde', 'noche') then raise exception 'Elige el cierre: tarde o noche'; end if;
  if p_efectivo_contado_centavos is null or p_efectivo_contado_centavos < 0 then
    raise exception 'Escribe cuánto efectivo hay contado en la caja';
  end if;
  perform 1 from public.hoteles where id = p_hotel for update;  -- un cierre a la vez por hotel
  if not found then raise exception 'No encontramos ese hotel'; end if;

  select * into t from privado.turno_caja(p_hotel);
  v_fecha := case when p_turno = t.turno then t.fecha else privado.hoy() end;
  if exists (select 1 from public.cierres_caja where hotel_id = p_hotel and fecha = v_fecha and turno = p_turno) then
    raise exception 'El cierre de la % ya se hizo hoy', p_turno;
  end if;
  if p_turno = 'tarde' and exists (select 1 from public.cierres_caja where hotel_id = p_hotel and fecha = v_fecha and turno = 'noche') then
    raise exception 'El cierre de la noche ya se hizo: lo de la tarde quedó incluido ahí';
  end if;

  v_desde := privado.desde_caja(p_hotel);
  select coalesce(sum(monto_centavos) filter (where medio = 'efectivo'), 0),
         coalesce(sum(monto_centavos) filter (where medio = 'transferencia'), 0)
  into v_efectivo, v_transf
  from privado.movimientos_caja(p_hotel, v_desde, now());

  -- Mensaje para WhatsApp
  v_dif := p_efectivo_contado_centavos - v_efectivo;
  select string_agg(format('%s %s', replace(trim_scale(x.cant)::text, '.', ','), privado.plural(x.nombre, x.cant)), ', '
           order by x.cant desc, x.nombre),
         sum(x.total)
  into v_ventas, v_ventas_total
  from (select coalesce(cs.concepto, pr.nombre) as nombre, sum(cs.cantidad) as cant, sum(cs.total_centavos)::int as total
        from public.consumos cs left join public.productos pr on pr.id = cs.producto_id
        where cs.hotel_id = p_hotel and cs.anulado_en is null and cs.creado_en > v_desde and cs.creado_en <= now()
        group by 1) x;
  select count(*) filter (where estado = 'ocupado'), count(*) into v_ocupadas, v_cuartos
  from public.habitaciones where hotel_id = p_hotel and activa;
  select count(*) filter (where entrada = privado.hoy() and estado in ('prereserva', 'confirmada')),
         count(*) filter (where salida = privado.hoy() and estado = 'en_curso')
  into v_llegadas, v_salidas
  from public.reservas where hotel_id = p_hotel;
  select nombre into v_quien from public.usuarios_hotel where hotel_id = p_hotel and user_id = auth.uid();

  v_lineas := array[
    format('*Cierre de la %s · %s · %s %s %s, %s*', p_turno, (select nombre from public.hoteles where id = p_hotel),
      (array['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb'])[extract(dow from v_local)::int + 1],
      extract(day from v_local)::int,
      (array['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'])[extract(month from v_local)::int],
      to_char(v_local, 'HH24:MI')),
    format('Entró: %s (efectivo %s · transferencias %s)', privado.dolares(v_efectivo + v_transf),
      privado.dolares(v_efectivo), privado.dolares(v_transf)),
    format('Caja: contado %s, %s', privado.dolares(p_efectivo_contado_centavos), case
      when v_dif = 0 then 'cuadra'
      when v_dif < 0 then 'faltan ' || privado.dolares(-v_dif)
      else 'sobran ' || privado.dolares(v_dif) end)];
  if v_ventas is not null then
    v_lineas := v_lineas || format('Ventas: %s (%s)', v_ventas, privado.dolares(v_ventas_total));
  end if;
  v_lineas := v_lineas || (format('Habitaciones: %s %s de %s', v_ocupadas, case when v_ocupadas = 1 then 'ocupada' else 'ocupadas' end, v_cuartos) || case
    when v_llegadas + v_salidas = 0 then ''
    else ' · ' || concat_ws(' y ',
        case when v_llegadas > 0 then v_llegadas || case when v_llegadas = 1 then ' llegada' else ' llegadas' end end,
        case when v_salidas > 0 then v_salidas || case when v_salidas = 1 then ' salida' else ' salidas' end end)
      || case when v_llegadas + v_salidas = 1 then ' pendiente hoy' else ' pendientes hoy' end
    end);
  if v_quien is not null then v_lineas := v_lineas || ('Cerró: ' || v_quien); end if;
  if v_nota is not null then v_lineas := v_lineas || ('Nota: ' || regexp_replace(v_nota, '\s+', ' ', 'g')); end if;

  insert into public.cierres_caja (hotel_id, turno, fecha, desde, hasta, efectivo_esperado_centavos, transferencia_centavos,
    efectivo_contado_centavos, nota, mensaje)
  values (p_hotel, p_turno, v_fecha, v_desde, now(), v_efectivo, v_transf, p_efectivo_contado_centavos, v_nota,
    array_to_string(v_lineas, e'\n'))
  returning * into c;

  -- Este cierre cubre todo lo anterior: resuelve sus avisos y los que hayan quedado atrás.
  update public.alertas set resuelta_en = now()
  where hotel_id = p_hotel and caja_turno is not null and resuelta_en is null
    and (caja_fecha < v_fecha or (caja_fecha = v_fecha and (caja_turno = p_turno or p_turno = 'noche')));

  return to_jsonb(c);
end $$;

revoke execute on all functions in schema privado from public;
grant execute on function privado.rol_en(uuid), privado.nuevo_codigo() to authenticated, service_role;
revoke execute on function public.agregar_cargo(uuid, text, int, numeric, uuid) from public, anon, authenticated;
grant execute on function public.agregar_cargo(uuid, text, int, numeric, uuid) to authenticated, service_role;
