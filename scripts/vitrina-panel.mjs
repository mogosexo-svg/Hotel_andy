#!/usr/bin/env node
/**
 * Vitrina del panel: abre /panel en Chromium (Playwright) con Supabase simulado y saca capturas.
 * Sirve para revisar la UI y para demos sin red ni base de datos.
 *
 *   node scripts/vitrina-panel.mjs                  # pnpm build + pnpm preview, capturas en vitrina/
 *   node scripts/vitrina-panel.mjs --url http://localhost:4321   # usa un servidor que ya corre
 *   node scripts/vitrina-panel.mjs --solo mapa,hoja --sin-build   # algunas escenas, sin compilar
 *   node scripts/vitrina-panel.mjs --pagina-entera   # capturas de todo el largo de la página
 *   node scripts/vitrina-panel.mjs --rol recepcion  # duena (por defecto) · recepcion · limpieza
 *
 * Los datos de demo viven SOLO aquí: el panel real nunca los ve. Salen de data/hotel.json
 * (23 habitaciones y sus tipos) y se reparten en estados variados alrededor de hoy.
 */
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
import { mkdirSync, readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');

const RAIZ = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const opt = (n, d) => {
  const i = args.indexOf(`--${n}`);
  return i >= 0 ? args[i + 1] : d;
};
const bandera = (n) => args.includes(`--${n}`);
const SALIDA = resolve(RAIZ, opt('salida', 'vitrina'));
const ROL = opt('rol', 'duena');
const SOLO = opt('solo', '')?.split(',').filter(Boolean) ?? [];
const PUERTO = Number(opt('puerto', '4329'));
// Supabase de mentira en local: lo usan el build (catálogo de la web) y el navegador (interceptado con page.route).
const SB = `http://127.0.0.1:${PUERTO + 1}`;
const CLAVE_SESION = `sb-${new URL(SB).hostname.split('.')[0]}-auth-token`;

// ---------- Datos de demo (desde data/hotel.json) ----------
const hotelJson = JSON.parse(readFileSync(join(RAIZ, 'data/hotel.json'), 'utf8'));
const hoy = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Guayaquil' }).format(new Date());
const dia = (n) => {
  const d = new Date(`${hoy}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};
const uid = (p, i) => `${p.padEnd(8, '0').slice(0, 8)}-0000-4000-8000-${String(i).padStart(12, '0')}`;
const HOTEL = uid('a0', 1);
const USUARIO = uid('b0', 1);

const tipos = Object.entries(hotelJson.tipos_habitacion).map(([clave, t], i) => ({
  id: uid('c0', i + 1),
  clave,
  hotel_id: HOTEL,
  nombre: t.nombre,
  max_personas: t.max_personas,
  orden: i,
  precio: t.precio_baja,
}));
const tipoDe = (clave) => tipos.find((t) => t.clave === clave);

// Estados repartidos para que se vean todos (Libre, Ocupado, Por limpiar, Limpiando, En arreglo).
const PATRON = ['ocupado', 'libre', 'ocupado', 'por_limpiar', 'libre', 'ocupado', 'limpiando', 'libre', 'ocupado', 'por_limpiar', 'ocupado', 'libre', 'mantenimiento', 'ocupado', 'libre', 'por_limpiar', 'ocupado', 'libre', 'limpiando', 'ocupado', 'libre', 'ocupado', 'libre'];
const habitaciones = hotelJson.habitaciones.map((h, i) => ({
  id: uid('d0', i + 1),
  hotel_id: HOTEL,
  numero: h.numero,
  piso: h.piso,
  estado: PATRON[i % PATRON.length],
  estado_desde: new Date(Date.now() - (i + 1) * 23 * 60000).toISOString(),
  tipo_id: tipoDe(h.tipo).id,
  activa: true,
}));

const NOMBRES = ['Carmen Quiñónez', 'Luis Cortez', 'Familia Valencia', 'Diana Arroyo', 'Jorge Mina', 'Paola Caicedo', 'Andrés Bone', 'Familia Preciado', 'Gabriela Estupiñán', 'Marco Ortiz', 'Rosa Angulo', 'Kevin Corozo', 'Lucía Montaño', 'Pedro Castillo', 'Ana Valencia', 'Familia Cuero'];
const huespedes = NOMBRES.map((nombre, i) => ({
  id: uid('e0', i + 1),
  hotel_id: HOTEL,
  nombre,
  documento: `08${String(10000000 + i * 734521).slice(0, 8)}`,
  telefono: `+5939${String(80000000 + i * 1234567).slice(0, 8)}`,
  email: null,
  procedencia: i % 3 ? 'Quito' : 'Cali',
}));

const reservas = [];
const pagos = [];
let n = 0;
const reservar = (hab, huesped, entrada, salida, estado, extra = {}) => {
  n++;
  const tipo = tipos.find((t) => t.id === hab.tipo_id);
  const noches = Math.max(1, (new Date(salida) - new Date(entrada)) / 864e5);
  const total = tipo.precio * 100 * noches;
  const r = {
    id: uid('f0', n),
    codigo: `HA-${String(2400 + n)}`,
    hotel_id: HOTEL,
    habitacion_id: hab.id,
    huesped_id: huesped.id,
    entrada,
    salida,
    personas: Math.min(tipo.max_personas, 2),
    mascota: n % 7 === 0,
    estado,
    fuente: ['whatsapp', 'booking', 'web', 'telefono', 'walk_in'][n % 5],
    canal: n % 5 === 1 ? 'booking' : 'directo',
    total_centavos: total,
    vence_en: null,
    notas: null,
    check_in_en: estado === 'en_curso' ? `${entrada}T19:${String(10 + n).slice(-2)}:00Z` : null,
    ...extra,
  };
  reservas.push(r);
  if (n % 3 !== 0) pagos.push({ id: uid('f1', n), reserva_id: r.id, monto_centavos: n % 2 ? total : total / 2, medio: 'transferencia' });
  return r;
};
let h = 0;
habitaciones.forEach((hab) => {
  if (hab.estado === 'ocupado') {
    const g = huespedes[h++ % huespedes.length];
    reservar(hab, g, dia(-(h % 3) - 1), dia(h % 4 === 0 ? 0 : (h % 3) + 1), 'en_curso');
  }
});
// Llegadas de hoy en cuartos libres y reservas futuras para la línea de tiempo.
habitaciones
  .filter((x) => x.estado === 'libre')
  .slice(0, 3)
  .forEach((hab, i) => reservar(hab, huespedes[(h + i) % huespedes.length], hoy, dia(2 + i), 'confirmada'));
habitaciones.slice(0, 12).forEach((hab, i) => reservar(hab, huespedes[(i + 5) % huespedes.length], dia(4 + (i % 5)), dia(6 + (i % 5)), i % 4 ? 'confirmada' : 'prereserva', i % 4 ? {} : { vence_en: new Date(Date.now() + 90 * 60000).toISOString() }));

const productos = hotelJson.insumos.slice(0, 8).map((p, i) => ({
  id: uid('a1', i + 1),
  hotel_id: HOTEL,
  nombre: p.nombre,
  unidad: p.unidad,
  minimo: p.minimo,
  stock: i < 2 ? Math.max(1, Math.round(p.minimo * 0.6)) : p.stock ?? p.minimo * 4,
}));

const DB = {
  hoteles: [{ id: HOTEL, nombre: hotelJson.hotel.nombre, check_in: '13:30:00', check_out: '11:30:00', telefono: hotelJson.hotel.telefono, reglas: {}, plan: 'C', dominio: hotelJson.hotel.dominio }],
  usuarios_hotel: [{ user_id: USUARIO, hotel_id: HOTEL, rol: ROL, nombre: { duena: 'Rosa Quiñónez', recepcion: 'Carlos Mina', limpieza: 'Mercedes Ayoví' }[ROL] ?? 'Demo', activo: true }],
  tipos_habitacion: tipos,
  habitaciones,
  huespedes,
  reservas,
  pagos,
  consumos: [],
  productos,
  alertas: [{ id: uid('a2', 1), hotel_id: HOTEL, tipo: 'stock_bajo', resuelta_en: null }, { id: uid('a2', 2), hotel_id: HOTEL, tipo: 'stock_bajo', resuelta_en: null }],
  temporadas: [
    { id: uid('a3', 1), hotel_id: HOTEL, nombre: 'Temporada baja', es_base: true, fechas: '{}' },
    { id: uid('a3', 2), hotel_id: HOTEL, nombre: 'Fin de año', es_base: false, fechas: `{[${dia(5)},${dia(14)})}` },
  ],
  tarifas: [],
  reportes_mantenimiento: [{ id: uid('a4', 1), habitacion_id: habitaciones.find((x) => x.estado === 'mantenimiento')?.id, nota: 'Gotea la ducha', resuelto_en: null }],
};

const tipoNombre = (id) => tipos.find((t) => t.id === id)?.nombre ?? '';
const habDe = (id) => habitaciones.find((x) => x.id === id);
const huespedDe = (id) => huespedes.find((x) => x.id === id);
const pagadoDe = (rid) => pagos.filter((p) => p.reserva_id === rid).reduce((a, p) => a + p.monto_centavos, 0);

const RPC = {
  catalogo_publico: () => ({
    hotel: { ...hotelJson.hotel, check_in: '13:30:00', check_out: '11:30:00', booking: { calificacion: 8.7, resenas: 238 }, reglas: hotelJson.reglas },
    tipos: tipos.map((t) => ({ id: t.id, clave: t.clave, nombre: t.nombre, max_personas: t.max_personas, descripcion: null, cuartos: habitaciones.filter((x) => x.tipo_id === t.id).length, desde_centavos: t.precio * 100 })),
  }),
  resumen_inicio: () => {
    const c = (e) => habitaciones.filter((x) => x.estado === e).length;
    const mov = (r) => ({ reserva_id: r.id, codigo: r.codigo, habitacion: habDe(r.habitacion_id).numero, huesped: huespedDe(r.huesped_id)?.nombre ?? null, personas: r.personas, estado: r.estado });
    return {
      cuartos: habitaciones.length,
      ocupados: c('ocupado'),
      ocupacion_pct: Math.round((100 * c('ocupado')) / habitaciones.length),
      por_limpiar: c('por_limpiar'),
      limpiando: c('limpiando'),
      en_arreglo: c('mantenimiento'),
      llegadas_hoy: reservas.filter((r) => r.entrada === hoy && r.estado !== 'cancelada').map(mov),
      salidas_hoy: reservas.filter((r) => r.salida === hoy && r.estado === 'en_curso').map(mov),
      insumos_bajos: productos.filter((p) => p.stock < p.minimo).map((p) => ({ producto_id: p.id, nombre: p.nombre, stock: p.stock, minimo: p.minimo, unidad: p.unidad })),
      dinero_mes_centavos: ROL === 'duena' ? 384500 : null,
    };
  },
  ocupacion_ingresos: () =>
    Array.from({ length: 30 }, (_, i) => {
      const d = dia(i - 29);
      const ocup = 8 + Math.round(7 * Math.sin(i / 4) + (i > 24 ? 6 : 0));
      return [
        { dia: d, canal: 'directo', cuartos_ocupados: ocup, cuartos_totales: 23, ingresos_centavos: ocup * 3200 },
        { dia: d, canal: 'booking', cuartos_ocupados: ocup, cuartos_totales: 23, ingresos_centavos: Math.round(ocup * 1400) },
      ];
    }).flat(),
  habitaciones_ocupadas: () =>
    reservas
      .filter((r) => r.estado === 'en_curso')
      .map((r) => {
        const hab = habDe(r.habitacion_id);
        const g = huespedDe(r.huesped_id);
        const pagado = pagadoDe(r.id);
        return { reserva_id: r.id, habitacion_id: hab.id, numero: hab.numero, piso: hab.piso, tipo: tipoNombre(hab.tipo_id), codigo: r.codigo, huesped: g.nombre, telefono: g.telefono, personas: r.personas, entrada: r.entrada, salida: r.salida, estado: r.estado, check_in_en: r.check_in_en, total_centavos: r.total_centavos, pagado_centavos: pagado, saldo_centavos: r.total_centavos - pagado };
      }),
  cuartos_por_limpiar: () =>
    habitaciones
      .filter((x) => x.estado === 'por_limpiar' || x.estado === 'limpiando')
      .map((x, i) => ({ habitacion_id: x.id, numero: x.numero, piso: x.piso, tipo: tipoNombre(x.tipo_id), estado: x.estado, llega_hoy: i === 0, proxima_llegada: i === 0 ? hoy : dia(i + 2) })),
  cuenta_reserva: ({ p_reserva }) => {
    const r = reservas.find((x) => x.id === p_reserva);
    const pagado = pagadoDe(p_reserva);
    const total = r?.total_centavos ?? 0;
    return { total_centavos: total, pagado_centavos: pagado, consumos_pendientes: [], consumos_pendientes_centavos: 0, saldo_centavos: total - pagado, items: [], subtotal: total, iva: 0, total_cuenta: total };
  },
  // Acciones: cambian el estado en la demo para que se vea la transición.
  empezar_limpieza: ({ p_habitacion }) => mover(p_habitacion, 'limpiando'),
  marcar_listo: ({ p_habitacion }) => mover(p_habitacion, 'libre'),
  deshacer_limpieza: ({ p_habitacion }) => mover(p_habitacion, 'por_limpiar'),
  liberar_mantenimiento: ({ p_habitacion }) => mover(p_habitacion, 'libre'),
};
// Cada escena arranca con el hotel como al principio (las acciones de una escena no se arrastran a la siguiente).
const ESTADO_INICIAL = habitaciones.map((x) => ({ estado: x.estado, estado_desde: x.estado_desde }));
const reiniciar = () => habitaciones.forEach((x, i) => Object.assign(x, ESTADO_INICIAL[i]));
function mover(id, estado) {
  const x = habDe(id);
  if (x) Object.assign(x, { estado, estado_desde: new Date().toISOString() });
  return null;
}

// ---------- PostgREST mínimo ----------
const EMBEBIDO_UNO = { habitaciones: 'habitacion_id', huespedes: 'huesped_id', tipos_habitacion: 'tipo_id', hoteles: 'hotel_id' };
const singular = { reservas: 'reserva', habitaciones: 'habitacion', huespedes: 'huesped', productos: 'producto' };

function valor(v) {
  if (v === 'null') return null;
  if (v === 'true') return true;
  if (v === 'false') return false;
  return v;
}
function cumple(fila, campo, expr) {
  const neg = expr.startsWith('not.');
  const e = neg ? expr.slice(4) : expr;
  const [op, ...resto] = e.split('.');
  const arg = resto.join('.');
  const v = fila[campo];
  let ok;
  switch (op) {
    case 'eq': ok = String(v) === String(valor(arg)); break;
    case 'neq': ok = String(v) !== String(valor(arg)); break;
    case 'gt': ok = v > arg; break;
    case 'gte': ok = v >= arg; break;
    case 'lt': ok = v < arg; break;
    case 'lte': ok = v <= arg; break;
    case 'is': ok = valor(arg) === null ? v == null : v === valor(arg); break;
    case 'in': ok = arg.replace(/^\(|\)$/g, '').split(',').map((s) => s.replace(/^"|"$/g, '')).includes(String(v)); break;
    case 'ilike': case 'like': ok = new RegExp(`^${arg.replace(/[*%]/g, '.*')}$`, 'i').test(String(v ?? '')); break;
    default: ok = true;
  }
  return neg ? !ok : ok;
}
function embeber(tabla, filas, select) {
  const re = /(\w+)(?:!\w+)?\(([^()]*(?:\([^()]*\))?[^()]*)\)/g;
  const emb = [...(select ?? '').matchAll(re)].map((m) => m[1]);
  return filas.map((f) => {
    const o = { ...f };
    if (tabla === 'habitaciones') o.tipos_habitacion = tipos.find((t) => t.id === f.tipo_id) ?? null;
    for (const e of emb) {
      if (EMBEBIDO_UNO[e]) o[e] = (DB[e] ?? []).find((x) => x.id === f[EMBEBIDO_UNO[e]]) ?? null;
      else if (singular[tabla]) o[e] = (DB[e] ?? []).filter((x) => x[`${singular[tabla]}_id`] === f.id);
    }
    return o;
  });
}
function rest(url, metodo, accept, prefer) {
  const tabla = url.pathname.replace('/rest/v1/', '');
  let filas = DB[tabla] ?? [];
  const sp = url.searchParams;
  for (const [k, v] of sp) {
    if (['select', 'order', 'limit', 'offset', 'or', 'and', 'on_conflict', 'columns'].includes(k)) continue;
    filas = filas.filter((f) => cumple(f, k, v));
  }
  const ord = sp.get('order');
  if (ord) {
    const [campo, dir] = ord.split(',')[0].split('.');
    filas = [...filas].sort((a, b) => (a[campo] > b[campo] ? 1 : a[campo] < b[campo] ? -1 : 0) * (dir === 'desc' ? -1 : 1));
  }
  if (sp.get('limit')) filas = filas.slice(0, Number(sp.get('limit')));
  filas = embeber(tabla, filas, sp.get('select'));
  const headers = { 'content-type': 'application/json', 'access-control-allow-origin': '*', 'access-control-expose-headers': 'content-range' };
  if (/count=exact/.test(prefer ?? '')) headers['content-range'] = `0-${Math.max(0, filas.length - 1)}/${filas.length}`;
  if (metodo === 'HEAD') return { status: 200, headers, body: '' };
  if (metodo !== 'GET') return { status: 200, headers, body: JSON.stringify(accept.includes('object') ? (filas[0] ?? {}) : filas) };
  if (accept.includes('vnd.pgrst.object')) {
    return filas.length ? { status: 200, headers, body: JSON.stringify(filas[0]) } : { status: 406, headers, body: JSON.stringify({ code: 'PGRST116', message: 'sin filas' }) };
  }
  return { status: 200, headers, body: JSON.stringify(filas) };
}

const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
const exp = Math.floor(Date.now() / 1000) + 86400;
const usuario = { id: USUARIO, aud: 'authenticated', role: 'authenticated', email: 'demo@hotelandy.test', app_metadata: {}, user_metadata: {}, created_at: new Date().toISOString() };
const token = `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: USUARIO, exp, role: 'authenticated', aud: 'authenticated' })}.demo`;
const sesion = { access_token: token, refresh_token: 'demo', token_type: 'bearer', expires_in: 86400, expires_at: exp, user: usuario };

const CORS = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*', 'access-control-expose-headers': 'content-range' };
/** Responde como Supabase: auth, PostgREST y RPC con los datos de demo. */
function responder(metodo, url, cabeceras, cuerpo) {
  const json = (status, o) => ({ status, headers: { ...CORS, 'content-type': 'application/json' }, body: JSON.stringify(o) });
  if (metodo === 'OPTIONS') return { status: 204, headers: CORS, body: '' };
  if (url.pathname.startsWith('/auth/v1/user')) return json(200, usuario);
  if (url.pathname.startsWith('/auth/v1/token')) return json(200, sesion);
  if (url.pathname.startsWith('/auth/v1/logout')) return { status: 204, headers: CORS, body: '' };
  if (url.pathname.startsWith('/rest/v1/rpc/')) {
    const fn = RPC[url.pathname.split('/').pop()];
    let args = {};
    try {
      args = cuerpo ? JSON.parse(cuerpo) : {};
    } catch {
      /* sin cuerpo */
    }
    return json(200, fn ? (fn(args) ?? null) : []);
  }
  if (url.pathname.startsWith('/rest/v1/')) {
    const r = rest(url, metodo, cabeceras['accept'] ?? '', cabeceras['prefer']);
    return { status: r.status, headers: { ...CORS, ...r.headers }, body: r.body };
  }
  return { status: 404, headers: CORS, body: '' };
}

function servidorSupabase() {
  const srv = createServer((req, res) => {
    let cuerpo = '';
    req.on('data', (c) => (cuerpo += c));
    req.on('end', () => {
      const r = responder(req.method, new URL(req.url, SB), req.headers, cuerpo);
      res.writeHead(r.status, r.headers);
      res.end(r.body);
    });
  });
  return new Promise((ok) => srv.listen(PUERTO + 1, '127.0.0.1', () => ok(srv)));
}

async function simular(page, { conSesion = true } = {}) {
  if (conSesion) await page.addInitScript(([k, v]) => window.localStorage.setItem(k, v), [CLAVE_SESION, JSON.stringify(sesion)]);
  // El recorrido de la primera vez tapa la pantalla: en la vitrina ya se vio.
  await page.addInitScript(() => {
    window.localStorage.setItem('hotel-andy.recorrido-inicio.v1', 'visto');
  });
  await page.route(`${SB}/**`, async (route) => {
    const req = route.request();
    const r = responder(req.method(), new URL(req.url()), req.headers(), req.postData() ?? '');
    return route.fulfill({ status: r.status, headers: r.headers, body: r.body });
  });
  // Realtime: canal que acepta y no manda nada (los cambios de la demo llegan por las acciones).
  await page.routeWebSocket(/\/realtime\/v1\/websocket/, (ws) => {
    ws.onMessage((m) => {
      try {
        const msg = JSON.parse(String(m));
        if (msg.event === 'phx_join' || msg.event === 'heartbeat') ws.send(JSON.stringify({ event: 'phx_reply', topic: msg.topic, ref: msg.ref, payload: { status: 'ok', response: {} } }));
      } catch {
        /* mensajes binarios: se ignoran */
      }
    });
  });
}

