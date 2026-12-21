#!/usr/bin/env node
// Arma los flujos de WhatsApp de n8n a partir de n8n/logica/guardia.cjs y n8n/prompts/asistente.md.
// Uso: node scripts/armar-flujos-n8n.mjs   (escribe n8n/flujos/whatsapp-*.json)
// Los flujos no llevan credenciales: al importarlos en n8n se eligen por nombre (ver docs/WHATSAPP-META.md).
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { catalogoParaFlujo } from './fotos-whatsapp.mjs';

const raiz = join(dirname(fileURLToPath(import.meta.url)), '..');
const guardia = readFileSync(join(raiz, 'n8n/logica/guardia.cjs'), 'utf8');
const lectorIcal = readFileSync(join(raiz, 'n8n/logica/ical.cjs'), 'utf8');
const prompt = readFileSync(join(raiz, 'n8n/prompts/asistente.md'), 'utf8');
const CATALOGO_FOTOS = JSON.stringify(catalogoParaFlujo());

// ── Ajustes compartidos ────────────────────────────────────────────────────────────────────────
const GRAPH = 'https://graph.facebook.com/v23.0';
// Proveedor de WhatsApp: WA_PROVEEDOR=meta (por defecto) o zernio. La guardia arma URL y cuerpo (armarEnvio);
// aquí cada envío se bifurca a la credencial que toca. Las claves solo viven en las credenciales de n8n.
const SUPA = '={{ $env.SUPABASE_URL }}';
const rpc = (nombre) => `={{ $env.SUPABASE_URL }}/rest/v1/rpc/${nombre}`;
const CRED_SUPA = { httpHeaderAuth: { id: '', name: 'Supabase secret (service_role)' } };
const CRED_WA = { httpHeaderAuth: { id: '', name: 'WhatsApp Meta (Bearer)' } };
const CRED_ZERNIO = { httpHeaderAuth: { id: '', name: 'Zernio (Bearer)' } };
const CRED_CLAUDE = { anthropicApi: { id: '', name: 'Anthropic' } };
const HOY = "$now.setZone('America/Guayaquil').toFormat('yyyy-MM-dd')";

/** Código de un nodo Code: la guardia completa + lo propio del nodo. */
const codigo = (cuerpo) => `${guardia}\n// ───────────── Lo propio de este nodo ─────────────\nconst g = guardia;\n${cuerpo.trim()}\n`;

let x = 0;
const nodo = (name, type, typeVersion, parameters, pos, extra = {}) => ({ parameters, name, type, typeVersion, position: pos ?? [(x += 260), 0], ...extra });
const code = (name, cuerpo, pos, modo = 'runOnceForAllItems') => nodo(name, 'n8n-nodes-base.code', 2, { mode: modo, jsCode: codigo(cuerpo) }, pos);
const http = (name, { method = 'POST', url, body, cred = CRED_SUPA, opciones = {}, extra = {}, cabeceras }, pos) =>
  nodo(
    name,
    'n8n-nodes-base.httpRequest',
    4.2,
    {
      method,
      url,
      authentication: 'genericCredentialType',
      genericAuthType: 'httpHeaderAuth',
      ...(cabeceras ? { sendHeaders: true, headerParameters: { parameters: Object.entries(cabeceras).map(([name, value]) => ({ name, value })) } } : {}),
      ...(body ? { sendBody: true, specifyBody: 'json', jsonBody: body } : {}),
      options: { timeout: 15000, ...opciones },
    },
    pos,
    { credentials: cred, ...extra },
  );
/** RPC de Supabase con la clave secreta. Los errores de negocio (P0001) no detienen el flujo. */
const llamarRpc = (name, nombre, body, pos, extra = {}) =>
  http(name, { url: rpc(nombre), body, opciones: { response: { response: { neverError: true } } }, extra }, pos);

const conectar = (pares) => {
  const c = {};
  for (const [de, a, salida = 0, tipo = 'main'] of pares) {
    c[de] ??= {};
    c[de][tipo] ??= [];
    while (c[de][tipo].length <= salida) c[de][tipo].push([]);
    c[de][tipo][salida].push({ node: a, type: tipo, index: 0 });
  }
  return c;
};

const flujo = (name, nodes, connections, extra = {}) => ({
  name,
  nodes,
  connections,
  settings: { executionOrder: 'v1', timezone: 'America/Guayaquil', saveDataSuccessExecution: 'none', saveManualExecutions: true, ...extra.settings },
  pinData: {},
  meta: { generadoPor: 'scripts/armar-flujos-n8n.mjs: no editar a mano' },
});

const switchPorRuta = (name, rutas, pos) =>
  nodo(
    name,
    'n8n-nodes-base.switch',
    3.2,
    {
      rules: {
        values: rutas.map((r) => ({
          conditions: {
            options: { caseSensitive: true, leftValue: '', typeValidation: 'strict', version: 2 },
            conditions: [{ leftValue: '={{ $json.ruta }}', rightValue: r, operator: { type: 'string', operation: 'equals' } }],
            combinator: 'and',
          },
          renameOutput: true,
          outputKey: r,
        })),
      },
      options: {},
    },
    pos,
  );

const siIgual = (name, izquierda, derecha, pos) =>
  nodo(
    name,
    'n8n-nodes-base.if',
    2.2,
    {
      conditions: {
        options: { caseSensitive: true, leftValue: '', typeValidation: 'loose', version: 2 },
        conditions: [{ leftValue: izquierda, rightValue: derecha, operator: { type: 'string', operation: 'equals' } }],
        combinator: 'and',
      },
      options: {},
    },
    pos,
  );

