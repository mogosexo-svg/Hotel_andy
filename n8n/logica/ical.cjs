/*
 * Lector de calendarios iCal de Booking y Airbnb · Hotel Andy (RF-50)
 *
 * Lógica pura que corre dentro del flujo "Calendarios" de n8n (scripts/armar-flujos-n8n.mjs la copia adentro).
 * Devuelve [{ uid, inicio, fin, resumen }] con fechas AAAA-MM-DD, lo que espera la RPC ical_sincronizar.
 * Tests: src/lib/whatsapp/ical.test.ts.
 */

const MAX_TAMANO = 2 * 1024 * 1024;
const MAX_EVENTOS = 2000;

/** Ecuador continental: UTC-5 todo el año (sin horario de verano). */
const OFFSET_EC_MS = -5 * 3600 * 1000;

const sumarDias = (f, n) => {
  const d = new Date(Date.UTC(+f.slice(0, 4), +f.slice(5, 7) - 1, +f.slice(8, 10)) + n * 86400000);
  return d.toISOString().slice(0, 10);
};

/** Valor de DTSTART/DTEND → AAAA-MM-DD (fecha en Ecuador). null si no se entiende. */
function fechaDe(valor) {
  const m = /^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})?(Z)?)?$/.exec(String(valor || '').trim());
  if (!m) return null;
  const [, a, mes, d, h, mi, s, z] = m;
  if (h && z) {
    const t = Date.UTC(+a, +mes - 1, +d, +h, +mi, +(s || 0)) + OFFSET_EC_MS;
    return new Date(t).toISOString().slice(0, 10);
  }
  const f = `${a}-${mes}-${d}`;
  const comprobar = new Date(Date.UTC(+a, +mes - 1, +d)).toISOString().slice(0, 10);
  return comprobar === f ? f : null;
}

/** Texto iCal → eventos. Lanza Error con un mensaje corto si no es un calendario. */
function leerIcal(texto) {
  const t = String(texto == null ? '' : texto);
  if (t.length > MAX_TAMANO) throw new Error('El calendario es demasiado grande');
  if (!/BEGIN:VCALENDAR/i.test(t)) throw new Error('La respuesta no es un calendario iCal');
  // Desplegar líneas (RFC 5545 § 3.1): un salto seguido de espacio o tabulador continúa la línea anterior.
  const lineas = t.replace(/\r\n/g, '\n').replace(/\n[ \t]/g, '').split('\n');
  const eventos = [];
  let ev = null;
  for (const linea of lineas) {
    const l = linea.trim();
    if (/^BEGIN:VEVENT$/i.test(l)) {
      ev = {};
      continue;
    }
    if (/^END:VEVENT$/i.test(l)) {
      if (ev && ev.uid && ev.inicio && (ev.estado || '').toUpperCase() !== 'CANCELLED') {
        const fin = ev.fin && ev.fin > ev.inicio ? ev.fin : sumarDias(ev.inicio, 1);
        eventos.push({ uid: ev.uid, inicio: ev.inicio, fin, resumen: ev.resumen || '' });
        if (eventos.length > MAX_EVENTOS) throw new Error('El calendario trae demasiados eventos');
      }
      ev = null;
      continue;
    }
    if (!ev) continue;
    const i = l.indexOf(':');
    if (i < 1) continue;
    const nombre = l.slice(0, i).split(';')[0].toUpperCase();
    const valor = l.slice(i + 1);
    if (nombre === 'UID') ev.uid = valor.trim().slice(0, 200);
    else if (nombre === 'DTSTART') ev.inicio = fechaDe(valor);
    else if (nombre === 'DTEND') ev.fin = fechaDe(valor);
    else if (nombre === 'STATUS') ev.estado = valor.trim();
    else if (nombre === 'SUMMARY')
      ev.resumen = valor
        .replace(/\\n/gi, ' ')
        .replace(/\\([,;\\])/g, '$1')
        .trim()
        .slice(0, 100);
  }
  return eventos;
}

const ical = { leerIcal, fechaDe };

if (typeof module !== 'undefined' && module.exports) module.exports = ical;
