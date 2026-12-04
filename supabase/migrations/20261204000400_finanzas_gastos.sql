-- Hotel Andy · rol finanzas y gastos generales (pedido del cliente, 4 dic 2026): "una usuaria Aleida que solo vea
-- lo relacionado con dinero: gastos, cierres de caja, ingresos y ganancias", con los gastos divididos por categoría.
-- finanzas LEE el dinero (como la dueña) y registra gastos. No opera el hotel: todas las RPC de operación piden
-- '{duena,recepcion}' o '{duena,recepcion,limpieza}' y las políticas 'gestion' son dueña y recepción, así que no
-- entra en ninguna. Tampoco lee huéspedes, reservas, pagos ni consumos directo: resumen_admin y gastos_resumen
-- son security definer.

-- ── Lecturas de dinero de la dueña, ahora también para finanzas ──────────────
-- Cambio quirúrgico de '{duena}' → '{duena,finanzas}' en la definición vigente (sin copiar 150 líneas).
-- Si alguien vuelve a escribir una de estas funciones, el rol tiene que ir a mano (lo cubre finanzas.test.sql).
do $$
declare f regprocedure; d text;
begin
  foreach f in array array['public.reporte_cierre(uuid)', 'public.cuadre_dia(uuid, date)',
    'public.ocupacion_ingresos(uuid, int)', 'public.resumen_admin(uuid, date, date)']::regprocedure[] loop
    d := pg_get_functiondef(f);
    if array_length(string_to_array(d, '''{duena}'''), 1) <> 2 then
      raise exception '% debería pedir el rol {duena} exactamente una vez', f;
    end if;
    execute replace(d, '''{duena}''', '''{duena,finanzas}''');
  end loop;
end $$;

alter policy lee on cierres_caja using (privado.rol_en(hotel_id) in ('duena', 'finanzas'));
-- Facturas de insumos con sus líneas, y el catálogo para nombrarlas (sin datos de huéspedes).
alter policy lee on compras using (privado.rol_en(hotel_id) in ('duena', 'recepcion', 'finanzas'));
alter policy lee on compras_lineas using (privado.rol_en(hotel_id) in ('duena', 'recepcion', 'finanzas'));
alter policy lee on productos using (privado.rol_en(hotel_id) in ('duena', 'recepcion', 'finanzas'));
alter policy lee on categorias using (privado.rol_en(hotel_id) in ('duena', 'recepcion', 'finanzas'));

-- Fotos: finanzas ve las de gastos y facturas; recepción todo menos gastos; la dueña todo.
do $$
begin
  if to_regclass('storage.objects') is null then return; end if;
  drop policy if exists hotel_lee on storage.objects;
  create policy hotel_lee on storage.objects for select to authenticated using (
    bucket_id = 'hotel' and case privado.rol_en(((storage.foldername(name))[1])::uuid)
      when 'duena' then true
      when 'recepcion' then (storage.foldername(name))[2] is distinct from 'gastos'
      when 'finanzas' then (storage.foldername(name))[2] in ('gastos', 'facturas')
      else false end);
end $$;

-- ── Gastos generales ────────────────────────────────────────────────────────
-- Las compras de insumos NO van aquí: ya están en compras (gastos_resumen las suma por categoría de producto).
create function privado.categorias_gasto() returns jsonb language sql immutable set search_path = '' as $$
  select '{"servicios": "Luz, agua, internet y teléfono", "sueldos": "Sueldos y pagos al personal",
    "mantenimiento": "Mantenimiento y reparaciones", "limpieza_lavanderia": "Limpieza y lavandería",
    "comisiones": "Comisiones de Booking/Airbnb y bancos", "impuestos": "Impuestos y permisos",
    "publicidad": "Publicidad", "compras_varias": "Compras varias", "otros": "Otros"}'::jsonb
$$;

create table gastos (
  id uuid primary key default gen_random_uuid(),
  hotel_id uuid not null references hoteles on delete cascade,
  fecha date not null,
  categoria text not null check (privado.categorias_gasto() ? categoria),
  concepto text not null check (length(trim(concepto)) between 1 and 120),
  monto_centavos int not null check (monto_centavos > 0),
  medio medio_pago,
  proveedor text,
  comprobante_path text check (starts_with(comprobante_path, hotel_id::text || '/gastos/')),
  creado_por uuid default auth.uid(),
  creado_en timestamptz not null default now(),
  anulado_en timestamptz,
  anulado_por uuid,
  motivo_anulacion text
);
create index on gastos (hotel_id, fecha);

-- Leen dueña y finanzas; nadie escribe directo (solo RPC). Recepción y limpieza no ven gastos.
alter table gastos enable row level security;
create policy lee on gastos for select to authenticated using (privado.rol_en(hotel_id) in ('duena', 'finanzas'));
revoke all on gastos from anon;
revoke insert, update, delete, truncate, references, trigger on gastos from authenticated;
create trigger auditar after insert or update on gastos for each row execute function privado.auditar();

