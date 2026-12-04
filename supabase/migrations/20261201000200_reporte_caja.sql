-- Hotel Andy · reporte de ventas del cierre (como el de su sistema de facturación), IVA desglosado, horas de cierre
-- editables por la dueña y resumen_caja que sigue vivo después del cierre de la noche (pedido del cliente, 1 dic 2026).

-- ── IVA (hoteles.reglas.iva) ────────────────────────────────────────────────
-- Porcentaje por concepto. Se DESGLOSA del total cobrado (IVA incluido en el precio): nunca se suma encima.
-- Por confirmar con la contadora (_verificar en data/hotel.json). Sin la regla: 0 % (no se inventa IVA).
update hoteles set reglas = reglas || '{"iva": {"consumos_pct": 15, "hospedaje_pct": 0}}' where not reglas ? 'iva';

create function privado.iva_pct(p_hotel uuid, p_clave text) returns numeric language sql stable set search_path = '' as $$
  select coalesce((select (reglas -> 'iva' ->> p_clave)::numeric from public.hoteles where id = p_hotel), 0)
$$;

-- ── Horas de cierre: siempre HH:MM y la tarde antes que la noche ────────────
-- Red de seguridad: un valor roto haría fallar el cron de avisos de TODOS los hoteles (privado.hora_cierre castea a time).
alter table hoteles add constraint horas_cierre_validas check (
  not reglas ? 'cierres_caja' or (
    coalesce(reglas #>> '{cierres_caja,tarde}', '') ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
    and coalesce(reglas #>> '{cierres_caja,noche}', '') ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
    and reglas #>> '{cierres_caja,tarde}' < reglas #>> '{cierres_caja,noche}'));

create function public.guardar_horas_cierre(p_hotel uuid, p_tarde text, p_noche text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v jsonb;
begin
  perform privado.exigir_rol(p_hotel, '{duena}');
  if coalesce(p_tarde, '') !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' or coalesce(p_noche, '') !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' then
    raise exception 'Escribe la hora como HH:MM, por ejemplo 15:00';
  end if;
  if p_tarde >= p_noche then raise exception 'El cierre de la tarde tiene que ser antes que el de la noche'; end if;
  update public.hoteles
  set reglas = jsonb_set(reglas, '{cierres_caja}',
    coalesce(reglas -> 'cierres_caja', '{}') || jsonb_build_object('tarde', p_tarde, 'noche', p_noche))
  where id = p_hotel
  returning reglas -> 'cierres_caja' into v;
  if v is null then raise exception 'No encontramos ese hotel'; end if;
  return v;
end $$;

-- ── Cobros que entran a caja: una sola fuente para resumen, cierre y reporte ─
-- (desde, hasta]: pagos de reservas por creado_en + ventas cobradas no anuladas por pagado_en.
create function privado.cobros_caja(p_hotel uuid, p_desde timestamptz, p_hasta timestamptz)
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
  select c.pagado_en, format('%s %s', replace(trim_scale(c.cantidad)::text, '.', ','), privado.plural(pr.nombre, c.cantidad))
    || coalesce(' · cuarto ' || h.numero, ''), c.medio, c.total_centavos,
    privado.iva_pct(p_hotel, 'consumos_pct'), r.id, h.numero, r.personas, coalesce(g.nombre, 'Consumidor final'),
    pr.nombre, c.cantidad
  from public.consumos c join public.productos pr on pr.id = c.producto_id
  left join public.reservas r on r.id = c.reserva_id left join public.habitaciones h on h.id = r.habitacion_id
  left join public.huespedes g on g.id = r.huesped_id
  where c.hotel_id = p_hotel and c.anulado_en is null and c.medio is not null
    and c.pagado_en > p_desde and c.pagado_en <= p_hasta
$$;

create or replace function privado.movimientos_caja(p_hotel uuid, p_desde timestamptz, p_hasta timestamptz)
returns table (hora timestamptz, concepto text, medio public.medio_pago, monto_centavos int)
language sql stable security definer set search_path = '' as $$
  select hora, detalle, medio, total_centavos from privado.cobros_caja(p_hotel, p_desde, p_hasta)
$$;

-- Saldo de cada reserva ahora mismo, con la fórmula de cuenta_reserva: total + consumos al cuarto sin cobrar − pagos.
create function privado.saldos_reserva(p_hotel uuid)
returns table (reserva_id uuid, estado public.estado_reserva, saldo_centavos int)
language sql stable security definer set search_path = '' as $$
  select r.id, r.estado, (coalesce(r.total_centavos, 0)
    + coalesce((select sum(c.total_centavos) from public.consumos c
                where c.reserva_id = r.id and c.medio is null and c.anulado_en is null), 0)
    - coalesce((select sum(p.monto_centavos) from public.pagos p where p.reserva_id = r.id), 0))::int
  from public.reservas r where r.hotel_id = p_hotel
$$;

-- A qué cierre irá lo que entre ahora. Cerrada la noche de hoy, va a la tarde de mañana (lo cuenta desde ese cierre).
create function privado.proximo_cierre(p_hotel uuid, out fecha date, out turno text)
language sql stable security definer set search_path = '' as $$
  select case when t.cerrado then t.fecha + 1 else t.fecha end, case when t.cerrado then 'tarde' else t.turno end
  from privado.turno_caja(p_hotel) t
$$;

-- El reporte de un período. Los totales suman las filas (cada fila redondea su IVA), así el papel cuadra.
create function privado.reporte_periodo(p_hotel uuid, p_desde timestamptz, p_hasta timestamptz, p_turno text)
returns jsonb language sql stable security definer set search_path = '' as $$
  with s as (select * from privado.saldos_reserva(p_hotel)),
  f as (
    select c.*, round(c.total_centavos / (1 + c.iva_pct / 100))::int as valor, s.saldo_centavos
    from privado.cobros_caja(p_hotel, p_desde, p_hasta) c left join s on s.reserva_id = c.reserva_id)
  select jsonb_build_object(
    'desde', p_desde, 'hasta', p_hasta,
    'filas', coalesce((select jsonb_agg(jsonb_build_object('hora', hora, 'reserva_id', reserva_id, 'habitacion', habitacion,
        'personas', personas, 'cliente', cliente, 'concepto', concepto, 'cantidad', cantidad, 'valor', valor,
        'iva', total_centavos - valor, 'total', total_centavos, 'saldo', saldo_centavos, 'medio', medio) order by hora)
      from f), '[]'),
    'por_medio', (select jsonb_agg(x order by x.medio) from (
        select m.medio, coalesce(sum(f.valor), 0) as valor, coalesce(sum(f.total_centavos - f.valor), 0) as iva,
               coalesce(sum(f.total_centavos), 0) as total, count(f.medio) as n
        from unnest(enum_range(null::public.medio_pago)) m (medio) left join f on f.medio = m.medio group by m.medio) x),
    'total', (select jsonb_build_object('valor', coalesce(sum(valor), 0), 'iva', coalesce(sum(total_centavos - valor), 0),
        'total', coalesce(sum(total_centavos), 0), 'n', count(*)) from f),
    'por_cobrar', (select jsonb_build_object('centavos', coalesce(sum(saldo_centavos), 0), 'reservas', count(*))
      from s where saldo_centavos > 0 and estado <> 'cancelada'),
    'anterior_total', (select total_centavos from public.cierres_caja
      where hotel_id = p_hotel and turno = p_turno and hasta <= p_desde order by hasta desc limit 1))
$$;

-- ── RPC ─────────────────────────────────────────────────────────────────────

create function public.reporte_caja(p_hotel uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform privado.exigir_rol(p_hotel, '{duena,recepcion}');
  return privado.reporte_periodo(p_hotel, privado.desde_caja(p_hotel), now(), (select turno from privado.proximo_cierre(p_hotel)))
    || to_jsonb(privado.proximo_cierre(p_hotel));
end $$;

create function public.reporte_cierre(p_cierre uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare c public.cierres_caja;
begin
  select * into c from public.cierres_caja where id = p_cierre;
  if not found then raise exception 'No encontramos ese cierre'; end if;
  perform privado.exigir_rol(c.hotel_id, '{duena,recepcion}');
  return privado.reporte_periodo(c.hotel_id, c.desde, c.hasta, c.turno)
    || jsonb_build_object('cierre_id', c.id, 'fecha', c.fecha, 'turno', c.turno);
end $$;

-- resumen_caja + `siguiente`: siempre muestra lo del período abierto, también después del cierre de la noche.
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
      'total_centavos', coalesce(sum(monto_centavos), 0),
      'movimientos_cuenta', count(*),
      'movimientos', coalesce((select jsonb_agg(x order by x.hora desc) from
        (select * from m order by hora desc limit 50) x), '[]'),
      'salidas_registradas', (select count(*) from public.movimientos_insumo mi where mi.hotel_id = p_hotel
        and mi.tipo in ('uso', 'venta') and mi.creado_en > v_desde))
    from m);
end $$;

revoke execute on all functions in schema privado from public;
grant execute on function privado.rol_en(uuid), privado.nuevo_codigo() to authenticated, service_role;
revoke execute on function public.reporte_caja(uuid), public.reporte_cierre(uuid), public.guardar_horas_cierre(uuid, text, text)
  from public, anon, authenticated;
grant execute on function public.reporte_caja(uuid), public.reporte_cierre(uuid), public.guardar_horas_cierre(uuid, text, text)
  to authenticated, service_role;
