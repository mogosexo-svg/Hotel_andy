-- Rol finanzas (Aleida): lee el dinero y registra gastos; no opera el hotel, no ve huéspedes, insumos ni cuartos.
-- Gastos generales por categoría + facturas de insumos en gastos_resumen. Recepción no ve gastos.
begin;
select plan(64);

select id as h from hoteles where slug = 'hotel-andy' \gset
select privado.hoy() as hoy \gset
select id as r101 from habitaciones where hotel_id = :'h' and numero = '101' \gset
select id as jabon from productos where hotel_id = :'h' and clave = 'jabon' \gset
select id as cerveza from productos where hotel_id = :'h' and clave = 'cerveza' \gset
select id as cloro from productos where hotel_id = :'h' and clave = 'cloro' \gset
update productos set precio_venta_centavos = 300 where id = :'cerveza';
select tests.crear_usuario('duena@test') as u_duena \gset
select tests.crear_usuario('recepcion@test') as u_rec \gset
insert into usuarios_hotel (hotel_id, user_id, rol, nombre) values
  (:'h', :'u_duena', 'duena', 'Dueña'), (:'h', :'u_rec', 'recepcion', 'Recepción');
insert into hoteles (slug, nombre) values ('hotel-b', 'Hotel B') returning id as hb \gset

-- ── privado.crear_usuario_hotel ─────────────────────────────────────────────
select privado.crear_usuario_hotel(:'h', '  Finanzas@Test ', 'Aleida', 'finanzas', 'temporal-123') as u_fin \gset
select is((select email from auth.users where id = :'u_fin'), 'finanzas@test', 'crea el usuario de Auth con el correo en minúsculas');
select ok((select encrypted_password = extensions.crypt('temporal-123', encrypted_password) and email_confirmed_at is not null
  from auth.users where id = :'u_fin'), 'con la contraseña temporal y el correo confirmado');
select is((select count(*)::int from auth.identities where user_id = :'u_fin' and provider = 'email'), 1, 'y su identidad de correo');
select is((select rol::text || ' ' || nombre from usuarios_hotel where hotel_id = :'h' and user_id = :'u_fin'), 'finanzas Aleida',
  'y lo vincula al hotel con su rol');
select is(privado.crear_usuario_hotel(:'hb', 'finanzas@test', 'Aleida B', 'finanzas'), :'u_fin'::uuid,
  'un correo que ya existe solo se vincula (sin contraseña)');
delete from usuarios_hotel where hotel_id = :'hb' and user_id = :'u_fin';
select privado.crear_usuario_hotel(:'hb', 'finanzas-b@test', 'Finanzas B', 'finanzas', 'temporal-456') as u_fin_b \gset
select throws_ok($$select privado.crear_usuario_hotel('00000000-0000-4000-8000-0000000a0d1e', 'nueva@test', 'X', 'finanzas', 'corta')$$,
  'P0001', 'La contraseña temporal necesita al menos 8 caracteres', 'contraseña temporal corta: error');
select throws_ok($$select privado.crear_usuario_hotel('00000000-0000-4000-8000-0000000a0d1e', 'sin-arroba', 'X', 'finanzas', 'larga-123')$$,
  'P0001', null, 'correo no válido: error');
select tests.como('duena@test');
prepare duena_crea as select privado.crear_usuario_hotel(:'h', 'otra@test', 'X', 'duena', 'larga-123');
select throws_ok('duena_crea', '42501', null, 'nadie desde el panel puede crear usuarios así (solo el editor SQL)');
select tests.salir();

-- ── Datos: reserva con un pago de hoy, un cierre de ayer, facturas ──────────
insert into reservas (hotel_id, habitacion_id, entrada, salida, personas, estado, fuente, total_centavos)
  values (:'h', :'r101', date :'hoy', date :'hoy' + 2, 2, 'confirmada', 'telefono', 20000) returning id as res \gset