create function public.registrar_gasto(p_hotel uuid, p_fecha date, p_categoria text, p_concepto text,
  p_monto_centavos int, p_medio medio_pago default null, p_proveedor text default null,
  p_comprobante_path text default null) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_id uuid;
begin
  perform privado.exigir_rol(p_hotel, '{duena,finanzas}');
  if not coalesce(privado.categorias_gasto() ? p_categoria, false) then raise exception 'Elige una categoría de gasto'; end if;
  if coalesce(trim(p_concepto), '') = '' then raise exception 'Escribe en qué se gastó'; end if;
  if length(trim(p_concepto)) > 120 then raise exception 'Escribe el concepto en 120 letras o menos'; end if;
  if coalesce(p_monto_centavos, 0) <= 0 then raise exception 'El monto tiene que ser mayor que cero'; end if;
  if p_fecha is null or p_fecha > privado.hoy() then raise exception 'Elige la fecha del gasto (hoy o antes)'; end if;
  if p_comprobante_path is not null and not starts_with(p_comprobante_path, p_hotel::text || '/gastos/') then
    raise exception 'La foto del comprobante tiene que estar en la carpeta de gastos del hotel';
  end if;
  insert into public.gastos (hotel_id, fecha, categoria, concepto, monto_centavos, medio, proveedor, comprobante_path)
  values (p_hotel, p_fecha, p_categoria, trim(p_concepto), p_monto_centavos, p_medio, nullif(trim(p_proveedor), ''),
    p_comprobante_path)
  returning id into v_id;
  return v_id;
end $$;

create function public.anular_gasto(p_gasto uuid, p_motivo text) returns void
language plpgsql security definer set search_path = '' as $$
declare g public.gastos;
begin
  select * into g from public.gastos where id = p_gasto for update;
  if not found then raise exception 'No encontramos ese gasto'; end if;
  perform privado.exigir_rol(g.hotel_id, '{duena,finanzas}');
  if g.anulado_en is not null then raise exception 'Ese gasto ya está anulado'; end if;
  if coalesce(trim(p_motivo), '') = '' then raise exception 'Escribe por qué se anula el gasto'; end if;
  update public.gastos set anulado_en = now(), anulado_por = auth.uid(), motivo_anulacion = trim(p_motivo) where id = g.id;
end $$;

-- Gastos de un período (fechas de Guayaquil, inclusivo, máx. 366 días): gastos generales + facturas de insumos
-- no anuladas (por la categoría de cada producto). resultado.ingresos = resumen_admin.ingresos.total.
create function public.gastos_resumen(p_hotel uuid, p_desde date, p_hasta date) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_ini timestamptz := p_desde::timestamp at time zone 'America/Guayaquil';
  v_fin timestamptz := (p_hasta + 1)::timestamp at time zone 'America/Guayaquil';
  v_cat constant jsonb := privado.categorias_gasto();