/**
 * Un envío de WhatsApp por el proveedor configurado: [Armar] → ¿Zernio? → `nombre` (Meta) | `nombre · Zernio`.
 * `armar` (opcional) es el código de un nodo por ítem que devuelve `g.armarEnvio(...)`; sin él, el ítem ya trae `envio`.
 * Devuelve { nodos, entrada, salidas, conexiones } para cablearlo.
 */
function envioWa(nombre, { armar, neverError = true, extra = {} }, [px, py]) {
  const nodos = [];
  const conexiones = [];
  const pregunta = `¿Por Zernio? (${nombre})`;
  if (armar) {
    nodos.push(code(`Armar envío (${nombre})`, `const j = $input.item.json;\nreturn { json: { ...j, envio: ${armar.trim()} } };`, [px, py], 'runOnceForEachItem'));
    conexiones.push([`Armar envío (${nombre})`, pregunta]);
  }
  const d = armar ? 220 : 0;
  nodos.push(siIgual(pregunta, '={{ $json.envio.proveedor }}', 'zernio', [px + d, py]));
  const comun = { url: '={{ $json.envio.url }}', body: '={{ JSON.stringify($json.envio.body) }}', opciones: neverError ? { response: { response: { neverError: true } } } : {}, extra };
  nodos.push(http(`${nombre} · Zernio`, { ...comun, cred: CRED_ZERNIO, cabeceras: { 'Idempotency-Key': `={{ $execution.id }}-${nombre.normalize('NFD').replace(/[^A-Za-z0-9]+/g, '-').toLowerCase()}-{{ $runIndex }}-{{ $itemIndex }}` } }, [px + d + 220, py - 90]));
  nodos.push(http(nombre, { ...comun, cred: CRED_WA }, [px + d + 220, py + 90]));
  conexiones.push([pregunta, `${nombre} · Zernio`, 0], [pregunta, nombre, 1]);
  return { nodos, entrada: armar ? `Armar envío (${nombre})` : pregunta, salidas: [`${nombre} · Zernio`, nombre], conexiones };
}
/** Id del mensaje enviado en la respuesta de Meta o de Zernio (expresión de n8n). */
const ID_ENVIADO = '(($json.messages && $json.messages[0] && $json.messages[0].id) || $json.messageId || null)';

// ═══════════════ Flujo A · Asistente de WhatsApp (entrada) ═══════════════════════════════════════
const preparar = `
// Meta o Zernio firman cada POST: sin firma válida no se procesa nada (alguien más está llamando al webhook).
const crypto = require('crypto');
const req = $input.first();
let crudo;
try { crudo = await this.helpers.getBinaryDataBuffer(0, 'data'); } catch (e) { crudo = null; }
if (!crudo) return [];
const cabeceras = req.json.headers || {};
if (!g.webhookValido($env, crudo, cabeceras, crypto)) return [];
let body = req.json.body;
if (!body || typeof body !== 'object') { try { body = JSON.parse(crudo.toString('utf8')); } catch (e) { return []; } }
const hoy = ${HOY};
return g.extraerMensajes(body, g.proveedorWa($env)).map((m) => {
  const texto = g.limpiarEntrada(m.texto);
  return { json: { ...m, texto, hoy, hotel_id: $env.HOTEL_ID, inyeccion: g.detectarInyeccion(m.texto), pide_asesor: g.pideAsesor(m.texto), mensaje_modelo: g.envolverMensaje(m.texto) } };
});`;

const decidir = `
// Une el mensaje con lo que dijo la base y elige qué hacer con él.
return $input.all().map((it, i) => {
  const m = $('Preparar').itemMatching(i).json;
  const r = it.json || {};
  const base = { ...m, conversacion_id: r.conversacion_id, extranjero: r.extranjero === true, atiende: r.atiende, nueva: r.nueva === true };
  let ruta = 'bot';
  let motivo = null;
  if (!r.conversacion_id) ruta = 'error';                      // la base no respondió: lo ve una persona en el log de n8n
  else if (r.duplicado) ruta = 'nada';                         // Meta o Zernio reintentó el mismo mensaje
  else if (m.tipo === 'imagen') ruta = 'comprobante';          // toda foto o PDF va a aprobación en el panel
  else if (r.atiende === 'persona') ruta = r.extranjero && r.nueva ? 'extranjero' : 'nada';
  else if (m.inyeccion.length) { ruta = 'asesor'; motivo = 'Mensaje sospechoso (' + m.inyeccion.join(', ') + '): revísalo antes de responder.'; }
  else if (m.pide_asesor) { ruta = 'asesor'; motivo = 'El cliente pidió hablar con una persona.'; }
  else if (m.tipo === 'otro') ruta = 'otro';
  return { json: { ...base, ruta, motivo } };
});`;

const respuestaComprobante = `
return $input.all().map((it, i) => {
  const m = $('Decidir').itemMatching(i).json;
  const r = it.json || {};
  const respuesta = r.comprobante_id
    ? (r.asociado && r.codigo
        ? 'Recibimos tu comprobante de la reserva ' + r.codigo + '. Una persona lo revisa y te confirmamos por aquí.'
        : 'Recibimos tu comprobante. Una persona lo revisa y te escribe por aquí.')
    : 'No pudimos guardar tu comprobante. Por favor vuelve a enviarlo como foto o PDF.';
  return { json: { telefono: m.telefono, zernio_conversacion: m.zernio_conversacion, respuesta } };
});`;

