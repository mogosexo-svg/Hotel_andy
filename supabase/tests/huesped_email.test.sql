-- Correo del huésped: acepta uno válido o null, rechaza el que no tiene @ o tiene espacios.
begin;
select plan(4);
select id as h from hoteles where slug = 'hotel-andy' \gset
select lives_ok($$insert into huespedes (hotel_id, nombre, email) values ('$$ || :'h' || $$', 'Ana', 'ana@correo.com')$$, 'acepta un correo válido');
select lives_ok($$insert into huespedes (hotel_id, nombre) values ('$$ || :'h' || $$', 'Luis')$$, 'acepta sin correo');
select throws_ok($$insert into huespedes (hotel_id, nombre, email) values ('$$ || :'h' || $$', 'Sin', 'anacorreo.com')$$, '23514', null, 'rechaza sin @');
select throws_ok($$insert into huespedes (hotel_id, nombre, email) values ('$$ || :'h' || $$', 'Esp', 'a b@correo.com')$$, '23514', null, 'rechaza espacios');
select * from finish();
rollback;