// ---------- Escenas ----------
const ESCENAS = {
  login: { hash: '', sesion: false },
  inicio: { hash: '#/inicio' },
  hotel: { hash: '#/inicio', antes: async (p) => p.getByRole('button', { name: /Cómo está el hotel/i }).first().click() },
  mapa: { hash: '#/cuartos' },
  hoja: { hash: '#/cuartos', antes: async (p) => p.locator('.cuarto.e-ocupado').first().click() },
  'hoja-limpiar': { hash: '#/cuartos', antes: async (p) => p.locator('.cuarto.e-por_limpiar').first().click() },
  ocupadas: { hash: '#/cuartos', antes: async (p) => p.getByRole('button', { name: /^Ocupadas/ }).click() },
  reservas: { hash: '#/reservas' },
  // A mitad de la transición: el color nuevo se extiende y el aviso con "Deshacer" baja su barrita.
  cambio: {
    hash: '#/cuartos',
    espera: 60,
    antes: async (p) => {
      await p.locator('.cuarto.e-por_limpiar').first().click();
      await p.waitForTimeout(500);
      await p.getByRole('dialog').getByRole('button', { name: /Empezar/ }).click();
      // Comprobación: la ola de color tiene que estar animándose en la habitación que cambió
      const olas = await p.locator('.cuarto__ola').count();
      if (!olas) process.stderr.write('! cambio: no apareció la ola de color\n');
    },
  },
  // Hoja arrastrada hacia abajo con el dedo (a medio gesto): sigue al dedo y el fondo se aclara.
  'hoja-arrastre': {
    hash: '#/cuartos',
    soloTactil: true,
    espera: 50,
    antes: async (p) => {
      await p.locator('.cuarto.e-ocupado').first().click();
      await p.waitForTimeout(600);
      const caja = await p.locator('.hoja__agarre').boundingBox();
      const x = caja.x + caja.width / 2;
      const y = caja.y + 30;
      const cdp = await p.context().newCDPSession(p);
      const toque = (type, yy) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y: yy }] });
      await toque('touchStart', y);
      for (let i = 1; i <= 8; i++) await toque('touchMove', y + i * 22);
    },
  },
  'cambio-fin': {
    hash: '#/cuartos',
    antes: async (p) => {
      await p.locator('.cuarto.e-por_limpiar').first().click();
      await p.waitForTimeout(500);
      await p.getByRole('dialog').getByRole('button', { name: /Empezar/ }).click();
    },
  },
  limpieza: { hash: '#/limpieza' },
};

