-- WhatsApp (decisiones del 8 dic 2026): conversaciones, números extranjeros a recepción, "pasar a una persona"
-- y avisos salientes por plantilla (comprobante por aprobar, venta anulada, stock, cuarto desocupado…).
-- n8n llama a estas RPC con service_role. Las reglas viven aquí; n8n solo orquesta.

-- ── A quién se le avisa: cada usuaria puede tener su WhatsApp (lo pone la dueña en Ajustes → Usuarios) ──
alter table public.usuarios_hotel add column whatsapp text check (whatsapp is null or whatsapp ~ '^\+\d{8,15}$');

create function privado.normalizar_whatsapp_usuario() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.whatsapp is not null then
    new.whatsapp := privado.normalizar_telefono(new.whatsapp);
    if new.whatsapp is null then raise exception 'Revisa el número de WhatsApp'; end if;
  end if;
  return new;
end $$;
create trigger normalizar_whatsapp before insert or update of whatsapp on public.usuarios_hotel
  for each row execute function privado.normalizar_whatsapp_usuario();

-- ── Conversaciones: quién atiende cada número (el bot o una persona) ──────────────────────────────
create table public.conversaciones (
  id uuid primary key default gen_random_uuid(),
  hotel_id uuid not null references public.hoteles on delete cascade,
  telefono text not null check (telefono ~ '^\+\d{8,15}$'),
  extranjero boolean not null default false,
  atiende text not null default 'bot' check (atiende in ('bot', 'persona')),
  motivo text,
  pasada_en timestamptz,
  ultimo_mensaje_en timestamptz not null default now(),
  creado_en timestamptz not null default now(),
  unique (hotel_id, telefono),
  unique (hotel_id, id)
);
select privado.rls('conversaciones', 'gestion', null);
create index on public.mensajes_whatsapp (hotel_id, telefono, creado_en desc);

alter table public.alertas add column conversacion_id uuid;
alter table public.alertas add foreign key (hotel_id, conversacion_id) references public.conversaciones (hotel_id, id) on delete cascade;
create index on public.alertas (conversacion_id) where conversacion_id is not null;

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table public.conversaciones;
  end if;
end $$;

-- Se prioriza Ecuador: solo +593 lo atiende el bot.
create function privado.es_ecuador(p_tel text) returns boolean language sql immutable set search_path = '' as $$
  select coalesce(p_tel like '+593%', false)
$$;

-- Abre (una sola) alerta de "atender a una persona" para una conversación.
create function privado.alerta_atender(c public.conversaciones, p_tipo public.tipo_alerta, p_mensaje text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from public.alertas where conversacion_id = c.id and resuelta_en is null) then return; end if;
  insert into public.alertas (hotel_id, tipo, conversacion_id, mensaje) values (c.hotel_id, p_tipo, c.id, p_mensaje);
end $$;