select (date :'hoy' - 1)::timestamp at time zone 'America/Guayaquil' as ayer_0 \gset
insert into cierres_caja (hotel_id, turno, fecha, desde, hasta, efectivo_esperado_centavos, transferencia_centavos,
  efectivo_contado_centavos, mensaje, cerrado_por) values
  (:'h', 'tarde', date :'hoy' - 1, :'ayer_0', :'ayer_0'::timestamptz + interval '15 hours', 4000, 0, 4000, 'x', :'u_rec')
  returning id as cierre \gset
select tests.como('recepcion@test');
select registrar_pago(:'res', 5000, 'efectivo');
select registrar_consumo(:'cerveza', 1, null, 'efectivo');
select tests.salir();
select tests.como('duena@test');
select cargar_factura(:'h', 'Distribuidora', 'F-1', date :'hoy' - 1,
  jsonb_build_array(jsonb_build_object('producto_id', :'jabon', 'cantidad', 10, 'costo_unit_centavos', 50),
                    jsonb_build_object('producto_id', :'cerveza', 'cantidad', 24, 'costo_unit_centavos', 80)));
select cargar_factura(:'h', 'Piscinas SA', null, date :'hoy',
  jsonb_build_array(jsonb_build_object('producto_id', :'cloro', 'cantidad', 2, 'costo_unit_centavos', 1500))) as f2 \gset
select cargar_factura(:'h', 'Distribuidora', 'F-3', date :'hoy',
  jsonb_build_array(jsonb_build_object('producto_id', :'cerveza', 'cantidad', 10, 'costo_unit_centavos', 100))) as f3 \gset
select anular_factura(:'f3', 'repetida');
select tests.salir();

-- ── finanzas registra y anula gastos ────────────────────────────────────────
select tests.como('finanzas@test');
select registrar_gasto(:'h', date :'hoy', 'servicios', 'Luz de noviembre', 3000, 'transferencia', 'CNEL',
  :'h' || '/gastos/luz.jpg') as g_luz \gset
select registrar_gasto(:'h', date :'hoy' - 1, 'servicios', '  Internet  ', 2000) as g_net \gset
select registrar_gasto(:'h', date :'hoy' - 1, 'sueldos', 'Quincena camarera', 20000, 'efectivo');
select registrar_gasto(:'h', date :'hoy' - 2, 'comisiones', 'Comisión Booking', 500) as g_anulado \gset
select registrar_gasto(:'h', date :'hoy' - 40, 'publicidad', 'Volantes', 900);
select lives_ok(format('select anular_gasto(%L, %L)', :'g_anulado', 'Era de otro mes'), 'finanzas anula un gasto con motivo');
select is((select concepto from gastos where id = :'g_net'), 'Internet', 'el concepto se guarda sin espacios sobrantes');
select is((select motivo_anulacion from gastos where id = :'g_anulado'), 'Era de otro mes', 'el anulado queda con su motivo');
prepare anular_otra_vez as select anular_gasto(:'g_anulado', 'otra');
select throws_ok('anular_otra_vez', 'P0001', 'Ese gasto ya está anulado', 'no se anula dos veces');
prepare anular_sin_motivo as select anular_gasto(:'g_luz', '  ');
select throws_ok('anular_sin_motivo', 'P0001', 'Escribe por qué se anula el gasto', 'anular pide motivo');
prepare g_cat as select registrar_gasto(:'h', date :'hoy', 'insumos', 'x', 100);
select throws_ok('g_cat', 'P0001', 'Elige una categoría de gasto', 'categoría fuera de la lista: error');
prepare g_cero as select registrar_gasto(:'h', date :'hoy', 'otros', 'x', 0);
select throws_ok('g_cero', 'P0001', 'El monto tiene que ser mayor que cero', 'monto cero: error');
prepare g_concepto as select registrar_gasto(:'h', date :'hoy', 'otros', '   ', 100);
select throws_ok('g_concepto', 'P0001', 'Escribe en qué se gastó', 'sin concepto: error');
prepare g_futuro as select registrar_gasto(:'h', date :'hoy' + 1, 'otros', 'x', 100);
select throws_ok('g_futuro', 'P0001', 'Elige la fecha del gasto (hoy o antes)', 'fecha futura: error');
prepare g_foto as select registrar_gasto(:'h', date :'hoy', 'otros', 'x', 100, null, null, :'hb' || '/gastos/x.jpg');
select throws_ok('g_foto', 'P0001', 'La foto del comprobante tiene que estar en la carpeta de gastos del hotel',
  'foto fuera de la carpeta de gastos del hotel: error');
