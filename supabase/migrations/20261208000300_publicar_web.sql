-- Republicar la web cuando cambia algo que muestra (RF-38: "cambiar un precio se refleja en la web").
-- La web es estática (RNF-01): el "Desde $X", los tipos y las reglas se leen al publicar. Al cambiar tarifas, tipos o
-- datos del hotel queda una marca; cada 2 minutos, si la marca tiene más de 1 minuto (para juntar varios cambios
-- seguidos en una sola publicación), se llama al deploy hook de Cloudflare Pages con pg_net.
-- Configurar una vez (editor SQL de Supabase, como postgres):
--   insert into privado.ajustes (clave, valor) values ('deploy_hook_url', to_jsonb('<URL del deploy hook>'::text))
--   on conflict (clave) do update set valor = excluded.valor, actualizado_en = now();
-- Sin URL o sin pg_net, la marca queda puesta y no pasa nada más (la web muestra los precios de la última publicación).

create function privado.marcar_publicar() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into privado.ajustes (clave, valor) values ('publicar_pendiente', to_jsonb(now()))
  on conflict (clave) do update set valor = excluded.valor, actualizado_en = now();
  return null;
end $$;

create trigger publicar_web after insert or update or delete on public.tarifas
  for each statement execute function privado.marcar_publicar();
create trigger publicar_web after insert or update or delete on public.tipos_habitacion
  for each statement execute function privado.marcar_publicar();
create trigger publicar_web after update of nombre, telefono, dominio, check_in, check_out, booking_calificacion, booking_resenas, reglas
  on public.hoteles for each statement execute function privado.marcar_publicar();
create trigger publicar_web after insert or delete or update of activa, tipo_id on public.habitaciones
  for each statement execute function privado.marcar_publicar();

-- Devuelve lo que hizo: 'nada' (sin marca o muy reciente), 'sin_hook', 'sin_pg_net' o 'publicando'.
create function privado.publicar_web() returns text language plpgsql security definer set search_path = '' as $$
declare
  v_marca timestamptz := (select (valor #>> '{}')::timestamptz from privado.ajustes where clave = 'publicar_pendiente');
  v_url text := (select valor #>> '{}' from privado.ajustes where clave = 'deploy_hook_url');
begin
  if v_marca is null or v_marca > now() - interval '1 minute' then return 'nada'; end if;
  if v_url is null or v_url !~ '^https://api\.cloudflare\.com/' then return 'sin_hook'; end if;
  if to_regprocedure('net.http_post(text, jsonb, jsonb, jsonb, integer)') is null then return 'sin_pg_net'; end if;
  execute 'select net.http_post(url := $1, body := ''{}''::jsonb)' using v_url;
  delete from privado.ajustes where clave = 'publicar_pendiente' and (valor #>> '{}')::timestamptz = v_marca;
  insert into privado.ajustes (clave, valor) values ('publicado_en', to_jsonb(now()))
  on conflict (clave) do update set valor = excluded.valor, actualizado_en = now();
  return 'publicando';
end $$;

revoke execute on function privado.marcar_publicar(), privado.publicar_web() from public;

do $$
begin
  create extension if not exists pg_net;
exception when others then
  raise notice 'pg_net no disponible (%): la web no se republica sola', sqlerrm;
end $$;

do $$
begin
  create extension if not exists pg_cron;
  perform cron.schedule('publicar-web', '*/2 * * * *', 'select privado.publicar_web()');
exception when others then
  raise notice 'pg_cron no disponible (%): agenda publicar-web a mano en producción', sqlerrm;
end $$;
