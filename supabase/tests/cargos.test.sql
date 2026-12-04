-- Cargos extra a la cuenta de la estadía (libres o con producto), cuenta tipo factura y su paso por saldo,
-- check-out, reporte de caja, cuadre, anulación y permisos.
begin;
select plan(35);

select id as h from hoteles where slug = 'hotel-andy' \gset
select id as r201 from habitaciones where hotel_id = :'h' and numero = '201' \gset
select id as r202 from habitaciones where hotel_id = :'h' and numero = '202' \gset
select id as toallas from productos where hotel_id = :'h' and clave = 'toallas' \gset
select id as agua from productos where hotel_id = :'h' and clave = 'agua' \gset
update productos set precio_compra_centavos = 300 where id = :'toallas';
update productos set precio_venta_centavos = 100, precio_compra_centavos = 50 where id = :'agua';
select tests.crear_usuario('recepcion@test') as u_rec \gset
select tests.crear_usuario('duena@test') as u_duena \gset
insert into usuarios_hotel (hotel_id, user_id, rol, nombre) select id, :'u_duena', 'duena', 'Dueña' from hoteles where slug = 'hotel-andy';
select tests.crear_usuario('limpieza@test') as u_lim \gset
select tests.crear_usuario('duena-b@test') as u_b \gset
insert into usuarios_hotel (hotel_id, user_id, rol, nombre) values
  (:'h', :'u_rec', 'recepcion', 'Recepción'), (:'h', :'u_lim', 'limpieza', 'Camarera');
insert into hoteles (slug, nombre) values ('hotel-b', 'Hotel B') returning id as hb \gset
insert into usuarios_hotel (hotel_id, user_id, rol, nombre) values (:'hb', :'u_b', 'duena', 'Dueña B');

insert into huespedes (hotel_id, nombre, telefono) values (:'h', 'Ana Pérez', '0991234567') returning id as ana \gset
insert into reservas (hotel_id, habitacion_id, huesped_id, entrada, salida, personas, estado, fuente, total_centavos)
  values (:'h', :'r201', :'ana', privado.hoy(), privado.hoy() + 2, 2, 'confirmada', 'telefono', 20000) returning id as res \gset
insert into reservas (hotel_id, habitacion_id, entrada, salida, personas, estado, fuente, total_centavos, motivo_cancelacion)
  values (:'h', :'r202', privado.hoy() + 3, privado.hoy() + 4, 1, 'cancelada', 'telefono', 9000, 'x') returning id as cancelada \gset
insert into pagos (hotel_id, reserva_id, monto_centavos, medio, creado_en) values (:'h', :'res', 5000, 'efectivo', now() - interval '1 hour');
select check_in(:'res');

-- ── Cargar ──────────────────────────────────────────────────────────────────
select tests.como('recepcion@test');
select ajustar_stock(:'toallas', 'conteo', 10);
select id as libre from agregar_cargo(:'res', '  Excedente ', 1500) \gset
select is((select row(concepto, producto_id, medio, total_centavos, costo_unit_centavos)::text from consumos where id = :'libre'),
  row('Excedente', null::uuid, null::medio_pago, 1500, 0)::text, 'cargo libre: concepto sin espacios, sin producto, al cuarto, sin costo');
select is((select count(*)::int from movimientos_insumo where consumo_id = :'libre'), 0, 'el cargo libre no toca inventario');
select id as toalla from agregar_cargo(:'res', 'Toalla extraviada', 1000, 2, :'toallas') \gset
select is((select stock from productos where id = :'toallas'), 8::numeric, 'cargo con producto: descuenta la cantidad del stock');
select is((select row(tipo, cantidad, nota)::text from movimientos_insumo where consumo_id = :'toalla'),
  row('uso'::tipo_movimiento, -2::numeric, 'Toalla extraviada')::text, 'como movimiento uso, ligado al cargo');