async function servidor() {
  const url = opt('url');
  if (url) return { url, parar: () => {} };
  const env = { ...process.env, PUBLIC_SUPABASE_URL: SB, PUBLIC_SUPABASE_ANON_KEY: 'demo-anon', ASTRO_TELEMETRY_DISABLED: '1' };
  // El Supabase de demo es local: que ningún proxy de salida se meta.
  env.NO_PROXY = env.no_proxy = ['127.0.0.1', 'localhost', env.NO_PROXY].filter(Boolean).join(',');
  if (!bandera('sin-build')) {
    // Asíncrono: el Supabase de demo vive en este mismo proceso y tiene que contestarle al build.
    const codigo = await new Promise((ok) => spawn('pnpm', ['build'], { cwd: RAIZ, env, stdio: 'inherit' }).on('exit', ok));
    if (codigo !== 0) throw new Error('pnpm build falló');
  }
  const p = spawn('pnpm', ['preview', '--port', String(PUERTO), '--host', '127.0.0.1'], { cwd: RAIZ, env, stdio: ['ignore', 'pipe', 'pipe'], detached: true });
  const base = `http://127.0.0.1:${PUERTO}`;
  for (let i = 0; i < 60; i++) {
    try {
      if ((await fetch(`${base}/panel/`)).ok) break;
    } catch {
      /* todavía arrancando */
    }
    await new Promise((r) => setTimeout(r, 500));
  }
  return {
    url: base,
    parar: () => {
      try {
        process.kill(-p.pid);
      } catch {
        /* ya terminó */
      }
    },
  };
}

