-- Revisión de seguridad (decisiones del 8 dic 2026, docs/DECISIONES-2026-12-08.md):
-- S1 anular ventas cobradas · S2 huésped nuevo por pre-reserva · S3 límites de la web · S4 nota de daño
-- S5 catálogo con lista blanca · S6 exigir_rol sin claims · teléfonos de Ecuador de 9 dígitos.

-- ── S6: solo service_role, o postgres sin JWT (pg_cron), pasan como backend ──────────────────────
create or replace function privado.exigir_rol(p_hotel uuid, p_roles rol_usuario[]) returns void
language plpgsql stable security definer set search_path = '' as $$
begin
  if auth.uid() is null and (auth.role() = 'service_role'
      or (auth.role() is null and current_setting('role') not in ('anon', 'authenticated'))) then
    return;
  end if;
  if coalesce(privado.rol_en(p_hotel) = any (p_roles), false) then return; end if;
  raise exception 'No tienes permiso para hacer esto en este hotel';
end $$;

-- ── Teléfonos: se prioriza Ecuador. "991000001" (9 dígitos, sin el 0) también es +593 ───────────
create or replace function privado.normalizar_telefono(p text) returns text language sql immutable set search_path = '' as $$
  select case
    when d ~ '^0\d{9}$' then '+593' || substr(d, 2)
    when d ~ '^9\d{8}$' then '+593' || d
    when length(d) between 8 and 15 then '+' || d
  end
  from (select regexp_replace(coalesce(p, ''), '\D', '', 'g') as d) x
$$;

-- ── S3: lo que se aparta sin una persona (web y bot): hasta 14 noches y hasta un año adelante ──────
create function privado.limites_sin_persona(p_entrada date, p_salida date) returns void
language plpgsql stable set search_path = '' as $$
begin
  if p_salida - p_entrada > 14 then
    raise exception 'Por la web se reservan hasta 14 noches. Para estadías más largas escríbenos por WhatsApp';
  end if;
  if p_entrada > privado.hoy() + 365 then
    raise exception 'Por la web se reserva hasta un año antes. Para fechas más lejanas escríbenos por WhatsApp';
  end if;
end $$;

create or replace function public.consultar_disponibilidad(p_entrada date, p_salida date, p_personas int, p_hotel text default 'hotel-andy')
returns table (tipo_id uuid, clave text, nombre text, max_personas int, cuartos_libres int, noches int, total_centavos int)
language plpgsql security definer set search_path = '' as $$
#variable_conflict use_column
declare v_hotel uuid := privado.hotel_publico(p_hotel, p_entrada, p_salida, p_personas);
begin
  perform privado.limites_sin_persona(p_entrada, p_salida);
  perform privado.liberar_prereservas_vencidas();
  return query
    select x.* from (
      select t.id, t.clave, t.nombre, t.max_personas, count(*)::int, p_salida - p_entrada,
             privado.cotizar(t.id, 'directo', p_entrada, p_salida) as total
      from privado.cuartos_libres(v_hotel, p_entrada, p_salida) h
      join public.tipos_habitacion t on t.id = h.tipo_id
      where t.max_personas >= p_personas
      group by t.id
    ) x
    where x.total is not null
    order by x.total;
end $$;

-- ── Ajustes internos del sistema (no se exponen por la API: esquema privado) ──────────────────
-- turnstile_obligatorio: true cuando la web ya pasa por /api/prereserva (Cloudflare Turnstile). Desde ahí,
-- la web solo crea pre-reservas a través de esa función (service_role); una llamada directa con la clave anon falla.
create table privado.ajustes (
  clave text primary key,
  valor jsonb not null,
  actualizado_en timestamptz not null default now()
);
insert into privado.ajustes (clave, valor) values ('turnstile_obligatorio', 'false');

