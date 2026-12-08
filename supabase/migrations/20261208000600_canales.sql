-- Canales (RF-09, RF-50): calendarios iCal con Booking y Airbnb, y placas NFC /r/<lugar>.
-- Exportar iCal y contar toques NFC: RPC públicas (anon), protegidas por un token largo o por el lugar.
-- Importar iCal: n8n (cada 15 min, service_role) lee el calendario del canal y llama a ical_sincronizar.

-- ── Calendarios: uno por cuarto y canal (Booking, Airbnb), creados solos ──────────────────────────
-- Solo se importan URLs de Booking o Airbnb: n8n no debe salir a buscar cualquier dirección (SSRF).
alter table public.calendarios_ical add constraint url_importar_de_canal check (
  url_importar is null or url_importar ~ '^https://([a-z0-9-]+\.)*(booking\.com|airbnb\.[a-z]{2,3}(\.[a-z]{2})?)/[^\s]*$');

create function privado.crear_calendarios() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.calendarios_ical (hotel_id, habitacion_id, canal)
  select new.hotel_id, new.id, c from unnest('{booking,airbnb}'::public.canal_venta[]) c
  on conflict (habitacion_id, canal) do nothing;
  return new;
end $$;
create trigger crear_calendarios after insert on public.habitaciones for each row execute function privado.crear_calendarios();

insert into public.calendarios_ical (hotel_id, habitacion_id, canal)
select h.hotel_id, h.id, c from public.habitaciones h cross join unnest('{booking,airbnb}'::public.canal_venta[]) c
on conflict (habitacion_id, canal) do nothing;