async function main() {
  mkdirSync(SALIDA, { recursive: true });
  const supa = await servidorSupabase();
  const srv = await servidor();
  const navegador = await chromium.launch();
  const anchos = [
    { nombre: '390', viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true },
    { nombre: '1440', viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 },
  ];
  const hechas = [];
  try {
    for (const ancho of anchos) {
      for (const reducido of [false, true]) {
        for (const [nombre, e] of Object.entries(ESCENAS)) {
          if (SOLO.length && !SOLO.includes(nombre)) continue;
          if (e.soloTactil && !ancho.hasTouch) continue;
          reiniciar();
          const ctx = await navegador.newContext({ ...ancho, reducedMotion: reducido ? 'reduce' : 'no-preference', locale: 'es-EC', timezoneId: 'America/Guayaquil' });
          const page = await ctx.newPage();
          const errores = [];
          page.on('pageerror', (err) => errores.push(err.message));
          await simular(page, { conSesion: e.sesion !== false });
          await page.goto(`${srv.url}/panel/${e.hash}`);
          await page.waitForLoadState('networkidle').catch(() => {});
          await page.waitForTimeout(900);
          if (e.antes) {
            await e.antes(page).catch((err) => errores.push(`escena: ${err.message}`));
            await page.waitForTimeout(e.espera ?? 800);
          }
          const archivo = join(SALIDA, `${nombre}-${ancho.nombre}${reducido ? '-quieto' : ''}.png`);
          // Por defecto, lo que se ve en la pantalla (la barra y el "+" fijos quedan en su sitio). --pagina-entera para todo el largo.
          await page.screenshot({ path: archivo, fullPage: bandera('pagina-entera') });
          hechas.push(archivo);
          if (errores.length) process.stderr.write(`! ${nombre} ${ancho.nombre}: ${errores.join(' | ')}\n`);
          await ctx.close();
        }
      }
    }
  } finally {
    await navegador.close();
    srv.parar();
    supa.close();
  }
  process.stdout.write(`${hechas.length} capturas en ${SALIDA}\n`);
}

main().catch((e) => {
  process.stderr.write(`${e.stack ?? e}\n`);
  process.exit(1);
});