prepare g_directo as insert into gastos (hotel_id, fecha, categoria, concepto, monto_centavos) values (:'h', date :'hoy', 'otros', 'x', 1);
select throws_ok('g_directo', '42501', null, 'nadie inserta gastos directo (solo RPC)');

-- ── finanzas lee el dinero ──────────────────────────────────────────────────
select is((select count(*)::int from gastos), 5, 'finanzas lee los gastos (anulados incluidos, como historial)');
select is((select count(*)::int from cierres_caja), 1, 'lee el historial de cierres');
select lives_ok(format('select reporte_cierre(%L)', :'cierre'), 'abre el reporte de un cierre');
-- Solo dinero (9 dic 2026): nada de insumos ni de cuartos. Las compras de insumos le llegan solo como total en gastos_resumen.
select is((select count(*)::int from compras) + (select count(*)::int from compras_lineas) + (select count(*)::int from productos)
  + (select count(*)::int from categorias) + (select count(*)::int from movimientos_insumo), 0,
  'no lee insumos: ni facturas, ni sus líneas, ni productos, ni categorías, ni movimientos');
select is((select count(*)::int from habitaciones) + (select count(*)::int from tipos_habitacion) + (select count(*)::int from reportes_mantenimiento), 0,
  'ni habitaciones, ni tipos de cuarto, ni reportes de daños');
prepare f_cuadre as select cuadre_dia(:'h');
select throws_ok('f_cuadre', 'P0001', 'No tienes permiso para hacer esto en este hotel', 'ni el cuadre por producto');
prepare f_ocupacion as select ocupacion_ingresos(:'h', 7);
select throws_ok('f_ocupacion', 'P0001', 'No tienes permiso para hacer esto en este hotel', 'ni la ocupación por cuarto');
select resumen_admin(:'h', date :'hoy' - 2, date :'hoy') as a \gset
select is((:'a'::jsonb -> 'ingresos' ->> 'total')::int, 5300, 've resumen_admin: el pago y la venta de hoy');

-- ── gastos_resumen ──────────────────────────────────────────────────────────
select gastos_resumen(:'h', date :'hoy' - 2, date :'hoy') as gr \gset
select is((:'gr'::jsonb ->> 'total')::int, 3000 + 2000 + 20000 + 500 + 1920 + 3000,
  'total: gastos no anulados + facturas no anuladas del período');
select is(:'gr'::jsonb -> 'por_categoria', jsonb_build_array(
  jsonb_build_object('origen', 'gasto', 'categoria', 'sueldos', 'etiqueta', 'Sueldos y pagos al personal', 'total', 20000, 'n', 1),
  jsonb_build_object('origen', 'gasto', 'categoria', 'servicios', 'etiqueta', 'Luz, agua, internet y teléfono', 'total', 5000, 'n', 2),
  jsonb_build_object('origen', 'insumos', 'categoria', 'piscina', 'etiqueta', 'Piscina', 'total', 3000, 'n', 1),
  jsonb_build_object('origen', 'insumos', 'categoria', 'bebidas', 'etiqueta', 'Bebidas', 'total', 1920, 'n', 1),
  jsonb_build_object('origen', 'insumos', 'categoria', 'bano', 'etiqueta', 'Baño y amenidades', 'total', 500, 'n', 1)),
  'por categoría: gastos por su categoría e insumos por la del producto, de mayor a menor');
select is((:'gr'::jsonb ->> 'total')::int, (select sum((x ->> 'total')::int)::int from jsonb_array_elements(:'gr'::jsonb -> 'por_categoria') x),
  'las categorías suman el total');
select is(:'gr'::jsonb -> 'por_dia', jsonb_build_array(
  jsonb_build_object('dia', date :'hoy' - 2, 'total', 0),
  jsonb_build_object('dia', date :'hoy' - 1, 'total', 2000 + 20000 + 500 + 1920),
  jsonb_build_object('dia', date :'hoy', 'total', 3000 + 3000)), 'por día: uno por día, el anulado no cuenta');