begin
  perform privado.exigir_rol(p_hotel, '{duena,finanzas}');
  if p_desde is null or p_hasta is null then raise exception 'Elige desde y hasta qué fecha'; end if;
  if p_hasta < p_desde then raise exception 'La fecha final tiene que ser igual o posterior a la inicial'; end if;
  if p_hasta - p_desde + 1 > 366 then raise exception 'Elige un período de 366 días o menos'; end if;
  return (
    with ga as (select id, fecha, categoria, v_cat ->> categoria as etiqueta, concepto, proveedor,
                       monto_centavos as monto, medio, creado_en
                from public.gastos where hotel_id = p_hotel and anulado_en is null and fecha between p_desde and p_hasta),
    cl as (select c.id as compra_id, c.fecha, coalesce(k.clave, k.id::text) as categoria, k.nombre as etiqueta,
                  round(l.cantidad * l.costo_unit_centavos)::int as monto
           from public.compras c join public.compras_lineas l on l.compra_id = c.id
           join public.productos p on p.id = l.producto_id join public.categorias k on k.id = p.categoria_id
           where c.hotel_id = p_hotel and c.anulada_en is null and c.fecha between p_desde and p_hasta),
    m as (select fecha, monto from ga union all select fecha, monto from cl),
    t as (select coalesce(sum(monto), 0)::int as gastos from m),
    i as (select coalesce(sum(total_centavos), 0)::int as ingresos  -- igual que resumen_admin.ingresos.total
          from privado.cobros_caja(p_hotel, v_ini - interval '1 microsecond', v_fin - interval '1 microsecond'))
    select jsonb_build_object(
      'desde', p_desde, 'hasta', p_hasta,
      'total', t.gastos,
      'por_categoria', coalesce((select jsonb_agg(to_jsonb(x) order by x.total desc, x.etiqueta) from (
          select 'gasto' as origen, categoria, etiqueta, sum(monto)::int as total, count(*)::int as n
          from ga group by categoria, etiqueta
          union all
          select 'insumos', categoria, etiqueta, sum(monto)::int, count(distinct compra_id)::int
          from cl group by categoria, etiqueta) x), '[]'),
      'por_dia', (select jsonb_agg(jsonb_build_object('dia', d.dia, 'total', coalesce(s.total, 0)) order by d.dia)
          from (select g::date as dia from generate_series(p_desde::timestamp, p_hasta::timestamp, interval '1 day') g) d
          left join (select fecha, sum(monto)::int as total from m group by fecha) s on s.fecha = d.dia),
      'lista', coalesce((select jsonb_agg(to_jsonb(x) - 'creado_en' order by x.fecha desc, x.creado_en desc) from (
          select * from (
            select id, 'gasto' as origen, fecha, categoria, etiqueta, concepto, proveedor, monto, medio, creado_en from ga
            union all
            select c.id, 'compra', c.fecha, 'insumos', string_agg(distinct cl.etiqueta, ', ' order by cl.etiqueta),
                   coalesce('Factura ' || c.numero_factura, 'Factura'), c.proveedor, sum(cl.monto)::int, null, c.creado_en
            from public.compras c join cl on cl.compra_id = c.id
            group by c.id, c.fecha, c.numero_factura, c.proveedor, c.creado_en) u
          order by fecha desc, creado_en desc limit 500) x), '[]'),
      'resultado', jsonb_build_object('ingresos', i.ingresos, 'gastos', t.gastos, 'neto', i.ingresos - t.gastos))
    from t, i);
end $$;

-- ── Crear una usuaria del panel (solo desde el editor SQL, como postgres) ───
-- Crea el usuario de Auth (correo confirmado, contraseña temporal) y lo vincula al hotel. Si el correo ya existe,
-- solo lo vincula o le cambia el rol (no toca su contraseña). Ver "Crear una usuaria" en supabase/CONTRATO.md.
create function privado.crear_usuario_hotel(p_hotel uuid, p_email text, p_nombre text, p_rol rol_usuario,
  p_password text default null) returns uuid
language plpgsql set search_path = '' as $$
declare
  v_email text := lower(trim(p_email));
  v_id uuid;
begin
  if coalesce(v_email, '') !~ '^[^@\s]+@[^@\s]+$' then raise exception 'Correo no válido: %', p_email; end if;
  if coalesce(trim(p_nombre), '') = '' then raise exception 'Falta el nombre'; end if;
  if p_rol is null then raise exception 'Falta el rol'; end if;
  if not exists (select 1 from public.hoteles where id = p_hotel) then raise exception 'No existe ese hotel'; end if;
  select id into v_id from auth.users where lower(email) = v_email;
  if v_id is null then
    if length(coalesce(p_password, '')) < 8 then raise exception 'La contraseña temporal necesita al menos 8 caracteres'; end if;
    v_id := gen_random_uuid();
    insert into auth.users (id, instance_id, aud, role, email, encrypted_password, email_confirmed_at,
      raw_app_meta_data, raw_user_meta_data, created_at, updated_at, confirmation_token, recovery_token,
      email_change_token_new, email_change)
    values (v_id, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', v_email,
      extensions.crypt(p_password, extensions.gen_salt('bf')), now(), '{"provider":"email","providers":["email"]}',
      jsonb_build_object('nombre', trim(p_nombre)), now(), now(), '', '', '', '');
    insert into auth.identities (provider_id, user_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
    values (v_id::text, v_id, jsonb_build_object('sub', v_id::text, 'email', v_email, 'email_verified', true), 'email',
      now(), now(), now());
  end if;
  insert into public.usuarios_hotel (hotel_id, user_id, rol, nombre) values (p_hotel, v_id, p_rol, trim(p_nombre))
  on conflict (hotel_id, user_id) do update set rol = excluded.rol, nombre = excluded.nombre, activo = true;
  return v_id;
end $$;

revoke execute on all functions in schema privado from public;
grant execute on function privado.rol_en(uuid), privado.nuevo_codigo() to authenticated, service_role;
revoke execute on function public.registrar_gasto(uuid, date, text, text, int, medio_pago, text, text),
  public.anular_gasto(uuid, text), public.gastos_resumen(uuid, date, date) from public, anon, authenticated;
grant execute on function public.registrar_gasto(uuid, date, text, text, int, medio_pago, text, text),
  public.anular_gasto(uuid, text), public.gastos_resumen(uuid, date, date) to authenticated, service_role;
