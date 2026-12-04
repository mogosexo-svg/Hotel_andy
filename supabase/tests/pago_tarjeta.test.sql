-- Pago con tarjeta: entra en resumen, cierre, reporte y mensaje por su cuenta, sin tocar el efectivo esperado.
begin;
select plan(19);

select id as h from hoteles where slug = 'hotel-andy' \gset
select id as r101 from habitaciones where hotel_id = :'h' and numero = '101' \gset
select id as agua from productos where hotel_id = :'h' and clave = 'agua' \gset
update productos set precio_venta_centavos = 100 where id = :'agua';
select tests.crear_usuario('recepcion@test') as u_rec \gset
select tests.crear_usuario('duena@test') as u_duena \gset
insert into usuarios_hotel (hotel_id, user_id, rol, nombre) select id, :'u_duena', 'duena', 'Dueña' from hoteles where slug = 'hotel-andy';
insert into usuarios_hotel (hotel_id, user_id, rol, nombre) values (:'h', :'u_rec', 'recepcion', 'Recepción');
insert into reservas (hotel_id, habitacion_id, entrada, salida, personas, estado, fuente, total_centavos)
  values (:'h', :'r101', privado.hoy(), privado.hoy() + 1, 2, 'confirmada', 'telefono', 10000) returning id as res \gset

select ok('tarjeta' = any (enum_range(null::medio_pago)::text[]), 'medio_pago tiene tarjeta');
select is((select reglas -> 'pagos_en_hotel' from hoteles where id = :'h'), '["efectivo", "transferencia", "tarjeta"]'::jsonb,
  'reglas.pagos_en_hotel sale del seed');
select is((catalogo_publico() -> 'hotel' -> 'reglas') -> 'tv', '{"pulgadas": 32, "cable": true}'::jsonb, 'catalogo_publico expone la TV');
select is((catalogo_publico() -> 'hotel' -> 'reglas') -> 'minibar', 'true'::jsonb, 'y el minibar');
select is(catalogo_publico() -> 'hotel' -> 'reglas' -> 'anticipo' ->> 'medio', 'transferencia', 'el anticipo sigue por transferencia');

select tests.como('recepcion@test');
select registrar_pago(:'res', 5000, 'efectivo');
select registrar_pago(:'res', 3000, 'tarjeta');
select check_in(:'res');
select registrar_consumo(:'agua', 2, null, 'tarjeta');                     -- venta suelta: 200
select registrar_consumo(:'agua', 1, :'res', null);                        -- al cuarto: 100
select is(cobrar_pendientes(:'res', 'tarjeta'), '{"cobrado_centavos": 100, "n": 1}'::jsonb, 'cobrar_pendientes acepta tarjeta');
select is((registrar_salidas_turno(:'h', jsonb_build_array(
  jsonb_build_object('producto_id', :'agua', 'cantidad', 1, 'medio', 'tarjeta'))) -> 'items' -> 0 ->> 'medio'), 'tarjeta',
  'registrar_salidas_turno acepta tarjeta');                              -- 100 más

select resumen_caja(:'h') as r \gset
select is((:'r'::jsonb ->> 'tarjeta_centavos')::int, 3000 + 200 + 100 + 100, 'resumen: tarjeta_centavos aparte');
select is((:'r'::jsonb ->> 'efectivo_centavos')::int, 5000, 'resumen: la tarjeta no es efectivo');
select is((:'r'::jsonb ->> 'total_centavos')::int, 8400, 'resumen: el total la incluye');

select reporte_caja(:'h') as rep \gset
select is((select x from jsonb_array_elements(:'rep'::jsonb -> 'por_medio') x where x ->> 'medio' = 'tarjeta'),
  '{"medio": "tarjeta", "valor": 3348, "iva": 52, "total": 3400, "n": 4}'::jsonb, 'reporte: bloque propio de tarjeta');
select is((select array_agg(x ->> 'medio') from jsonb_array_elements(:'rep'::jsonb -> 'por_medio') x),
  array['efectivo', 'transferencia', 'tarjeta'], 'reporte: siempre los tres medios, aunque transferencia esté en 0');

select tests.como('duena@test');  -- el cuadre es solo de la dueña
select cuadre_dia(:'h') as cu \gset
select tests.como('recepcion@test');
select ok(:'cu'::jsonb -> 'por_medio' @> '[{"medio": "tarjeta", "total_centavos": 400}]', 'cuadre del día: ventas con tarjeta aparte');

select cerrar_caja(:'h', 'tarde', 5000) as c \gset
select is((:'c'::jsonb ->> 'efectivo_esperado_centavos')::int, 5000, 'cierre: la tarjeta no cuenta como efectivo esperado');
select is((:'c'::jsonb ->> 'diferencia_centavos')::int, 0, 'cierre: con el efectivo contado, cuadra');
select is((:'c'::jsonb ->> 'tarjeta_centavos')::int, 3400, 'cierre: tarjeta_centavos guardado');
select is((:'c'::jsonb ->> 'total_centavos')::int, 8400, 'cierre: total = efectivo + transferencia + tarjeta');
select is(split_part(:'c'::jsonb ->> 'mensaje', e'\n', 2), 'Entró: $50,00 en efectivo · $34,00 con tarjeta',
  'mensaje: tarjeta aparte; sin transferencias no se nombran');
select tests.como('duena@test');  -- el reporte de un cierre pasado es solo de la dueña
select is(reporte_cierre((:'c'::jsonb ->> 'id')::uuid) -> 'por_medio' -> 2 ->> 'total', '3400', 'reporte_cierre: el mismo bloque');
select tests.salir();

select * from finish();
rollback;