select is(jsonb_array_length(:'gr'::jsonb -> 'lista'), 5, 'lista: 3 gastos + 2 facturas (ni anulados ni fuera del período)');
select is((select array_agg(x ->> 'fecha' order by n) from jsonb_array_elements(:'gr'::jsonb -> 'lista') with ordinality t (x, n)),
  array[:'hoy', :'hoy', (date :'hoy' - 1)::text, (date :'hoy' - 1)::text, (date :'hoy' - 1)::text], 'lista: más recientes primero');
select is((select x from jsonb_array_elements(:'gr'::jsonb -> 'lista') x where x ->> 'id' = :'g_luz'),
  jsonb_build_object('id', :'g_luz', 'origen', 'gasto', 'fecha', date :'hoy', 'categoria', 'servicios',
    'etiqueta', 'Luz, agua, internet y teléfono', 'concepto', 'Luz de noviembre', 'proveedor', 'CNEL', 'monto', 3000,
    'medio', 'transferencia'), 'forma de un gasto en la lista');
select is((select x - 'id' from jsonb_array_elements(:'gr'::jsonb -> 'lista') x where x ->> 'proveedor' = 'Distribuidora'),
  jsonb_build_object('origen', 'compra', 'fecha', date :'hoy' - 1, 'categoria', 'insumos', 'etiqueta', 'Baño y amenidades, Bebidas',
    'concepto', 'Factura F-1', 'proveedor', 'Distribuidora', 'monto', 2420, 'medio', null), 'forma de una factura en la lista');
select is(:'gr'::jsonb -> 'resultado', jsonb_build_object('ingresos', 5300, 'gastos', 30420, 'neto', 5300 - 30420),
  'resultado: ingresos − gastos');
select is((:'gr'::jsonb -> 'resultado' ->> 'ingresos')::int, (:'a'::jsonb -> 'ingresos' ->> 'total')::int,
  'ingresos: los mismos que resumen_admin');
select is(gastos_resumen(:'h', date :'hoy' + 10, date :'hoy' + 10) - 'desde' - 'hasta',
  jsonb_build_object('total', 0, 'por_categoria', '[]'::jsonb, 'por_dia', jsonb_build_array(jsonb_build_object('dia', date :'hoy' + 10, 'total', 0)),
    'lista', '[]'::jsonb, 'resultado', jsonb_build_object('ingresos', 0, 'gastos', 0, 'neto', 0)), 'período vacío: ceros y listas vacías');
select lives_ok($$select gastos_resumen('00000000-0000-4000-8000-0000000a0d1e', date '2026-01-01', date '2026-12-31' + 1)$$,
  '366 días se aceptan');
prepare gr_largo as select gastos_resumen(:'h', date '2026-01-01', date '2027-01-02');
select throws_ok('gr_largo', 'P0001', 'Elige un período de 366 días o menos', '367 días: error claro');
prepare gr_reves as select gastos_resumen(:'h', date :'hoy', date :'hoy' - 1);
select throws_ok('gr_reves', 'P0001', 'La fecha final tiene que ser igual o posterior a la inicial', 'hasta antes que desde: error');
prepare gr_null as select gastos_resumen(:'h', null, date :'hoy');
select throws_ok('gr_null', 'P0001', 'Elige desde y hasta qué fecha', 'sin fecha: error');