-- ── Exportar: lo que Booking o Airbnb deben ver ocupado en este cuarto ────────────────────────────
-- Sin datos del huésped: solo fechas. No se devuelve al canal lo que vino de él mismo.
-- Un cuarto en arreglo o inactivo sale ocupado (RF-28): 7 días adelante si está en arreglo, un año si está inactivo.
create function public.ical_exportar(p_token text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  c public.calendarios_ical;
  h public.habitaciones;
  v_hoy date := (now() at time zone 'America/Guayaquil')::date;
  v_eventos jsonb;
begin
  if p_token is null or p_token !~ '^[0-9a-f]{64}$' then return null; end if;
  select * into c from public.calendarios_ical where token_exportar = p_token and activo;
  if not found then return null; end if;
  select * into h from public.habitaciones where id = c.habitacion_id;

  select coalesce(jsonb_agg(e order by e ->> 'inicio'), '[]') into v_eventos from (
    select jsonb_build_object('uid', r.id::text, 'inicio', r.entrada, 'fin', r.salida, 'resumen', 'Ocupado') e
    from public.reservas r
    where r.habitacion_id = c.habitacion_id and r.salida >= v_hoy
      and (r.estado in ('confirmada', 'en_curso') or (r.estado = 'prereserva' and r.vence_en > now()))
      and r.canal <> c.canal
    union all
    select jsonb_build_object('uid', 'bloqueo-' || h.id::text, 'inicio', v_hoy,
      'fin', v_hoy + case when h.activa then 7 else 365 end, 'resumen', 'No disponible')
    where h.estado = 'mantenimiento' or not h.activa
  ) x;

  return jsonb_build_object('cuarto', h.numero, 'canal', c.canal, 'eventos', v_eventos);
end $$;

-- ── Importar ──────────────────────────────────────────────────────────────────────────────────────
-- Calendarios con URL para que n8n los lea.
create function public.ical_pendientes(p_hotel uuid) returns table (calendario_id uuid, canal public.canal_venta, cuarto text, url text)
language sql stable security definer set search_path = '' as $$
  select c.id, c.canal, h.numero, c.url_importar
  from public.calendarios_ical c join public.habitaciones h on h.id = c.habitacion_id
  where c.hotel_id = p_hotel and c.activo and c.url_importar is not null
  order by h.numero, c.canal
$$;

-- Una alerta abierta por cuarto y motivo (no se repite cada 15 minutos).
create function privado.alerta_canal(p_hotel uuid, p_habitacion uuid, p_reserva uuid, p_mensaje text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from public.alertas where hotel_id = p_hotel and tipo = 'conflicto_ical' and resuelta_en is null
             and habitacion_id is not distinct from p_habitacion and mensaje = p_mensaje) then return; end if;
  insert into public.alertas (hotel_id, tipo, habitacion_id, reserva_id, mensaje)
  values (p_hotel, 'conflicto_ical', p_habitacion, p_reserva, p_mensaje);
end $$;

-- Aplica el calendario de un canal a un cuarto. p_eventos = [{uid, inicio, fin, resumen}] (fechas AAAA-MM-DD).
-- Nuevo → reserva confirmada (fuente y canal = el canal). Fechas cambiadas → se mueve. Ya no está → se cancela
-- (solo las que aún no empiezan). Si choca con otra reserva no se aparta: alerta a la dueña (RF-50).
create function public.ical_sincronizar(p_calendario uuid, p_eventos jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  c public.calendarios_ical;
  v_cuarto text;
  v_nombre text;
  v_hoy date := (now() at time zone 'America/Guayaquil')::date;
  e record;
  r public.reservas;
  v_uids text[] := '{}';
  v_creadas int := 0;
  v_movidas int := 0;
  v_canceladas int := 0;
  v_conflictos int := 0;
begin
  select * into c from public.calendarios_ical where id = p_calendario for update;
  if not found then raise exception 'No existe ese calendario'; end if;
  if jsonb_typeof(p_eventos) <> 'array' then raise exception 'Los eventos deben ser una lista'; end if;
  if jsonb_array_length(p_eventos) > 2000 then raise exception 'El calendario trae demasiados eventos'; end if;
  select numero into v_cuarto from public.habitaciones where id = c.habitacion_id;
  v_nombre := case c.canal when 'booking' then 'Booking' when 'airbnb' then 'Airbnb' else 'el canal' end;
  perform privado.liberar_prereservas_vencidas();

  for e in
    select 'cal:' || c.id || ':' || left(x ->> 'uid', 200) as uid, (x ->> 'inicio')::date as inicio, (x ->> 'fin')::date as fin
    from jsonb_array_elements(p_eventos) x
    where coalesce(x ->> 'uid', '') <> '' and x ->> 'inicio' ~ '^\d{4}-\d{2}-\d{2}$' and x ->> 'fin' ~ '^\d{4}-\d{2}-\d{2}$'
  loop
    continue when e.fin <= e.inicio or e.fin <= v_hoy or e.inicio > v_hoy + 730 or e.uid = any (v_uids);
    v_uids := v_uids || e.uid;
    select * into r from public.reservas where hotel_id = c.hotel_id and ical_uid = e.uid;
    begin
      if r.id is null then
        insert into public.reservas (hotel_id, habitacion_id, entrada, salida, personas, estado, fuente, canal, notas, ical_uid)
        values (c.hotel_id, c.habitacion_id, e.inicio, e.fin, 1, 'confirmada', c.canal::text::public.fuente_reserva, c.canal,
          format('Reserva de %s (calendario). Los datos del huésped están en %s.', v_nombre, v_nombre), e.uid);
        v_creadas := v_creadas + 1;
      elsif r.estado = 'confirmada' and (r.entrada, r.salida) is distinct from (e.inicio, e.fin) then
        update public.reservas set entrada = e.inicio, salida = e.fin where id = r.id;
        v_movidas := v_movidas + 1;
      end if;
    exception when exclusion_violation then
      v_conflictos := v_conflictos + 1;
      perform privado.alerta_canal(c.hotel_id, c.habitacion_id, r.id, format(
        'Cruce de reservas: %s tiene el cuarto %s del %s al %s, pero aquí ya está ocupado. Cierra esas fechas en %s o cambia de cuarto.',
        v_nombre, v_cuarto, to_char(e.inicio, 'DD/MM'), to_char(e.fin, 'DD/MM'), v_nombre));
    end;
  end loop;

  -- Lo que el canal ya no trae: se canceló allá.
  with fuera as (
    update public.reservas set estado = 'cancelada', motivo_cancelacion = 'Cancelada en ' || v_nombre
    where hotel_id = c.hotel_id and ical_uid like 'cal:' || c.id || ':%' and not (ical_uid = any (v_uids))
      and estado = 'confirmada' and entrada > v_hoy
    returning 1)
  select count(*) into v_canceladas from fuera;

  update public.calendarios_ical set ultima_sincronizacion = now(), ultimo_error = null where id = c.id;
  return jsonb_build_object('creadas', v_creadas, 'movidas', v_movidas, 'canceladas', v_canceladas, 'conflictos', v_conflictos);
end $$;

-- No se pudo leer el calendario: se guarda el error y, si lleva más de 2 horas sin leerse, se avisa a la dueña.
create function public.ical_error(p_calendario uuid, p_error text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  c public.calendarios_ical;
  v_cuarto text;
begin
  update public.calendarios_ical set ultimo_error = left(coalesce(nullif(trim(p_error), ''), 'Error desconocido'), 300)
  where id = p_calendario returning * into c;
  if not found then raise exception 'No existe ese calendario'; end if;
  if coalesce(c.ultima_sincronizacion, '-infinity') < now() - interval '2 hours' then
    select numero into v_cuarto from public.habitaciones where id = c.habitacion_id;
    perform privado.alerta_canal(c.hotel_id, c.habitacion_id, null, format(
      'No se puede leer el calendario de %s del cuarto %s. Revisa el enlace en Ajustes › Calendarios.',
      case c.canal when 'booking' then 'Booking' else 'Airbnb' end, v_cuarto));
  end if;
end $$;

-- La dueña recibe el cruce por WhatsApp.
create or replace function privado.roles_aviso(p_tipo public.tipo_alerta) returns public.rol_usuario[]
language sql immutable set search_path = '' as $$
  select case p_tipo::text
    when 'comprobante' then '{duena,recepcion}'
    when 'numero_extranjero' then '{recepcion}'
    when 'pasar_a_persona' then '{recepcion}'
    when 'venta_anulada' then '{duena}'
    when 'stock_bajo' then '{duena,recepcion}'
    when 'cuarto_no_listo' then '{duena,recepcion}'
    when 'por_limpiar' then '{limpieza}'
    when 'mantenimiento' then '{duena}'
    when 'cierre_caja' then '{recepcion}'
    when 'conflicto_ical' then '{duena}'
    else '{}'
  end::public.rol_usuario[]
$$;

create or replace function privado.plantilla_aviso(p_tipo public.tipo_alerta) returns text language sql immutable set search_path = '' as $$
  select case p_tipo::text
    when 'comprobante' then 'comprobante_por_aprobar'
    when 'numero_extranjero' then 'atender_cliente'
    when 'pasar_a_persona' then 'atender_cliente'
    when 'venta_anulada' then 'venta_anulada'
    when 'stock_bajo' then 'stock_bajo'
    when 'cuarto_no_listo' then 'cuarto_no_listo'
    when 'por_limpiar' then 'cuarto_desocupado'
    when 'mantenimiento' then 'cuarto_en_arreglo'
    when 'cierre_caja' then 'recordatorio_caja'
    when 'conflicto_ical' then 'problema_calendario'
  end
$$;

-- ── NFC: /r/<lugar> → destino, contando el toque ──────────────────────────────────────────────────
-- Devuelve la URL (o null si la placa no existe o está apagada). Máximo 60 toques por minuto y placa
-- cuentan (alguien recargando sin parar no infla el número); la redirección funciona igual.
create function public.registrar_toque_nfc(p_lugar text, p_hotel text default 'hotel-andy') returns text
language plpgsql security definer set search_path = '' as $$
declare d public.nfc_destinos;
begin
  if p_lugar is null or p_lugar !~ '^[a-z0-9-]{1,40}$' then return null; end if;
  select n.* into d from public.nfc_destinos n join public.hoteles h on h.id = n.hotel_id
  where h.slug = p_hotel and n.lugar = p_lugar and n.activo;
  if not found then return null; end if;
  if (select count(*) from public.nfc_toques where destino_id = d.id and creado_en > now() - interval '1 minute') < 60 then
    insert into public.nfc_toques (hotel_id, destino_id) values (d.hotel_id, d.id);
  end if;
  return d.url;
end $$;
create index on public.nfc_toques (destino_id, creado_en desc);

-- ── Permisos ────────────────────────────────────────────────────────────────────────────────────
revoke execute on all functions in schema privado from public;
grant execute on function privado.rol_en(uuid), privado.nuevo_codigo() to authenticated, service_role;
revoke execute on function public.ical_exportar(text), public.registrar_toque_nfc(text, text),
  public.ical_pendientes(uuid), public.ical_sincronizar(uuid, jsonb), public.ical_error(uuid, text) from public, anon, authenticated;
grant execute on function public.ical_exportar(text), public.registrar_toque_nfc(text, text) to anon, authenticated, service_role;
grant execute on function public.ical_pendientes(uuid), public.ical_sincronizar(uuid, jsonb), public.ical_error(uuid, text) to service_role;
