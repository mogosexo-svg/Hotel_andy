-- Hotel Andy · pago con tarjeta de crédito (pedido del cliente, 2 dic 2026). El valor del enum va en
-- 20261202000100_medio_tarjeta.sql (ALTER TYPE ... ADD VALUE no se usa en la misma transacción).
-- La tarjeta, como la transferencia, NO cuenta en el efectivo esperado de la caja. cuadre_dia y reporte_periodo
-- ya separan por medio sin listas fijas (group by / enum_range): no cambian. Comprobantes: siguen siendo transferencia.

-- total_centavos es generada: en PG16 no se cambia la expresión, se recrea (nadie depende de la columna).
alter table cierres_caja add column tarjeta_centavos int not null default 0 check (tarjeta_centavos >= 0);
alter table cierres_caja drop column total_centavos;
alter table cierres_caja add column total_centavos int
  generated always as (efectivo_esperado_centavos + transferencia_centavos + tarjeta_centavos) stored;

-- resumen_caja + tarjeta_centavos.
create or replace function public.resumen_caja(p_hotel uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  t record;
  v_desde timestamptz := privado.desde_caja(p_hotel);
begin
  perform privado.exigir_rol(p_hotel, '{duena,recepcion}');
  select * into t from privado.turno_caja(p_hotel);
  return (
    with m as (select * from privado.movimientos_caja(p_hotel, v_desde, now()))
    select jsonb_build_object(
      'fecha', t.fecha, 'turno', t.turno, 'hora', to_char(t.hora, 'HH24:MI'), 'cerrado', t.cerrado,
      'siguiente', (select jsonb_build_object('fecha', s.fecha, 'turno', s.turno,
        'hora', to_char(privado.hora_cierre(p_hotel, s.turno), 'HH24:MI')) from privado.proximo_cierre(p_hotel) s),
      'horas', jsonb_build_object('tarde', to_char(privado.hora_cierre(p_hotel, 'tarde'), 'HH24:MI'),
                                  'noche', to_char(privado.hora_cierre(p_hotel, 'noche'), 'HH24:MI')),
      'desde', v_desde, 'hasta', now(),
      'efectivo_centavos', coalesce(sum(monto_centavos) filter (where medio = 'efectivo'), 0),
      'transferencia_centavos', coalesce(sum(monto_centavos) filter (where medio = 'transferencia'), 0),
      'tarjeta_centavos', coalesce(sum(monto_centavos) filter (where medio = 'tarjeta'), 0),
      'total_centavos', coalesce(sum(monto_centavos), 0),
      'movimientos_cuenta', count(*),
      'movimientos', coalesce((select jsonb_agg(x order by x.hora desc) from
        (select * from m order by hora desc limit 50) x), '[]'),
      'salidas_registradas', (select count(*) from public.movimientos_insumo mi where mi.hotel_id = p_hotel
        and mi.tipo in ('uso', 'venta') and mi.creado_en > v_desde))
    from m);
end $$;

-- cerrar_caja + tarjeta: la guarda aparte y la línea "Entró" la separa.
create or replace function public.cerrar_caja(p_hotel uuid, p_turno text, p_efectivo_contado_centavos int, p_nota text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  t record;
  v_fecha date;
  v_desde timestamptz;
  v_efectivo int;
  v_transf int;
  v_tarjeta int;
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
         coalesce(sum(monto_centavos) filter (where medio = 'transferencia'), 0),
         coalesce(sum(monto_centavos) filter (where medio = 'tarjeta'), 0)
  into v_efectivo, v_transf, v_tarjeta
  from privado.movimientos_caja(p_hotel, v_desde, now());

  -- Mensaje para WhatsApp. La tarjeta, como la transferencia, no entra al efectivo esperado.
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
    -- Solo los medios con algo (como llegadas/salidas en la línea de habitaciones); sin nada: $0,00.
    'Entró: ' || coalesce(nullif(concat_ws(' · ',
      case when v_efectivo > 0 then privado.dolares(v_efectivo) || ' en efectivo' end,
      case when v_transf > 0 then privado.dolares(v_transf) || ' en transferencias' end,
      case when v_tarjeta > 0 then privado.dolares(v_tarjeta) || ' con tarjeta' end), ''), privado.dolares(0)),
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
    tarjeta_centavos, efectivo_contado_centavos, nota, mensaje)
  values (p_hotel, p_turno, v_fecha, v_desde, now(), v_efectivo, v_transf, v_tarjeta, p_efectivo_contado_centavos, v_nota,
    array_to_string(v_lineas, e'\n'))
  returning * into c;

  -- Este cierre cubre todo lo anterior: resuelve sus avisos y los que hayan quedado atrás.
  update public.alertas set resuelta_en = now()
  where hotel_id = p_hotel and caja_turno is not null and resuelta_en is null
    and (caja_fecha < v_fecha or (caja_fecha = v_fecha and (caja_turno = p_turno or p_turno = 'noche')));

  return to_jsonb(c);
end $$;

-- Salidas del turno: acepta tarjeta.
create or replace function public.registrar_salidas_turno(p_hotel uuid, p_items jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  i jsonb;
  p public.productos;
  v_producto uuid;
  v_cant numeric;
  v_medio public.medio_pago;
  v_consumo uuid;
  v_total int;
  v_ventas int := 0;
  v_items jsonb := '[]';
begin
  perform privado.exigir_rol(p_hotel, '{duena,recepcion}');
  if jsonb_typeof(p_items) is distinct from 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'Anota al menos un producto';
  end if;

  for i in select * from jsonb_array_elements(p_items) loop
    begin
      v_producto := (i ->> 'producto_id')::uuid;
      v_cant := (i ->> 'cantidad')::numeric;
    exception when others then
      raise exception 'Revisa el producto y la cantidad';
    end;
    if v_cant is null or v_cant <= 0 then raise exception 'La cantidad tiene que ser mayor que 0'; end if;
    if nullif(i ->> 'medio', '') is not null and i ->> 'medio' not in ('efectivo', 'transferencia', 'tarjeta') then
      raise exception 'La forma de pago es efectivo, transferencia o tarjeta';
    end if;
    v_medio := nullif(i ->> 'medio', '')::public.medio_pago;

    select * into p from public.productos where id = v_producto and hotel_id = p_hotel and activo;
    if not found then raise exception 'Ese producto no está activo en este hotel'; end if;

    if p.se_vende and v_medio is not null then
      v_consumo := public.registrar_consumo(p.id, v_cant, null, v_medio);
      select total_centavos into v_total from public.consumos where id = v_consumo;
      v_ventas := v_ventas + v_total;
      v_items := v_items || jsonb_build_object('producto_id', p.id, 'producto', p.nombre, 'cantidad', v_cant,
        'tipo', 'venta', 'medio', v_medio, 'total_centavos', v_total, 'consumo_id', v_consumo);
    else
      insert into public.movimientos_insumo (hotel_id, producto_id, tipo, cantidad, nota)
      values (p.hotel_id, p.id, 'uso', -v_cant, 'Salida del turno');
      v_items := v_items || jsonb_build_object('producto_id', p.id, 'producto', p.nombre, 'cantidad', v_cant, 'tipo', 'uso');
    end if;
  end loop;

  return jsonb_build_object('ventas_centavos', v_ventas, 'items', v_items);
end $$;

-- Cobrar pendientes: solo cambia el mensaje (el medio ya es el enum).
create or replace function public.cobrar_pendientes(p_reserva uuid, p_medio medio_pago, p_consumos uuid[] default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  r public.reservas := privado.reserva_para(p_reserva, '{duena,recepcion}');
  v record;
begin
  if r.estado = 'cancelada' then raise exception 'La reserva % está cancelada', r.codigo; end if;
  if p_medio is null then raise exception 'La forma de pago es efectivo, transferencia o tarjeta'; end if;
  select * into v from privado.cobrar_consumos(r.id, p_medio, p_consumos);
  if v.n = 0 then raise exception 'No hay nada pendiente de cobrar'; end if;
  -- Todo o nada: si pidieron algo que ya se cobró o no es de esta reserva, no se cobra a medias.
  if p_consumos is not null and v.n <> (select count(distinct x) from unnest(p_consumos) x) then
    raise exception 'Alguno de esos consumos ya se cobró o no es de esta reserva';
  end if;
  return jsonb_build_object('cobrado_centavos', v.cobrado_centavos, 'n', v.n);
end $$;

revoke execute on all functions in schema privado from public;
grant execute on function privado.rol_en(uuid), privado.nuevo_codigo() to authenticated, service_role;
revoke execute on function public.resumen_caja(uuid), public.cerrar_caja(uuid, text, int, text),
  public.registrar_salidas_turno(uuid, jsonb), public.cobrar_pendientes(uuid, medio_pago, uuid[]) from public, anon, authenticated;
grant execute on function public.resumen_caja(uuid), public.cerrar_caja(uuid, text, int, text),
  public.registrar_salidas_turno(uuid, jsonb), public.cobrar_pendientes(uuid, medio_pago, uuid[]) to authenticated, service_role;