const revisar = `
// Última capa: lo que no pasa la revisión no se envía y la conversación pasa a una persona.
// Antes se quita la línea [fotos: …]: las fotos salen de esta lista fija y no se repiten en 24 h por teléfono.
const CATALOGO = ${CATALOGO_FOTOS};
const memoria = $getWorkflowStaticData('global');
memoria.fotos = memoria.fotos || {};
const ahora = Date.now();
for (const tel of Object.keys(memoria.fotos)) {
  for (const c of Object.keys(memoria.fotos[tel])) if (ahora - memoria.fotos[tel][c] > 864e5) delete memoria.fotos[tel][c];
  if (!Object.keys(memoria.fotos[tel]).length) delete memoria.fotos[tel];
}
return $input.all().map((it, i) => {
  const m = $('Decidir').itemMatching(i).json;
  const previas = memoria.fotos[m.telefono] || {};
  const f = g.extraerFotos(it.json.output, CATALOGO, Object.keys(previas));
  const r = g.revisarSalida(f.texto);
  if (!r.ok)
    return { json: { telefono: m.telefono, zernio_conversacion: m.zernio_conversacion, respuesta: g.RESPUESTA_FALLO, ruta: 'bloqueada', motivo: 'Respuesta del asistente bloqueada (' + r.motivo + '): revisa la conversación.', hotel_id: m.hotel_id, fotos: [] } };
  if (f.claves.length) {
    memoria.fotos[m.telefono] = { ...previas };
    for (const c of f.claves) memoria.fotos[m.telefono][c] = ahora;
  }
  const fotos = g.mensajesFotos(f.claves, CATALOGO, '');
  return { json: { telefono: m.telefono, zernio_conversacion: m.zernio_conversacion, respuesta: r.texto, ruta: 'enviar', fotos, foto_prueba: fotos.length ? fotos[0].link : '' } };
});`;

const armarFotos = `
// Una foto por ítem. Si la web principal no responde, los enlaces van a la de respaldo (Cloudflare).
const ok = (r) => r && Number(r.statusCode) >= 200 && Number(r.statusCode) < 400;
const salida = [];
$input.all().forEach((it, i) => {
  const m = $('Revisar respuesta').itemMatching(i).json;
  const base = ok(it.json) || !$env.WEB_URL_RESPALDO ? $env.WEB_URL : $env.WEB_URL_RESPALDO;
  for (const f of m.fotos) salida.push({ json: { telefono: m.telefono, zernio_conversacion: m.zernio_conversacion, link: String(base || '').replace(/\\/+$/, '') + f.link, caption: f.caption } });
});
return salida;`;