select is((select total_centavos from consumos where id = :'toalla'), 2000, 'precio unitario × cantidad');
select registrar_consumo(:'agua', 1, :'res', null) as agua_c \gset
select tests.salir();
-- Horas distintas para fijar el orden de la cuenta (en un test todo pasa en el mismo now()).
update consumos set creado_en = now() - interval '30 minutes' where id = :'libre';
update consumos set creado_en = now() - interval '20 minutes' where id = :'toalla';
update consumos set creado_en = now() - interval '10 minutes' where id = :'agua_c';

-- ── Saldo, cuenta tipo factura, por cobrar y cuadre ─────────────────────────
select tests.como('recepcion@test');
select cuenta_reserva(:'res') as cta \gset
select is((:'cta'::jsonb ->> 'saldo_centavos')::int, 20000 + 1500 + 2000 + 100 - 5000, 'los cargos entran al saldo');
select ok(:'cta'::jsonb -> 'consumos_pendientes' @> '[{"producto": "Excedente", "total_centavos": 1500}]', 'y a los pendientes por su concepto');
select is((select array_agg(i ->> 'tipo' order by n) from jsonb_array_elements(:'cta'::jsonb -> 'items') with ordinality x (i, n)),
  '{hospedaje,cargo,cargo,consumo}', 'items: hospedaje primero, luego por hora');
select is(:'cta'::jsonb -> 'items' -> 0, '{"tipo": "hospedaje", "id": null, "concepto": "Hospedaje · 2 noches · habitación 201",
  "cantidad": 1, "precio_unitario": 20000, "total": 20000, "pagado": false}'::jsonb || jsonb_build_object('creado_en',
  :'cta'::jsonb -> 'items' -> 0 -> 'creado_en'), 'línea de hospedaje');
select is((:'cta'::jsonb -> 'items' -> 2) - 'creado_en', jsonb_build_object('tipo', 'cargo', 'id', :'toalla', 'concepto', 'Toalla extraviada',
  'cantidad', 2, 'precio_unitario', 1000, 'total', 2000, 'pagado', false), 'línea de cargo con producto: dice el concepto');
select ok(:'cta'::jsonb -> 'items' @> '[{"tipo": "consumo", "concepto": "Agua", "total": 100}]', 'el consumo sale con el nombre del producto');
select is(jsonb_build_object('subtotal', :'cta'::jsonb -> 'subtotal', 'iva', :'cta'::jsonb -> 'iva', 'total_cuenta', :'cta'::jsonb -> 'total_cuenta'),
  '{"subtotal": 23130, "iva": 470, "total_cuenta": 23600}'::jsonb, 'desglose como el reporte: 20000 + 1304 + 1739 + 87, IVA 196 + 261 + 13');
select is(reporte_caja(:'h') -> 'por_cobrar', '{"centavos": 18600, "reservas": 1}'::jsonb, 'el cargo entra al por cobrar');
select tests.como('duena@test');  -- el cuadre es solo de la dueña
select ok(cuadre_dia(:'h') -> 'por_producto' @> '[{"producto": "Excedente", "categoria": "Cargos", "total_centavos": 1500, "margen_centavos": 1500},
  {"producto": "Toalla extraviada", "categoria": "Cargos", "total_centavos": 2000, "margen_centavos": 1400}]', 'cuadre: categoría Cargos; el libre sin costo');
select is((cuadre_dia(:'h') ->> 'sin_costo')::int, 0, 'el cargo libre no cuenta como "sin costo"');
select tests.como('recepcion@test');

-- ── Anular ──────────────────────────────────────────────────────────────────
select anular_consumo(:'toalla', 'era del 202');
select is((select stock from productos where id = :'toallas'), 10::numeric, 'anular el cargo con producto devuelve el stock');
select is((cuenta_reserva(:'res') ->> 'saldo_centavos')::int, 18600 - 2000, 'y lo quita del saldo');
select ok(not cuenta_reserva(:'res') -> 'items' @> '[{"concepto": "Toalla extraviada"}]', 'y de la cuenta');
select id as quitar from agregar_cargo(:'res', 'Por error', 500) \gset
select anular_consumo(:'quitar');
select is((select count(*)::int from consumos where id = :'quitar' and anulado_en is not null), 1, 'un cargo libre también se anula (sin movimiento de stock)');