-- ── finanzas NO opera el hotel ni ve huéspedes ──────────────────────────────
prepare f_pago as select registrar_pago(:'res', 100, 'efectivo');
select throws_ok('f_pago', 'P0001', 'No tienes permiso para hacer esto en este hotel', 'finanzas no registra pagos');
prepare f_cierre as select cerrar_caja(:'h', 'noche', 0, null);
select throws_ok('f_cierre', 'P0001', 'No tienes permiso para hacer esto en este hotel', 'ni cierra caja');
prepare f_checkin as select check_in(:'res');
select throws_ok('f_checkin', 'P0001', 'No tienes permiso para hacer esto en este hotel', 'ni hace check-in');
prepare f_consumo as select registrar_consumo(:'cerveza', 1, null, 'efectivo');
select throws_ok('f_consumo', 'P0001', 'No tienes permiso para hacer esto en este hotel', 'ni vende');
prepare f_horas as select guardar_horas_cierre(:'h', '15:00', '22:00');
select throws_ok('f_horas', 'P0001', 'No tienes permiso para hacer esto en este hotel', 'ni cambia Ajustes (horas de cierre)');
prepare f_inicio as select resumen_inicio(:'h');
select throws_ok('f_inicio', 'P0001', null, 'ni ve el Inicio de operación');
select is((select count(*)::int from huespedes) + (select count(*)::int from reservas) + (select count(*)::int from pagos)
  + (select count(*)::int from consumos) + (select count(*)::int from config) + (select count(*)::int from auditoria), 0,
  'no lee huéspedes, reservas, pagos, consumos, config ni auditoría directo');
update hoteles set nombre = 'Hackeado' where id = :'h';
update productos set precio_venta_centavos = 1 where id = :'cerveza';
select tests.salir();
select is((select nombre from hoteles where id = :'h') || (select precio_venta_centavos from productos where id = :'cerveza')::text,
  'Hotel Andy300', 'finanzas no edita el hotel ni los productos');

-- ── Recepción no ve ni registra gastos ──────────────────────────────────────
select tests.como('recepcion@test');
select is((select count(*)::int from gastos), 0, 'recepción no ve gastos');
prepare r_gasto as select registrar_gasto(:'h', date :'hoy', 'otros', 'x', 100);
select throws_ok('r_gasto', 'P0001', 'No tienes permiso para hacer esto en este hotel', 'recepción no registra gastos');
prepare r_anular as select anular_gasto(:'g_luz', 'x');
select throws_ok('r_anular', 'P0001', 'No tienes permiso para hacer esto en este hotel', 'ni los anula');
prepare r_resumen as select gastos_resumen(:'h', date :'hoy', date :'hoy');
select throws_ok('r_resumen', 'P0001', 'No tienes permiso para hacer esto en este hotel', 'ni ve el resumen de gastos');
select is((select count(*)::int from cierres_caja), 0, 'y sigue sin ver el historial de cierres');
select tests.salir();

-- ── La dueña ────────────────────────────────────────────────────────────────
select tests.como('duena@test');
select is((select count(*)::int from gastos), 5, 'la dueña ve los gastos');
select is(gastos_resumen(:'h', date :'hoy' - 2, date :'hoy'), :'gr'::jsonb, 'y el mismo resumen que finanzas');
select lives_ok(format('select registrar_gasto(%L, %L, %L, %L, 100)', :'h', :'hoy', 'otros', 'Candado'), 'y registra gastos');
select tests.salir();

-- ── Otro hotel y anon ───────────────────────────────────────────────────────
select tests.como('finanzas-b@test');
select is((select count(*)::int from gastos) + (select count(*)::int from compras) + (select count(*)::int from cierres_caja), 0,
  'finanzas de otro hotel no ve gastos, facturas ni cierres');
prepare b_resumen as select gastos_resumen(:'h', date :'hoy', date :'hoy');
select throws_ok('b_resumen', 'P0001', null, 'ni el resumen de gastos ajeno');
prepare b_gasto as select registrar_gasto(:'h', date :'hoy', 'otros', 'x', 100);
select throws_ok('b_gasto', 'P0001', null, 'ni registra gastos en otro hotel');
prepare b_anular as select anular_gasto(:'g_luz', 'x');
select throws_ok('b_anular', 'P0001', null, 'ni anula gastos ajenos');
prepare b_admin as select resumen_admin(:'h', date :'hoy', date :'hoy');
select throws_ok('b_admin', 'P0001', null, 'ni resumen_admin ajeno');
select tests.anon();
prepare anon_gr as select gastos_resumen(:'h', date :'hoy', date :'hoy');
select throws_ok('anon_gr', '42501', null, 'anon no llama gastos_resumen');
select tests.salir();

select * from finish();
rollback;
