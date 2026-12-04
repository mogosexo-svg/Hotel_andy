-- Hotel Andy · el panorama del dinero es solo de la dueña (pedido del cliente, 4 dic 2026): "un apartado que solo
-- pueda ingresar el administrador, en el que consten los cierres de caja y todo lo relacionado al dinero".
-- Recepción sigue cobrando, vendiendo y cerrando su turno (resumen_caja, reporte_caja, cerrar_caja): lo que deja de
-- ver es el historial de cierres, el reporte de un cierre pasado, los márgenes (cuadre_dia), los ingresos
-- (ocupacion_ingresos), el dinero del mes en Inicio y el resumen del período (resumen_admin, nueva).
-- cerrar_caja es security definer y devuelve su fila desde el INSERT ... RETURNING: no depende del SELECT de quien llama.

-- ── Historial de cierres: solo la dueña lo lee ─────────────────────────────
alter policy lee on cierres_caja using (privado.rol_en(hotel_id) = 'duena');

-- ── reporte_cierre: solo la dueña ───────────────────────────────────────────
create or replace function public.reporte_cierre(p_cierre uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare c public.cierres_caja;
begin
  select * into c from public.cierres_caja where id = p_cierre;
  if not found then raise exception 'No encontramos ese cierre'; end if;
  perform privado.exigir_rol(c.hotel_id, '{duena}');
  return privado.reporte_periodo(c.hotel_id, c.desde, c.hasta, c.turno)
    || jsonb_build_object('cierre_id', c.id, 'fecha', c.fecha, 'turno', c.turno);
end $$;

-- ── cuadre_dia (márgenes): solo la dueña. Igual que en 20261201000300_cargos_cuenta.sql ──
create or replace function public.cuadre_dia(p_hotel uuid, p_fecha date default null) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v_dia date := coalesce(p_fecha, privado.hoy());
begin
  perform privado.exigir_rol(p_hotel, '{duena}');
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

-- ── ocupacion_ingresos (ingresos por día): solo la dueña. Igual que en 20261111000400_rpc_panel.sql ──
create or replace function public.ocupacion_ingresos(p_hotel uuid, p_dias int default 30)
returns table (dia date, canal canal_venta, cuartos_ocupados int, cuartos_totales int, ingresos_centavos int)
language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
declare v_total int := (select count(*) from public.habitaciones where hotel_id = p_hotel and activa);
begin
  perform privado.exigir_rol(p_hotel, '{duena}');
  if p_dias not between 1 and 366 then raise exception 'Elige entre 1 y 366 días'; end if;
  return query
    select d.dia, c.canal, count(r.id)::int, v_total,
           coalesce(sum(round(r.total_centavos::numeric / (r.salida - r.entrada))), 0)::int
    from (select g::date as dia from generate_series(privado.hoy() - p_dias + 1, privado.hoy(), interval '1 day') g) d
    cross join unnest(enum_range(null::public.canal_venta)) c (canal)
    left join public.reservas r on r.hotel_id = p_hotel and r.canal = c.canal
      and r.estado in ('confirmada', 'en_curso', 'finalizada') and d.dia >= r.entrada and d.dia < r.salida
    group by d.dia, c.canal
    order by d.dia, c.canal;
end $$;

-- ── resumen_inicio: dinero_mes_centavos = null salvo para la dueña (o el backend de confianza) ──
create or replace function public.resumen_inicio(p_hotel uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_hoy date := privado.hoy();
  v_mes timestamptz := date_trunc('month', now() at time zone 'America/Guayaquil') at time zone 'America/Guayaquil';
  v_ve_dinero boolean := (auth.uid() is null and coalesce(auth.role(), 'service_role') = 'service_role')
    or coalesce(privado.rol_en(p_hotel) = 'duena', false);
begin
  perform privado.exigir_rol(p_hotel, '{duena,recepcion}');
  return (
    select jsonb_build_object(
      'cuartos', count(*),
      'ocupados', count(*) filter (where estado = 'ocupado'),
      'ocupacion_pct', round(100.0 * count(*) filter (where estado = 'ocupado') / nullif(count(*), 0)),
      'por_limpiar', count(*) filter (where estado = 'por_limpiar'),
      'limpiando', count(*) filter (where estado = 'limpiando'),
      'en_arreglo', count(*) filter (where estado = 'mantenimiento'),
      'llegadas_hoy', (select coalesce(jsonb_agg(jsonb_build_object('reserva_id', r.id, 'codigo', r.codigo, 'habitacion', h.numero,
          'huesped', g.nombre, 'personas', r.personas, 'estado', r.estado) order by h.numero), '[]')
        from public.reservas r join public.habitaciones h on h.id = r.habitacion_id left join public.huespedes g on g.id = r.huesped_id
        where r.hotel_id = p_hotel and r.entrada = v_hoy and r.estado in ('prereserva', 'confirmada', 'en_curso')),
      'salidas_hoy', (select coalesce(jsonb_agg(jsonb_build_object('reserva_id', r.id, 'codigo', r.codigo, 'habitacion', h.numero,
          'huesped', g.nombre, 'personas', r.personas, 'estado', r.estado) order by h.numero), '[]')
        from public.reservas r join public.habitaciones h on h.id = r.habitacion_id left join public.huespedes g on g.id = r.huesped_id
        where r.hotel_id = p_hotel and r.salida = v_hoy and r.estado in ('en_curso', 'finalizada')),
      'insumos_bajos', (select coalesce(jsonb_agg(jsonb_build_object('producto_id', p.id, 'nombre', p.nombre, 'stock', p.stock,
          'minimo', p.minimo, 'unidad', p.unidad) order by p.stock / nullif(p.minimo, 0) nulls first), '[]')
        from public.productos p where p.hotel_id = p_hotel and p.activo and (p.stock < 0 or p.stock <= p.minimo)),
      'dinero_mes_centavos', case when v_ve_dinero then
        (select coalesce(sum(monto_centavos), 0) from public.pagos where hotel_id = p_hotel and creado_en >= v_mes)
        + (select coalesce(sum(total_centavos), 0) from public.consumos where hotel_id = p_hotel and anulado_en is null and pagado_en >= v_mes)
        end)
    from public.habitaciones where hotel_id = p_hotel and activa);
end $$;

-- ── resumen_admin: el dinero de un período (fechas de Guayaquil, inclusivo, máx. 366 días). Solo la dueña. ──
-- ingresos/por_dia: lo cobrado, con privado.cobros_caja (la regla de la caja). hospedaje_total: la parte de pagos de
-- reservas (anticipos incluidos). ventas: consumos y cargos no anulados registrados en el período (como cuadre_dia).
-- por_cobrar: saldo de hoy (no depende del período). ocupacion_promedio_pct: noches ocupadas / (cuartos × días).
create function public.resumen_admin(p_hotel uuid, p_desde date, p_hasta date) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_ini timestamptz := p_desde::timestamp at time zone 'America/Guayaquil';
  v_fin timestamptz := (p_hasta + 1)::timestamp at time zone 'America/Guayaquil';
  v_dias int := p_hasta - p_desde + 1;
  v_cuartos int := (select count(*) from public.habitaciones where hotel_id = p_hotel and activa);
begin
  perform privado.exigir_rol(p_hotel, '{duena}');
  if p_desde is null or p_hasta is null then raise exception 'Elige desde y hasta qué fecha'; end if;
  if p_hasta < p_desde then raise exception 'La fecha final tiene que ser igual o posterior a la inicial'; end if;
  if v_dias > 366 then raise exception 'Elige un período de 366 días o menos'; end if;
  return (
    -- cobros_caja cuenta (desde, hasta]: corrido 1 µs queda [inicio del primer día, inicio del día siguiente al último).
    with k as (select *, (hora at time zone 'America/Guayaquil')::date as dia
               from privado.cobros_caja(p_hotel, v_ini - interval '1 microsecond', v_fin - interval '1 microsecond')),
    ci as (select c.*, u.nombre as cerrado_por_nombre from public.cierres_caja c
           left join public.usuarios_hotel u on u.hotel_id = c.hotel_id and u.user_id = c.cerrado_por
           where c.hotel_id = p_hotel and c.fecha between p_desde and p_hasta),
    v as (select c.total_centavos, round(c.cantidad * coalesce(c.costo_unit_centavos, 0))::int as costo
          from public.consumos c
          where c.hotel_id = p_hotel and c.anulado_en is null and c.creado_en >= v_ini and c.creado_en < v_fin),
    s as (select * from privado.saldos_reserva(p_hotel) where saldo_centavos > 0 and estado <> 'cancelada')
    select jsonb_build_object(
      'desde', p_desde, 'hasta', p_hasta,
      'ingresos', jsonb_build_object(
        'total', (select coalesce(sum(total_centavos), 0) from k),
        'por_medio', (select jsonb_agg(jsonb_build_object('medio', m.medio, 'total',
            (select coalesce(sum(total_centavos), 0) from k where k.medio = m.medio)) order by m.medio)
          from unnest(enum_range(null::public.medio_pago)) m (medio))),
      'por_dia', (select jsonb_agg(x order by x.dia) from (select d.dia,
            coalesce(sum(k.total_centavos), 0) as total,
            coalesce(sum(k.total_centavos) filter (where k.medio = 'efectivo'), 0) as efectivo,
            coalesce(sum(k.total_centavos) filter (where k.medio = 'transferencia'), 0) as transferencia,
            coalesce(sum(k.total_centavos) filter (where k.medio = 'tarjeta'), 0) as tarjeta
          from (select g::date as dia from generate_series(p_desde::timestamp, p_hasta::timestamp, interval '1 day') g) d
          left join k on k.dia = d.dia group by d.dia) x),
      'cierres', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'fecha', fecha, 'turno', turno,
            'total', total_centavos, 'efectivo_esperado', efectivo_esperado_centavos,
            'efectivo_contado', efectivo_contado_centavos, 'diferencia', diferencia_centavos,
            'cerrado_por_nombre', cerrado_por_nombre, 'cerrado_en', cerrado_en) order by fecha, hasta) from ci), '[]'),
      'diferencias', (select jsonb_build_object(
            'faltante_total', coalesce(-sum(diferencia_centavos) filter (where diferencia_centavos < 0), 0),
            'sobrante_total', coalesce(sum(diferencia_centavos) filter (where diferencia_centavos > 0), 0),
            'cierres_con_diferencia', count(*) filter (where diferencia_centavos <> 0)) from ci),
      'ventas', (select jsonb_build_object('total', coalesce(sum(total_centavos), 0), 'costo', coalesce(sum(costo), 0),
            'ganancia', coalesce(sum(total_centavos - costo), 0)) from v),
      'hospedaje_total', (select coalesce(sum(total_centavos), 0) from k where cantidad is null),  -- filas de pagos
      'por_cobrar', (select jsonb_build_object('centavos', coalesce(sum(saldo_centavos), 0), 'reservas', count(*)) from s),
      'ocupacion_promedio_pct', (select round(100.0 * count(*) / nullif(v_cuartos * v_dias, 0), 1)
          from generate_series(p_desde::timestamp, p_hasta::timestamp, interval '1 day') g (dia)
          join public.reservas r on r.hotel_id = p_hotel and r.estado in ('confirmada', 'en_curso', 'finalizada')
            and g.dia::date >= r.entrada and g.dia::date < r.salida)));
end $$;

revoke execute on all functions in schema privado from public;
grant execute on function privado.rol_en(uuid), privado.nuevo_codigo() to authenticated, service_role;
revoke execute on function public.resumen_admin(uuid, date, date) from public, anon, authenticated;
grant execute on function public.resumen_admin(uuid, date, date) to authenticated, service_role;
