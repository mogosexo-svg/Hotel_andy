-- La web se republica cuando cambia lo que muestra (precios, tipos, datos del hotel), juntando cambios seguidos.
begin;
select plan(10);
select id as h from hoteles where slug = 'hotel-andy' \gset

delete from privado.ajustes where clave in ('publicar_pendiente', 'deploy_hook_url');
select is(privado.publicar_web(), 'nada', 'sin cambios no se publica');

update tarifas set precio_centavos = precio_centavos + 100 where hotel_id = :'h' and canal = 'directo';
select ok(exists (select 1 from privado.ajustes where clave = 'publicar_pendiente'), 'cambiar un precio deja la marca');
select is(privado.publicar_web(), 'nada', 'un cambio de hace segundos espera (junta varios cambios)');

update privado.ajustes set valor = to_jsonb(now() - interval '3 minutes') where clave = 'publicar_pendiente';
select is(privado.publicar_web(), 'sin_hook', 'sin deploy hook no se llama a nadie');
insert into privado.ajustes (clave, valor) values ('deploy_hook_url', to_jsonb('https://evil.example.com/x'::text));
select is(privado.publicar_web(), 'sin_hook', 'solo se acepta un deploy hook de Cloudflare o Vercel');
update privado.ajustes set valor = to_jsonb('https://api.vercel.com.evil.example/v1/integrations/deploy/x'::text) where clave = 'deploy_hook_url';
select is(privado.publicar_web(), 'sin_hook', 'un dominio que solo empieza parecido no pasa');
update privado.ajustes set valor = to_jsonb('https://api.cloudflare.com/client/v4/pages/webhooks/deploy_hooks/abc'::text) where clave = 'deploy_hook_url';
select ok(privado.publicar_web() in ('sin_pg_net', 'publicando'), 'con hook, publica (o avisa que falta pg_net)');
insert into privado.ajustes (clave, valor) values ('publicar_pendiente', to_jsonb(now() - interval '3 minutes')) on conflict (clave) do update set valor = excluded.valor;
update privado.ajustes set valor = to_jsonb('https://api.vercel.com/v1/integrations/deploy/prj_x/abc'::text) where clave = 'deploy_hook_url';
select ok(privado.publicar_web() in ('sin_pg_net', 'publicando'), 'acepta el deploy hook de Vercel');

delete from privado.ajustes where clave = 'publicar_pendiente';
update hoteles set reglas = jsonb_set(reglas, '{wifi}', 'true') where id = :'h';
select ok(exists (select 1 from privado.ajustes where clave = 'publicar_pendiente'), 'cambiar las reglas del hotel deja la marca');
delete from privado.ajustes where clave = 'publicar_pendiente';
update habitaciones set estado = estado where hotel_id = :'h';
select ok(not exists (select 1 from privado.ajustes where clave = 'publicar_pendiente'), 'un cambio de estado de cuarto no republica');

select * from finish();
rollback;