-- ── registrar_mensaje_wa: cada mensaje entrante o saliente (idempotente por wa_message_id) ────────
-- Devuelve el estado de la conversación para que n8n decida: {duplicado, conversacion_id, telefono, extranjero, atiende, nueva}.
-- Un número no ecuatoriano queda para una persona desde el primer mensaje y recepción recibe el aviso.
-- Si la conversación ya la atiende una persona y no hay aviso abierto, un mensaje nuevo vuelve a avisar (nadie queda sin atención).
create function public.registrar_mensaje_wa(p_hotel uuid, p_telefono text, p_direccion text, p_texto text,
  p_wa_message_id text default null, p_plantilla text default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_tel text := privado.normalizar_telefono(p_telefono);
  v_texto text := left(coalesce(p_texto, ''), 4000);
  c public.conversaciones;
  v_nueva boolean := false;
begin
  if v_tel is null then raise exception 'Teléfono no válido'; end if;
  if p_direccion not in ('entrante', 'saliente') then raise exception 'Dirección no válida'; end if;
  if not exists (select 1 from public.hoteles where id = p_hotel) then raise exception 'No existe ese hotel'; end if;

  select * into c from public.conversaciones where hotel_id = p_hotel and telefono = v_tel;
  if p_wa_message_id is not null and exists (select 1 from public.mensajes_whatsapp where wa_message_id = p_wa_message_id) then
    return jsonb_build_object('duplicado', true, 'conversacion_id', c.id, 'telefono', v_tel,
      'extranjero', coalesce(c.extranjero, not privado.es_ecuador(v_tel)), 'atiende', coalesce(c.atiende, 'bot'), 'nueva', false);
  end if;

  insert into public.mensajes_whatsapp (hotel_id, direccion, telefono, wa_message_id, plantilla, contenido)
  values (p_hotel, p_direccion, v_tel, p_wa_message_id, p_plantilla, jsonb_build_object('texto', v_texto));

  if c.id is null then
    insert into public.conversaciones (hotel_id, telefono, extranjero, atiende, motivo, pasada_en)
    values (p_hotel, v_tel, not privado.es_ecuador(v_tel),
      case when privado.es_ecuador(v_tel) then 'bot' else 'persona' end,
      case when privado.es_ecuador(v_tel) then null else 'numero_extranjero' end,
      case when privado.es_ecuador(v_tel) then null else now() end)
    returning * into c;
    v_nueva := true;
  else
    update public.conversaciones set ultimo_mensaje_en = now() where id = c.id returning * into c;
  end if;

  if p_direccion = 'entrante' and c.atiende = 'persona' then
    perform privado.alerta_atender(c,
      case when c.extranjero then 'numero_extranjero' else 'pasar_a_persona' end::public.tipo_alerta,
      case when c.extranjero
        then format('Escribió un número extranjero (%s): «%s». Respóndele por WhatsApp.', v_tel, left(v_texto, 120))
        else format('Mensaje de %s para una persona: «%s». Respóndele por WhatsApp.', v_tel, left(v_texto, 120)) end);
  end if;

  return jsonb_build_object('duplicado', false, 'conversacion_id', c.id, 'telefono', v_tel,
    'extranjero', c.extranjero, 'atiende', c.atiende, 'nueva', v_nueva);
end $$;

-- ── pasar_a_persona: el bot deja de responder y recepción recibe el aviso ──────────────────────────
-- Motivos: lo pidió el cliente, cancelación, reembolso, queja, pago, texto sospechoso (inyección de prompt), duda.
create function public.pasar_a_persona(p_hotel uuid, p_telefono text, p_motivo text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_tel text := privado.normalizar_telefono(p_telefono);
  v_motivo text := left(coalesce(nullif(trim(p_motivo), ''), 'Pidió hablar con una persona'), 200);
  c public.conversaciones;
begin
  if v_tel is null then raise exception 'Teléfono no válido'; end if;
  insert into public.conversaciones (hotel_id, telefono, extranjero, atiende, motivo, pasada_en)
  values (p_hotel, v_tel, not privado.es_ecuador(v_tel), 'persona', v_motivo, now())
  on conflict (hotel_id, telefono) do update
    set atiende = 'persona', motivo = excluded.motivo, pasada_en = now(), ultimo_mensaje_en = now()
  returning * into c;
  perform privado.alerta_atender(c, 'pasar_a_persona',
    format('Atender por WhatsApp a %s. Motivo: %s', v_tel, v_motivo));
  return jsonb_build_object('conversacion_id', c.id, 'telefono', v_tel, 'atiende', c.atiende);
end $$;

-- ── Panel: recepción marca "ya lo atendí" y, si quiere, devuelve la conversación al bot ────────────
create function public.atender_conversacion(p_conversacion uuid, p_devolver_al_bot boolean default false) returns void
language plpgsql security definer set search_path = '' as $$
declare c public.conversaciones;
begin
  select * into c from public.conversaciones where id = p_conversacion for update;
  if not found then raise exception 'No encontramos esa conversación'; end if;
  perform privado.exigir_rol(c.hotel_id, '{duena,recepcion}');
  update public.alertas set resuelta_en = now() where conversacion_id = c.id and resuelta_en is null;
  if p_devolver_al_bot then
    if c.extranjero then raise exception 'Los números extranjeros los atiende siempre una persona'; end if;
    update public.conversaciones set atiende = 'bot', motivo = null, pasada_en = null where id = c.id;
  end if;
end $$;

-- ── Avisos salientes: qué plantilla, con qué texto y a quién ─────────────────────────────────────
-- Una alerta = un mensaje por destinatario. Solo alertas abiertas de las últimas 24 h que aún no salieron.
create function privado.roles_aviso(p_tipo public.tipo_alerta) returns public.rol_usuario[]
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
    else '{}'
  end::public.rol_usuario[]
$$;

create function privado.plantilla_aviso(p_tipo public.tipo_alerta) returns text language sql immutable set search_path = '' as $$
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
  end
$$;

create function public.avisos_pendientes(p_hotel uuid, p_limite int default 20)
returns table (alerta_id uuid, tipo public.tipo_alerta, plantilla text, variables jsonb, destinos text[])
language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
begin
  return query
    select a.id, a.tipo, privado.plantilla_aviso(a.tipo),
      case when a.tipo = 'por_limpiar' then jsonb_build_array(coalesce(h.numero, ''))
           else jsonb_build_array(left(regexp_replace(a.mensaje, '\s+', ' ', 'g'), 900)) end,
      coalesce(
        (select array_agg(distinct u.whatsapp) from public.usuarios_hotel u
         where u.hotel_id = a.hotel_id and u.activo and u.whatsapp is not null and u.rol = any (privado.roles_aviso(a.tipo))),
        -- Sin recepción con WhatsApp, el cliente no queda sin atención: le llega a la dueña.
        case when a.tipo in ('numero_extranjero', 'pasar_a_persona', 'cierre_caja') then
          (select array_agg(distinct u.whatsapp) from public.usuarios_hotel u
           where u.hotel_id = a.hotel_id and u.activo and u.whatsapp is not null and u.rol = 'duena') end,
        '{}')
    from public.alertas a
    left join public.habitaciones h on h.id = a.habitacion_id
    where a.hotel_id = p_hotel and a.notificada_en is null and a.resuelta_en is null
      and a.creada_en > now() - interval '24 hours' and privado.plantilla_aviso(a.tipo) is not null
    order by a.creada_en
    limit least(greatest(coalesce(p_limite, 20), 1), 100);
end $$;

create function public.marcar_alerta_notificada(p_alerta uuid) returns void
language sql security definer set search_path = '' as $$
  update public.alertas set notificada_en = coalesce(notificada_en, now()) where id = p_alerta
$$;

-- ── Permisos ────────────────────────────────────────────────────────────────────────────────────
revoke execute on all functions in schema privado from public;
grant execute on function privado.rol_en(uuid), privado.nuevo_codigo() to authenticated, service_role;
revoke execute on function public.registrar_mensaje_wa(uuid, text, text, text, text, text), public.pasar_a_persona(uuid, text, text),
  public.avisos_pendientes(uuid, int), public.marcar_alerta_notificada(uuid), public.atender_conversacion(uuid, boolean)
  from public, anon, authenticated;
grant execute on function public.registrar_mensaje_wa(uuid, text, text, text, text, text), public.pasar_a_persona(uuid, text, text),
  public.avisos_pendientes(uuid, int), public.marcar_alerta_notificada(uuid) to service_role;
grant execute on function public.atender_conversacion(uuid, boolean) to authenticated, service_role;