-- ── S2 + S3: crear_prereserva ─────────────────────────────────────────────────────────────────
-- Cada pre-reserva crea su propio huésped con el nombre enviado: nadie se cuelga de un huésped existente
-- (ni cambia su consentimiento) sabiendo su teléfono. Recepción los junta en el panel si son la misma persona.
-- p_fuente: 'web' (anon) o 'whatsapp' (el bot, solo con service_role).
drop function public.crear_prereserva(uuid, date, date, int, text, text, boolean, boolean, text);
create function public.crear_prereserva(
  p_tipo_id uuid, p_entrada date, p_salida date, p_personas int,
  p_nombre text, p_telefono text, p_consentimiento boolean,
  p_mascota boolean default false, p_hotel text default 'hotel-andy',
  p_fuente fuente_reserva default 'web'
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_hotel uuid := privado.hotel_publico(p_hotel, p_entrada, p_salida, p_personas);
  v_tel text := privado.normalizar_telefono(p_telefono);
  v_huesped uuid;
  v_hab uuid;
  v_res public.reservas;
begin
  if p_fuente not in ('web', 'whatsapp') then raise exception 'Origen de la reserva no válido'; end if;
  if p_fuente <> 'web' and coalesce(auth.role(), '') <> 'service_role' then
    raise exception 'No tienes permiso para hacer esto en este hotel';
  end if;
  if coalesce(auth.role(), '') <> 'service_role'
     and coalesce((select valor = 'true'::jsonb from privado.ajustes where clave = 'turnstile_obligatorio'), false) then
    raise exception 'Actualiza la página para terminar tu reserva';
  end if;
  if p_consentimiento is not true then
    raise exception 'Necesitamos tu permiso para guardar tus datos (aviso de privacidad)';
  end if;
  if length(trim(coalesce(p_nombre, ''))) not between 2 and 100 then raise exception 'Escribe tu nombre'; end if;
  if v_tel is null then raise exception 'Revisa tu número de teléfono'; end if;
  perform privado.limites_sin_persona(p_entrada, p_salida);

  perform privado.liberar_prereservas_vencidas();
  -- shortcut: topes fijos contra abuso (2 pre-reservas activas por teléfono, 10 por origen y hotel); subirlos a config si molestan.
  -- El mensaje es el mismo en los dos casos: no delata si un teléfono ya tiene pre-reservas.
  if (select count(*) from public.reservas r join public.huespedes g on g.id = r.huesped_id
      where r.hotel_id = v_hotel and r.estado = 'prereserva' and g.telefono = v_tel) >= 2
     or (select count(*) from public.reservas where hotel_id = v_hotel and estado = 'prereserva' and fuente = p_fuente) >= 10 then
    raise exception 'Ahora no podemos apartar más cuartos por la web: escríbenos por WhatsApp';
  end if;
  if not exists (select 1 from public.tipos_habitacion where id = p_tipo_id and hotel_id = v_hotel and max_personas >= p_personas) then
    raise exception 'Ese tipo de cuarto no es para % personas', p_personas;
  end if;

  insert into public.huespedes (hotel_id, nombre, telefono, consentimiento_en)
  values (v_hotel, trim(p_nombre), v_tel, now()) returning id into v_huesped;

  for v_hab in
    select h.id from privado.cuartos_libres(v_hotel, p_entrada, p_salida) h where h.tipo_id = p_tipo_id order by h.piso, h.numero
  loop
    begin
      insert into public.reservas (hotel_id, habitacion_id, huesped_id, entrada, salida, personas, mascota, estado, fuente)
      values (v_hotel, v_hab, v_huesped, p_entrada, p_salida, p_personas, coalesce(p_mascota, false), 'prereserva', p_fuente)
      returning * into v_res;
      return jsonb_build_object('codigo', v_res.codigo, 'vence_en', v_res.vence_en, 'total_centavos', v_res.total_centavos,
        'entrada', v_res.entrada, 'salida', v_res.salida, 'noches', v_res.salida - v_res.entrada);
    exception when exclusion_violation then
      null; -- otra pre-reserva tomó este cuarto en el mismo instante: probar el siguiente
    end;
  end loop;
  raise exception 'Ya no quedan cuartos de ese tipo para esas fechas';
end $$;

-- ── S1: anular una venta ya cobrada ────────────────────────────────────────────────────────────
-- La dueña anula cualquier venta. Recepción también, pero una venta cobrada pide motivo y le avisa a la dueña
-- (alerta venta_anulada). Excepción: "Deshacer" de quien la registró en los primeros 5 minutos (un error al tocar).
create or replace function public.anular_consumo(p_consumo uuid, p_motivo text default null) returns void
language plpgsql security definer set search_path = '' as $$
declare
  c public.consumos;
  v_motivo text := nullif(trim(coalesce(p_motivo, '')), '');
  v_rol public.rol_usuario;
  v_nombre text;
begin
  select * into c from public.consumos where id = p_consumo for update;
  if not found then raise exception 'No encontramos esa venta'; end if;
  perform privado.exigir_rol(c.hotel_id, '{duena,recepcion}');
  if c.anulado_en is not null then raise exception 'Esa venta ya está anulada'; end if;
  if length(v_motivo) > 200 then raise exception 'El motivo puede tener hasta 200 letras'; end if;

  v_rol := privado.rol_en(c.hotel_id);
  if v_rol = 'recepcion' and c.medio is not null
     and not (c.registrado_por = auth.uid() and c.creado_en > now() - interval '5 minutes') then
    if v_motivo is null then raise exception 'Escribe por qué se anula una venta ya cobrada'; end if;
    select nombre into v_nombre from public.usuarios_hotel where hotel_id = c.hotel_id and user_id = auth.uid();
    insert into public.alertas (hotel_id, tipo, producto_id, reserva_id, mensaje)
    values (c.hotel_id, 'venta_anulada', c.producto_id, c.reserva_id,
      format('%s anuló una venta cobrada: %s %s por %s (%s). Motivo: %s',
        coalesce(v_nombre, 'Recepción'), trim(to_char(c.cantidad, 'FM999990.##')),
        coalesce(c.concepto, (select nombre from public.productos where id = c.producto_id), 'cargo'),
        privado.dolares(c.total_centavos), c.medio, v_motivo));
  end if;

  update public.consumos set anulado_en = now(), anulado_por = auth.uid(), motivo_anulacion = v_motivo where id = c.id;
  if c.producto_id is not null then
    insert into public.movimientos_insumo (hotel_id, producto_id, tipo, cantidad, consumo_id, nota)
    values (c.hotel_id, c.producto_id, 'anulacion', c.cantidad, c.id, coalesce(v_motivo, 'Venta anulada'));
  end if;
end $$;

-- Toda anulación queda en la auditoría con quién y cuándo.
create trigger auditar after update of anulado_en on public.consumos for each row execute function privado.auditar();

-- ── S4: la nota de un daño tiene largo razonable ──────────────────────────────────────────────
create or replace function public.reportar_dano(p_habitacion uuid, p_nota text, p_foto_path text default null) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  h public.habitaciones := privado.habitacion_para(p_habitacion, '{duena,recepcion,limpieza}');
  v_id uuid;
begin
  if length(coalesce(p_nota, '')) > 500 then raise exception 'La nota es muy larga: escribe máximo 500 letras'; end if;
  insert into public.reportes_mantenimiento (hotel_id, habitacion_id, nota, foto_path)
  values (h.hotel_id, h.id, p_nota, p_foto_path) returning id into v_id;
  update public.habitaciones set estado = 'mantenimiento' where id = h.id;
  insert into public.alertas (hotel_id, tipo, habitacion_id, mensaje)
  values (h.hotel_id, 'mantenimiento', h.id, format('Cuarto %s en arreglo: %s', h.numero, p_nota));
  return v_id;
end $$;

-- ── S5: el catálogo público solo publica las reglas que muestran la web y el bot ───────────────
create or replace function public.catalogo_publico(p_hotel text default 'hotel-andy') returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'hotel', jsonb_build_object(
      'nombre', h.nombre, 'ciudad', h.ciudad, 'provincia', h.provincia, 'telefono', h.telefono, 'dominio', h.dominio,
      'check_in', to_char(h.check_in, 'HH24:MI'), 'check_out', to_char(h.check_out, 'HH24:MI'),
      'booking', jsonb_build_object('calificacion', h.booking_calificacion, 'resenas', h.booking_resenas),
      'reglas', coalesce((
        select jsonb_object_agg(k, v) from jsonb_each(h.reglas) r(k, v)
        where k = any (array['anticipo', 'prereserva_horas', 'mascotas', 'desayuno', 'parqueadero', 'ascensor', 'wifi',
                             'aire_acondicionado', 'agua_caliente', 'ninos', 'piscina', 'tv', 'minibar', 'pagos_en_hotel'])
      ), '{}')),
    'tipos', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', t.id, 'clave', t.clave, 'nombre', t.nombre, 'max_personas', t.max_personas, 'descripcion', t.descripcion,
        'cuartos', (select count(*) from public.habitaciones x where x.tipo_id = t.id and x.activa),
        'desde_centavos', (select min(f.precio_centavos) from public.tarifas f
                           left join public.temporadas s on s.id = f.temporada_id
                           where f.tipo_id = t.id and f.canal = 'directo' and (s.es_base or f.temporada_id is null)))
        order by t.orden)
      from public.tipos_habitacion t where t.hotel_id = h.id), '[]'))
  from public.hoteles h where h.slug = p_hotel
$$;

-- ── Permisos (Postgres da EXECUTE a todos en cada función nueva) ───────────────────────────────
revoke execute on function privado.limites_sin_persona(date, date) from public;
revoke execute on function public.crear_prereserva(uuid, date, date, int, text, text, boolean, boolean, text, fuente_reserva) from public;
grant execute on function public.crear_prereserva(uuid, date, date, int, text, text, boolean, boolean, text, fuente_reserva)
  to anon, authenticated, service_role;