const promptSistema =
  '=' +
  prompt
    .replace(/^# .*\n+/, '')
    .replace(
      '{{HOY}}',
      "{{ $now.setZone('America/Guayaquil').setLocale('es').toFormat(\"cccc d 'de' LLLL 'de' yyyy\") }} ({{ $now.setZone('America/Guayaquil').toFormat('yyyy-MM-dd') }})",
    );

const ENTRADAS_HERRAMIENTAS = ['accion', 'telefono', 'hotel_id', 'conversacion_wa', 'motivo', 'args'];

// Envíos del asistente (Meta o Zernio según WA_PROVEEDOR)
const envioFoto = envioWa(
  'Enviar foto',
  { armar: "g.armarEnvio($env, j, { tipo: 'imagen', link: j.link, caption: j.caption })", extra: { onError: 'continueRegularOutput' } },
  [2940, -160],
);
const envioTexto = envioWa(
  'Enviar WhatsApp',
  { armar: "g.armarEnvio($env, j, { tipo: 'texto', texto: j.respuesta })", extra: { retryOnFail: true, maxTries: 3, waitBetweenTries: 2000 } },
  [3060, 0],
);

x = 0;
const A = [
  nodo('Meta verifica', 'n8n-nodes-base.webhook', 2, { httpMethod: 'GET', path: 'whatsapp', responseMode: 'responseNode', options: {} }, [0, -300], { webhookId: 'hotel-andy-whatsapp-get' }),
  code(
    'Token correcto',
    `
const q = $input.first().json.query || {};
const ok = q['hub.mode'] === 'subscribe' && $env.WA_VERIFY_TOKEN && q['hub.verify_token'] === $env.WA_VERIFY_TOKEN;
return [{ json: { ok, challenge: ok ? String(q['hub.challenge'] || '') : 'token incorrecto' } }];`,
    [260, -300],
  ),
  nodo(
    'Responder a Meta',
    'n8n-nodes-base.respondToWebhook',
    1.1,
    { respondWith: 'text', responseBody: '={{ $json.challenge }}', options: { responseCode: '={{ $json.ok ? 200 : 403 }}' } },
    [520, -300],
  ),

  nodo('WhatsApp entrante', 'n8n-nodes-base.webhook', 2, { httpMethod: 'POST', path: 'whatsapp', responseMode: 'onReceived', options: { rawBody: true } }, [0, 0], {
    webhookId: 'hotel-andy-whatsapp-post',
  }),
  code('Preparar', preparar, [260, 0]),
  llamarRpc(
    'Registrar mensaje',
    'registrar_mensaje_wa',
    "={{ JSON.stringify({ p_hotel: $json.hotel_id, p_telefono: $json.telefono, p_direccion: 'entrante', p_texto: $json.tipo === 'imagen' ? '[comprobante] ' + $json.texto : $json.tipo === 'otro' ? '[audio u otro archivo]' : $json.texto, p_wa_message_id: $json.wa_id }) }}",
    [520, 0],
  ),
  code('Decidir', decidir, [780, 0]),
  switchPorRuta('Según el caso', ['bot', 'comprobante', 'asesor', 'extranjero', 'otro'], [1040, 0]),

  // Asistente
  nodo(
    'Asistente',
    '@n8n/n8n-nodes-langchain.agent',
    2,
    { promptType: 'define', text: '={{ $json.mensaje_modelo }}', options: { systemMessage: promptSistema, maxIterations: 6 } },
    [1400, -360],
  ),
  nodo(
    'Claude Haiku',
    '@n8n/n8n-nodes-langchain.lmChatAnthropic',
    1.3,
    { model: { __rl: true, value: 'claude-haiku-5-5', mode: 'id' }, options: { maxTokensToSample: 600, temperature: 0.3 } },
    [1240, -120],
    { credentials: CRED_CLAUDE },
  ),
  nodo(
    'Memoria por teléfono',
    '@n8n/n8n-nodes-langchain.memoryBufferWindow',
    1.3,
    { sessionIdType: 'customKey', sessionKey: "={{ $('Decidir').item.json.telefono }}", contextWindowLength: 10 },
    [1380, -120],
  ),
  nodo(
    'Consultas del hotel',
    '@n8n/n8n-nodes-langchain.mcpClientTool',
    1.2,
    { endpointUrl: '={{ $env.N8N_MCP_URL }}', serverTransport: 'httpStreamable', authentication: 'bearerAuth', include: 'all' },
    [1520, -120],
    { credentials: { httpBearerAuth: { id: '', name: 'MCP hotel-andy (Bearer)' } } },
  ),
  nodo(
    'apartar_cuarto',
    '@n8n/n8n-nodes-langchain.toolWorkflow',
    2.2,
    {
      description:
        'Aparta (pre-reserva) un cuarto por 2 horas cuando el cliente ya eligió y confirmó. Necesita tipo_id (de disponibilidad), entrada y salida AAAA-MM-DD, personas, nombre completo, si viaja con mascota y que el cliente haya aceptado que guardemos sus datos para la reserva. Los datos para transferir el anticipo se le envían solos por este chat: no los escribas tú. Devuelve el código y el vencimiento, o un error para explicarle al cliente.',
      workflowId: { __rl: true, value: '', mode: 'list', cachedResultName: 'WhatsApp · herramientas' },
      workflowInputs: {
        mappingMode: 'defineBelow',
        value: {
          accion: 'apartar',
          // El teléfono sale de la conversación, nunca del modelo.
          telefono: "={{ $('Decidir').item.json.telefono }}",
          hotel_id: "={{ $('Decidir').item.json.hotel_id }}",
          conversacion_wa: "={{ $('Decidir').item.json.zernio_conversacion || '' }}",
          motivo: '',
          args: "={{ JSON.stringify({ tipo_id: $fromAI('tipo_id', 'Id del tipo de habitación que devolvió disponibilidad', 'string'), entrada: $fromAI('entrada', 'Fecha de entrada AAAA-MM-DD', 'string'), salida: $fromAI('salida', 'Fecha de salida AAAA-MM-DD', 'string'), personas: $fromAI('personas', 'Número de personas, contando niños', 'number'), nombre: $fromAI('nombre', 'Nombre y apellido de quien reserva', 'string'), mascota: $fromAI('mascota', 'true si viaja con mascota', 'boolean'), consentimiento: $fromAI('consentimiento', 'true solo si el cliente aceptó que guardemos sus datos para la reserva', 'boolean') }) }}",
        },
        schema: ENTRADAS_HERRAMIENTAS.map((id) => ({ id, displayName: id, type: 'string', required: false, display: true, canBeUsedToMatch: true })),
      },
    },
    [1660, -120],
  ),
  nodo(
    'pasar_a_persona',
    '@n8n/n8n-nodes-langchain.toolWorkflow',
    2.2,
    {
      description:
        'Pasa la conversación a una persona de recepción (el asistente deja de responder a este cliente). Úsala para cancelaciones, cambios, reembolsos, quejas, pagos, descuentos, grupos grandes, cuando el cliente lo pida o cuando no sepas responder.',
      workflowId: { __rl: true, value: '', mode: 'list', cachedResultName: 'WhatsApp · herramientas' },
      workflowInputs: {
        mappingMode: 'defineBelow',
        value: {
          accion: 'pasar',
          telefono: "={{ $('Decidir').item.json.telefono }}",
          hotel_id: "={{ $('Decidir').item.json.hotel_id }}",
          conversacion_wa: "={{ $('Decidir').item.json.zernio_conversacion || '' }}",
          motivo: "={{ $fromAI('motivo', 'En una frase, qué necesita el cliente', 'string') }}",
          args: '{}',
        },
        schema: ENTRADAS_HERRAMIENTAS.map((id) => ({ id, displayName: id, type: 'string', required: false, display: true, canBeUsedToMatch: true })),
      },
    },
    [1800, -120],
  ),
  code('Revisar respuesta', revisar, [1760, -360]),
  nodo(
    '¿Bloqueada?',
    'n8n-nodes-base.if',
    2.2,
    {
      conditions: {
        options: { caseSensitive: true, leftValue: '', typeValidation: 'strict', version: 2 },
        conditions: [{ leftValue: '={{ $json.ruta }}', rightValue: 'bloqueada', operator: { type: 'string', operation: 'equals' } }],
        combinator: 'and',
      },
      options: {},
    },
    [2020, -360],
  ),
  llamarRpc('Pasar (bloqueada)', 'pasar_a_persona', '={{ JSON.stringify({ p_hotel: $json.hotel_id, p_telefono: $json.telefono, p_motivo: $json.motivo }) }}', [2280, -460]),
  code(
    'Aviso de fallo',
    `return $input.all().map((it, i) => {
  const m = $('Revisar respuesta').itemMatching(i).json;
  return { json: { telefono: m.telefono, zernio_conversacion: m.zernio_conversacion, respuesta: g.RESPUESTA_FALLO } };
});`,
    [2540, -460],
  ),

  // Comprobante: foto o PDF → Storage → aprobación en el panel (y aviso por WhatsApp a dueña y recepción).
  // Meta: id de la foto → enlace temporal → bytes. Zernio: el enlace de sus servidores con su clave (la guardia ya
  // descartó cualquier otro host).
  siIgual('¿Foto por Zernio?', '={{ $json.proveedor }}', 'zernio', [1240, 0]),
  http(
    'Bajar foto · Zernio',
    { method: 'GET', url: '={{ $json.media_url }}', cred: CRED_ZERNIO, opciones: { response: { response: { responseFormat: 'file' } } } },
    [1660, 120],
  ),
  http('Datos de la foto', { method: 'GET', url: `=${GRAPH}/{{ $json.media_id }}`, cred: CRED_WA }, [1400, 0]),
  http('Bajar foto', { method: 'GET', url: '={{ $json.url }}', cred: CRED_WA, opciones: { response: { response: { responseFormat: 'file' } } } }, [1660, 0]),
  nodo(
    'Guardar foto',
    'n8n-nodes-base.httpRequest',
    4.2,
    {
      method: 'POST',
      url: `=${SUPA.slice(1)}/storage/v1/object/hotel/{{ $('Decidir').item.json.hotel_id }}/comprobantes/{{ $('Decidir').item.json.hoy }}-{{ $('Decidir').item.json.wa_id.replace(/[^A-Za-z0-9_-]/g, '').slice(-80) }}.{{ /pdf/.test($('Decidir').item.json.mime) ? 'pdf' : /png/.test($('Decidir').item.json.mime) ? 'png' : /webp/.test($('Decidir').item.json.mime) ? 'webp' : 'jpg' }}`,
      authentication: 'genericCredentialType',
      genericAuthType: 'httpHeaderAuth',
      sendHeaders: true,
      headerParameters: { parameters: [{ name: 'Content-Type', value: "={{ $('Decidir').item.json.mime }}" }, { name: 'x-upsert', value: 'true' }] },
      sendBody: true,
      contentType: 'binaryData',
      inputDataFieldName: 'data',
      options: { timeout: 30000 },
    },
    [1920, 0],
    { credentials: CRED_SUPA },
  ),
  llamarRpc(
    'Registrar comprobante',
    'recibir_comprobante',
    "={{ JSON.stringify({ p_hotel: $('Decidir').item.json.hotel_id, p_telefono: $('Decidir').item.json.telefono, p_foto_path: $json.Key.replace(/^hotel\\//, ''), p_wa_message_id: $('Decidir').item.json.wa_id }) }}",
    [2180, 0],
  ),
  code('Respuesta comprobante', respuestaComprobante, [2440, 0]),

  // Pasar a una persona (lo pidió o mensaje sospechoso)
  llamarRpc('Pasar a persona', 'pasar_a_persona', '={{ JSON.stringify({ p_hotel: $json.hotel_id, p_telefono: $json.telefono, p_motivo: $json.motivo }) }}', [1400, 220]),
  code(
    'Respuesta asesor',
    `return $input.all().map((it, i) => {
  const m = $('Decidir').itemMatching(i).json;
  return { json: { telefono: m.telefono, zernio_conversacion: m.zernio_conversacion, respuesta: g.RESPUESTA_ASESOR } };
});`,
    [1660, 220],
  ),
  code('Respuesta extranjero', `return $input.all().map((it) => ({ json: { telefono: it.json.telefono, zernio_conversacion: it.json.zernio_conversacion, respuesta: g.RESPUESTA_EXTRANJERO } }));`, [1400, 400]),
  code(
    'Respuesta otro',
    `return $input.all().map((it) => ({ json: { telefono: it.json.telefono, zernio_conversacion: it.json.zernio_conversacion, respuesta: 'Por ahora leo solo mensajes de texto y fotos de comprobantes. ¿Me lo escribes, por favor?' } }));`,
    [1400, 560],
  ),

  // Fotos de los cuartos (la línea [fotos: …] del asistente): primero las fotos, luego el texto.
  nodo(
    '¿Con fotos?',
    'n8n-nodes-base.if',
    2.2,
    {
      conditions: {
        options: { caseSensitive: true, leftValue: '', typeValidation: 'loose', version: 2 },
        conditions: [{ leftValue: '={{ ($json.fotos || []).length }}', rightValue: 0, operator: { type: 'number', operation: 'gt' } }],
        combinator: 'and',
      },
      options: {},
    },
    [2280, -260],
  ),
  nodo(
    'Web principal arriba',
    'n8n-nodes-base.httpRequest',
    4.2,
    { method: 'HEAD', url: "={{ ($env.WEB_URL || '').replace(/\\/+$/, '') + $json.foto_prueba }}", options: { timeout: 4000, response: { response: { fullResponse: true, neverError: true } } } },
    [2500, -160],
    { onError: 'continueRegularOutput', alwaysOutputData: true },
  ),
  code('Armar fotos', armarFotos, [2720, -160]),
  ...envioFoto.nodos,
  llamarRpc(
    'Guardar foto enviada',
    'registrar_mensaje_wa',
    `={{ JSON.stringify({ p_hotel: $env.HOTEL_ID, p_telefono: $('Armar fotos').item.json.telefono, p_direccion: 'saliente', p_texto: '[foto] ' + $('Armar fotos').item.json.caption, p_wa_message_id: ${ID_ENVIADO} }) }}`,
    [3160, -160],
  ),
  code('Volver al texto', `return $('¿Con fotos?').all().map((it) => ({ json: it.json }));`, [3380, -160]),
  nodo('Esperar 2 s', 'n8n-nodes-base.wait', 1.1, { amount: 2, unit: 'seconds' }, [3600, -160], { webhookId: 'hotel-andy-fotos-espera' }),

  // Salida única: todas las respuestas pasan por aquí
  nodo('Unir respuesta', 'n8n-nodes-base.noOp', 1, {}, [2800, 0]),
  ...envioTexto.nodos,
  llamarRpc(
    'Guardar enviado',
    'registrar_mensaje_wa',
    `={{ JSON.stringify({ p_hotel: $env.HOTEL_ID, p_telefono: $('Unir respuesta').item.json.telefono, p_direccion: 'saliente', p_texto: $('Unir respuesta').item.json.respuesta, p_wa_message_id: ${ID_ENVIADO} }) }}`,
    [3320, 0],
  ),
];

const flujoA = flujo(
  'WhatsApp · asistente',
  A,
  conectar([
    ['Meta verifica', 'Token correcto'],
    ['Token correcto', 'Responder a Meta'],
    ['WhatsApp entrante', 'Preparar'],
    ['Preparar', 'Registrar mensaje'],
    ['Registrar mensaje', 'Decidir'],
    ['Decidir', 'Según el caso'],
    ['Según el caso', 'Asistente', 0],
    ['Según el caso', '¿Foto por Zernio?', 1],
    ['¿Foto por Zernio?', 'Bajar foto · Zernio', 0],
    ['¿Foto por Zernio?', 'Datos de la foto', 1],
    ['Bajar foto · Zernio', 'Guardar foto'],
    ['Según el caso', 'Pasar a persona', 2],
    ['Según el caso', 'Respuesta extranjero', 3],
    ['Según el caso', 'Respuesta otro', 4],
    ['Claude Haiku', 'Asistente', 0, 'ai_languageModel'],
    ['Memoria por teléfono', 'Asistente', 0, 'ai_memory'],
    ['Consultas del hotel', 'Asistente', 0, 'ai_tool'],
    ['apartar_cuarto', 'Asistente', 0, 'ai_tool'],
    ['pasar_a_persona', 'Asistente', 0, 'ai_tool'],
    ['Asistente', 'Revisar respuesta'],
    ['Revisar respuesta', '¿Bloqueada?'],
    ['¿Bloqueada?', 'Pasar (bloqueada)', 0],
    ['¿Bloqueada?', '¿Con fotos?', 1],
    ['¿Con fotos?', 'Web principal arriba', 0],
    ['¿Con fotos?', 'Unir respuesta', 1],
    ['Web principal arriba', 'Armar fotos'],
    ['Armar fotos', envioFoto.entrada],
    ...envioFoto.conexiones,
    ...envioFoto.salidas.map((n) => [n, 'Guardar foto enviada']),
    ['Guardar foto enviada', 'Volver al texto'],
    ['Volver al texto', 'Esperar 2 s'],
    ['Esperar 2 s', 'Unir respuesta'],
    ['Pasar (bloqueada)', 'Aviso de fallo'],
    ['Aviso de fallo', 'Unir respuesta'],
    ['Datos de la foto', 'Bajar foto'],
    ['Bajar foto', 'Guardar foto'],
    ['Guardar foto', 'Registrar comprobante'],
    ['Registrar comprobante', 'Respuesta comprobante'],
    ['Respuesta comprobante', 'Unir respuesta'],
    ['Pasar a persona', 'Respuesta asesor'],
    ['Respuesta asesor', 'Unir respuesta'],
    ['Respuesta extranjero', 'Unir respuesta'],
    ['Respuesta otro', 'Unir respuesta'],
    ['Unir respuesta', envioTexto.entrada],
    ...envioTexto.conexiones,
    ...envioTexto.salidas.map((n) => [n, 'Guardar enviado']),
  ]),
);

// ═══════════════ Flujo B · Herramientas del asistente (sub-flujo) ═══════════════════════════════
const prepararHerramienta = `
const e = $input.first().json;
let args = {};
try { args = typeof e.args === 'string' ? JSON.parse(e.args || '{}') : (e.args || {}); } catch (err) { args = {}; }
const telefono = g.normalizarTelefono(e.telefono);
const zernio_conversacion = e.conversacion_wa || null;
if (e.accion === 'pasar') {
  const motivo = g.limpiarEntrada(e.motivo).slice(0, 200) || 'El asistente pasó la conversación.';
  return [{ json: { ruta: 'pasar', hotel_id: e.hotel_id, telefono, motivo } }];
}
if (e.accion === 'apartar') {
  const r = g.prepararPrereserva(args, telefono, ${HOY});
  return [{ json: r.ok ? { ruta: 'apartar', hotel_id: e.hotel_id, telefono, zernio_conversacion, params: r.params } : { ruta: 'error', error: r.error } }];
}
return [{ json: { ruta: 'error', error: 'Acción desconocida' } }];`;

const datosPago = `
// La cuenta del hotel nunca pasa por el modelo: este nodo arma el mensaje y lo envía directo al cliente.
const pre = $('Apartar').first().json;
const fila = $input.first().json;
const c = (Array.isArray(fila) ? fila[0] : fila) || {};
const cuenta = c.cuenta_transferencia || {};
const dolares = (n) => '$' + (Number(n || 0) / 100).toFixed(2).replace(/\\.00$/, '');
const vence = new Date(pre.vence_en).toLocaleTimeString('es-EC', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: 'America/Guayaquil' });
const anticipo = Math.ceil(Number(pre.total_centavos || 0) / 2);
const lineas = [
  'Tu cuarto quedó apartado hasta las ' + vence + '. Código: *' + pre.codigo + '*.',
  'Para confirmarlo, transfiere el anticipo de *' + dolares(anticipo) + '* (50 % de ' + dolares(pre.total_centavos) + '):',
];
if (cuenta.banco) lineas.push('Banco: ' + cuenta.banco);
if (cuenta.numero) lineas.push((cuenta.tipo ? 'Cuenta de ' + cuenta.tipo : 'Cuenta') + ': ' + cuenta.numero);
if (cuenta.titular) lineas.push('A nombre de: ' + cuenta.titular);
if (cuenta.documento) lineas.push('Cédula o RUC: ' + cuenta.documento);
if (!cuenta.numero) lineas.push('Una persona de recepción te envía los datos de la cuenta por aquí.');
lineas.push('Luego envía la foto del comprobante por este chat.');
const h = $('Preparar herramienta').first().json;
return [{ json: { telefono: h.telefono, zernio_conversacion: h.zernio_conversacion, respuesta: lineas.join('\\n'), sin_cuenta: !cuenta.numero } }];`;

const envioPago = envioWa(
  'Enviar datos de pago',
  { armar: "g.armarEnvio($env, j, { tipo: 'texto', texto: j.respuesta })", neverError: false, extra: { retryOnFail: true, maxTries: 3, waitBetweenTries: 2000 } },
  [1820, -260],
);

x = 0;
const B = [
  nodo(
    'Lo llama el asistente',
    'n8n-nodes-base.executeWorkflowTrigger',
    1.1,
    { workflowInputs: { values: ENTRADAS_HERRAMIENTAS.map((name) => ({ name })) } },
    [0, 0],
  ),
  code('Preparar herramienta', prepararHerramienta, [260, 0]),
  switchPorRuta('Qué hacer', ['apartar', 'pasar', 'error'], [520, 0]),
  llamarRpc('Apartar', 'crear_prereserva', '={{ JSON.stringify($json.params) }}', [780, -160]),
  nodo(
    '¿Se apartó?',
    'n8n-nodes-base.if',
    2.2,
    {
      conditions: {
        options: { caseSensitive: true, leftValue: '', typeValidation: 'loose', version: 2 },
        conditions: [{ leftValue: '={{ $json.codigo }}', rightValue: '', operator: { type: 'string', operation: 'notEmpty', singleValue: true } }],
        combinator: 'and',
      },
      options: {},
    },
    [1040, -160],
  ),
  http(
    'Cuenta del hotel',
    { method: 'GET', url: "={{ $env.SUPABASE_URL }}/rest/v1/config?select=cuenta_transferencia&hotel_id=eq.{{ $('Preparar herramienta').first().json.hotel_id }}" },
    [1300, -260],
  ),
  code('Mensaje de pago', datosPago, [1560, -260]),
  ...envioPago.nodos,
  code(
    'Para el asistente (apartado)',
    `const p = $('Apartar').first().json;
return [{ json: { ok: true, codigo: p.codigo, vence_en: p.vence_en, total_centavos: p.total_centavos, noches: p.noches, datos_de_pago: 'ya enviados al cliente por este chat' } }];`,
    [2080, -260],
  ),
  code(
    'Para el asistente (no se pudo)',
    `const r = $input.first().json || {};
// Mensaje de negocio de la base (P0001): se puede repetir al cliente. Lo demás, genérico.
const msg = r.code === 'P0001' && r.message ? r.message : 'No se pudo apartar ahora. Ofrece pasar la conversación a una persona.';
return [{ json: { ok: false, error: msg } }];`,
    [1300, -60],
  ),
  llamarRpc('Pasar', 'pasar_a_persona', '={{ JSON.stringify({ p_hotel: $json.hotel_id, p_telefono: $json.telefono, p_motivo: $json.motivo }) }}', [780, 40]),
  code('Para el asistente (pasado)', `return [{ json: { ok: true, mensaje: 'Listo: una persona de recepción le escribe al cliente por este chat.' } }];`, [1040, 40]),
  code('Para el asistente (error)', `return [{ json: { ok: false, error: $input.first().json.error } }];`, [780, 200]),
];

const flujoB = flujo(
  'WhatsApp · herramientas',
  B,
  conectar([
    ['Lo llama el asistente', 'Preparar herramienta'],
    ['Preparar herramienta', 'Qué hacer'],
    ['Qué hacer', 'Apartar', 0],
    ['Qué hacer', 'Pasar', 1],
    ['Qué hacer', 'Para el asistente (error)', 2],
    ['Apartar', '¿Se apartó?'],
    ['¿Se apartó?', 'Cuenta del hotel', 0],
    ['¿Se apartó?', 'Para el asistente (no se pudo)', 1],
    ['Cuenta del hotel', 'Mensaje de pago'],
    ['Mensaje de pago', envioPago.entrada],
    ...envioPago.conexiones,
    ...envioPago.salidas.map((n) => [n, 'Para el asistente (apartado)']),
    ['Pasar', 'Para el asistente (pasado)'],
  ]),
);

// ═══════════════ Flujo C · Avisos al equipo por plantilla ═══════════════════════════════════════
const armarAvisos = `
// Un mensaje por destinatario. Las alertas sin nadie con WhatsApp se quedan en el panel (y se reintentan 24 h).
const salida = [];
for (const it of $input.all()) {
  const a = it.json;
  if (!a || !a.alerta_id || !a.plantilla) continue;
  for (const destino of a.destinos || []) {
    const to = String(destino).replace(/\\D/g, '');
    if (!to) continue;
    salida.push({ json: { alerta_id: a.alerta_id, plantilla: a.plantilla, envio: g.armarEnvio($env, { telefono: to }, { tipo: 'plantilla', nombre: a.plantilla, variables: a.variables }) } });
  }
}
return salida;`;

const enviadas = `
// Se marca la alerta cuando al menos un destinatario la recibió; si todos fallaron, se reintenta en el próximo minuto.
const ok = new Set();
$input.all().forEach((it, i) => {
  const r = it.json || {};
  if (g.idEnviado(it.json)) ok.add($('Armar mensajes').itemMatching(i).json.alerta_id);
});
return [...ok].map((alerta_id) => ({ json: { alerta_id } }));`;

const envioPlantilla = envioWa('Enviar plantilla', {}, [780, 0]);

x = 0;
const C = [
  nodo('Cada minuto', 'n8n-nodes-base.scheduleTrigger', 1.2, { rule: { interval: [{ field: 'minutes', minutesInterval: 1 }] } }, [0, 0]),
  llamarRpc('Avisos pendientes', 'avisos_pendientes', '={{ JSON.stringify({ p_hotel: $env.HOTEL_ID, p_limite: 20 }) }}', [260, 0]),
  code('Armar mensajes', armarAvisos, [520, 0]),
  ...envioPlantilla.nodos,
  code('Las que salieron', enviadas, [1240, 0]),
  llamarRpc('Marcar enviada', 'marcar_alerta_notificada', '={{ JSON.stringify({ p_alerta: $json.alerta_id }) }}', [1500, 0]),
];
const flujoC = flujo(
  'WhatsApp · avisos al equipo',
  C,
  conectar([
    ['Cada minuto', 'Avisos pendientes'],
    ['Avisos pendientes', 'Armar mensajes'],
    ['Armar mensajes', envioPlantilla.entrada],
    ...envioPlantilla.conexiones,
    ...envioPlantilla.salidas.map((n) => [n, 'Las que salieron']),
    ['Las que salieron', 'Marcar enviada'],
  ]),
);

// ═══════════════ Flujo D · Calendarios de Booking y Airbnb (RF-50) ══════════════════════════════
const leerCalendario = `${lectorIcal}
// ───────────── Lo propio de este nodo ─────────────
// Lee la respuesta de cada calendario: si se entiende, va a ical_sincronizar; si no, a ical_error.
return $input.all().map((it, i) => {
  const cal = $('Calendarios con enlace').itemMatching(i).json;
  const r = it.json || {};
  const estado = Number(r.statusCode || 0);
  if (estado < 200 || estado >= 300) return { json: { ruta: 'error', calendario_id: cal.calendario_id, error: estado ? 'El canal respondió HTTP ' + estado : 'No se pudo conectar con el canal' } };
  try {
    return { json: { ruta: 'ok', calendario_id: cal.calendario_id, eventos: ical.leerIcal(r.body) } };
  } catch (e) {
    return { json: { ruta: 'error', calendario_id: cal.calendario_id, error: String(e.message || e).slice(0, 200) } };
  }
});
`;

x = 0;
const D = [
  nodo('Cada 15 minutos', 'n8n-nodes-base.scheduleTrigger', 1.2, { rule: { interval: [{ field: 'minutes', minutesInterval: 15 }] } }, [0, 0]),
  llamarRpc('Calendarios con enlace', 'ical_pendientes', '={{ JSON.stringify({ p_hotel: $env.HOTEL_ID }) }}', [260, 0]),
  nodo(
    'Leer calendario del canal',
    'n8n-nodes-base.httpRequest',
    4.2,
    {
      method: 'GET',
      url: '={{ $json.url }}',
      options: {
        timeout: 20000,
        redirect: { redirect: { maxRedirects: 3 } },
        response: { response: { fullResponse: true, neverError: true, responseFormat: 'text' } },
      },
    },
    [520, 0],
    { onError: 'continueRegularOutput', retryOnFail: true, maxTries: 2, waitBetweenTries: 5000 },
  ),
  nodo('Entender calendario', 'n8n-nodes-base.code', 2, { mode: 'runOnceForAllItems', jsCode: leerCalendario }, [780, 0]),
  nodo(
    '¿Se pudo leer?',
    'n8n-nodes-base.if',
    2.2,
    {
      conditions: {
        options: { caseSensitive: true, leftValue: '', typeValidation: 'strict', version: 2 },
        conditions: [{ leftValue: '={{ $json.ruta }}', rightValue: 'ok', operator: { type: 'string', operation: 'equals' } }],
        combinator: 'and',
      },
      options: {},
    },
    [1040, 0],
  ),
  llamarRpc('Aplicar al cuarto', 'ical_sincronizar', '={{ JSON.stringify({ p_calendario: $json.calendario_id, p_eventos: $json.eventos }) }}', [1300, -100]),
  llamarRpc('Guardar error', 'ical_error', '={{ JSON.stringify({ p_calendario: $json.calendario_id, p_error: $json.error }) }}', [1300, 100]),
];
const flujoD = flujo(
  'Calendarios · Booking y Airbnb',
  D,
  conectar([
    ['Cada 15 minutos', 'Calendarios con enlace'],
    ['Calendarios con enlace', 'Leer calendario del canal'],
    ['Leer calendario del canal', 'Entender calendario'],
    ['Entender calendario', '¿Se pudo leer?'],
    ['¿Se pudo leer?', 'Aplicar al cuarto', 0],
    ['¿Se pudo leer?', 'Guardar error', 1],
  ]),
);

for (const [archivo, f] of [
  ['whatsapp-asistente.json', flujoA],
  ['whatsapp-herramientas.json', flujoB],
  ['whatsapp-avisos.json', flujoC],
  ['calendarios.json', flujoD],
]) {
  writeFileSync(join(raiz, 'n8n/flujos', archivo), JSON.stringify(f, null, 2) + '\n');
  console.info(`n8n/flujos/${archivo}: ${f.nodes.length} nodos`);
}