-- ── Check-out y reporte de caja ─────────────────────────────────────────────
select check_out(:'res', 'efectivo');
select is((select medio from consumos where id = :'libre'), 'efectivo'::medio_pago, 'el check-out cobra el cargo');
select is((cuenta_reserva(:'res') ->> 'saldo_centavos')::int, 15000, 'cobrado: el saldo vuelve a ser solo el hospedaje');
select ok(cuenta_reserva(:'res') -> 'items' @> '[{"tipo": "cargo", "concepto": "Excedente", "pagado": true}]', 'en la cuenta sale pagado');
select ok(reporte_caja(:'h') -> 'filas' @> '[{"concepto": "Excedente", "cantidad": 1, "valor": 1304, "iva": 196, "total": 1500,
  "medio": "efectivo", "cliente": "Ana Pérez", "habitacion": "201"}]', 'reporte de caja: el cargo con su concepto y su IVA');
select ok((cerrar_caja(:'h', 'tarde', 6600) ->> 'mensaje') like '%Excedente%', 'el mensaje del cierre nombra el cargo');
select id as tarde from agregar_cargo(:'res', 'Toalla manchada', 800) \gset
select is((cuenta_reserva(:'res') ->> 'saldo_centavos')::int, 15800, 'una reserva finalizada acepta cargos');

-- ── Validaciones ────────────────────────────────────────────────────────────
prepare sin_concepto as select agregar_cargo(:'res', '   ', 1000);
select throws_ok('sin_concepto', 'P0001', 'Escribe qué se está cobrando', 'concepto vacío');
prepare concepto_null as select agregar_cargo(:'res', null, 1000);
select throws_ok('concepto_null', 'P0001', 'Escribe qué se está cobrando', 'concepto null');
prepare largo as select agregar_cargo(:'res', repeat('x', 81), 1000);
select throws_ok('largo', 'P0001', 'El concepto puede tener hasta 80 letras', 'máximo 80 letras');
prepare precio_cero as select agregar_cargo(:'res', 'Excedente', 0);
select throws_ok('precio_cero', 'P0001', 'El precio tiene que ser mayor que 0', 'precio 0');
prepare cant_cero as select agregar_cargo(:'res', 'Excedente', 100, 0);
select throws_ok('cant_cero', 'P0001', 'La cantidad tiene que ser mayor que 0', 'cantidad 0');
select tests.salir();
select throws_ok(format('select agregar_cargo(%L, %L, 1000)', :'cancelada', 'Excedente'), 'P0001',
  format('La reserva %s está cancelada: no se le pueden agregar cargos', (select codigo from reservas where id = :'cancelada')),
  'reserva cancelada');
prepare sin_nada as insert into consumos (hotel_id, cantidad, precio_unit_centavos, reserva_id) values (:'h', 1, 100, :'res');
select throws_ok('sin_nada', '23514', null, 'CHECK: sin producto exige concepto');

-- ── Permisos ────────────────────────────────────────────────────────────────
select tests.como('limpieza@test');
prepare camarera as select agregar_cargo(:'res', 'Excedente', 1000);
select throws_ok('camarera', 'P0001', null, 'limpieza no agrega cargos');
select tests.como('duena-b@test');
prepare ajeno as select agregar_cargo(:'res', 'Excedente', 1000);
select throws_ok('ajeno', 'P0001', null, 'otro hotel no agrega cargos');
select tests.anon();
prepare anonimo as select agregar_cargo(:'res', 'Excedente', 1000);
select throws_ok('anonimo', '42501', null, 'anon no llama agregar_cargo');
select tests.salir();

select * from finish();
rollback;
