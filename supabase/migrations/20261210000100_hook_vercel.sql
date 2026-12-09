-- La web pasa a Vercel: publicar_web acepta también un Deploy Hook de Vercel (además del de Cloudflare Pages).
-- Mismo cuerpo que 20261208000300_publicar_web.sql salvo la lista de dominios permitidos.
create or replace function privado.publicar_web() returns text language plpgsql security definer set search_path = '' as $$
declare
  v_marca timestamptz := (select (valor #>> '{}')::timestamptz from privado.ajustes where clave = 'publicar_pendiente');
  v_url text := (select valor #>> '{}' from privado.ajustes where clave = 'deploy_hook_url');
begin
  if v_marca is null or v_marca > now() - interval '1 minute' then return 'nada'; end if;
  if v_url is null or v_url !~ '^https://api\.(cloudflare\.com/|vercel\.com/v1/integrations/deploy/)' then return 'sin_hook'; end if;
  if to_regprocedure('net.http_post(text, jsonb, jsonb, jsonb, integer)') is null then return 'sin_pg_net'; end if;
  execute 'select net.http_post(url := $1, body := ''{}''::jsonb)' using v_url;
  delete from privado.ajustes where clave = 'publicar_pendiente' and (valor #>> '{}')::timestamptz = v_marca;
  insert into privado.ajustes (clave, valor) values ('publicado_en', to_jsonb(now()))
  on conflict (clave) do update set valor = excluded.valor, actualizado_en = now();
  return 'publicando';
end $$;

revoke execute on function privado.publicar_web() from public, anon, authenticated;
