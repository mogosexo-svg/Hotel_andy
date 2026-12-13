#!/usr/bin/env node
// Vigila la web principal (Vercel) y la de respaldo (Cloudflare Pages). Corre cada 5 minutos en
// .github/workflows/vigilancia.yml. Si la principal se cae:
//   1. abre un issue "La web principal está caída" (GitHub le manda un correo al dueño del repo);
//   2. si el dominio del hotel está en Cloudflare (secretos DNS_*), apunta el dominio a la de respaldo.
// Cuando la principal vuelve, deshace las dos cosas. Sin secretos de DNS solo avisa.
import { setTimeout as esperar } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';

const ETIQUETA = 'web-caida';

/** Qué hacer con el estado de las dos webs y hacia dónde apunta hoy el dominio ('principal' | 'respaldo' | null). */
export function decidir({ principal, respaldo, dns }) {
  if (principal) return { aviso: 'cerrar', dns: dns === 'respaldo' ? 'principal' : null };
  if (respaldo) return { aviso: 'caida', dns: dns === 'principal' ? 'respaldo' : null };
  return { aviso: 'ambas', dns: null }; // las dos caídas: no se toca el DNS
}

async function responde(url, intentos = 2) {
  for (let i = 0; i < intentos; i++) {
    try {
      const r = await fetch(url, { redirect: 'follow', signal: AbortSignal.timeout(10_000), headers: { 'user-agent': 'vigilancia-hotel-andy' } });
      if (r.ok) return true;
    } catch {
      /* se reintenta */
    }
    if (i < intentos - 1) await esperar(30_000);
  }
  return false;
}

async function api(url, { token, method = 'GET', body } = {}) {
  const r = await fetch(url, {
    method,
    headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json', accept: 'application/json', 'user-agent': 'vigilancia-hotel-andy' },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!r.ok) throw new Error(`${method} ${url.split('?')[0]} → ${r.status} ${(await r.text()).slice(0, 200)}`);
  return r.status === 204 ? null : r.json();
}

/** Registro DNS del dominio en Cloudflare, o null si no está configurado. */
async function registroDns(e) {
  if (!e.CLOUDFLARE_API_TOKEN || !e.CLOUDFLARE_ZONE_ID || !e.DNS_NOMBRE || !e.DNS_PRINCIPAL || !e.DNS_RESPALDO) return null;
  const base = `https://api.cloudflare.com/client/v4/zones/${e.CLOUDFLARE_ZONE_ID}/dns_records`;
  const r = await api(`${base}?type=CNAME&name=${encodeURIComponent(e.DNS_NOMBRE)}`, { token: e.CLOUDFLARE_API_TOKEN });
  const reg = r.result && r.result[0];
  if (!reg) return null;
  const apunta = reg.content === e.DNS_RESPALDO ? 'respaldo' : reg.content === e.DNS_PRINCIPAL ? 'principal' : null;
  return {
    apunta,
    cambiar: (a) => api(`${base}/${reg.id}`, { token: e.CLOUDFLARE_API_TOKEN, method: 'PATCH', body: { content: a === 'respaldo' ? e.DNS_RESPALDO : e.DNS_PRINCIPAL } }),
  };
}

async function main(e = process.env) {
  const principal = (e.WEB_PRINCIPAL || 'https://hotelandy.vercel.app').replace(/\/+$/, '');
  const respaldo = (e.WEB_RESPALDO || 'https://hotel-andy-atacames.pages.dev').replace(/\/+$/, '');
  const [p, r] = await Promise.all([responde(principal + '/'), responde(respaldo + '/')]);
  const dns = await registroDns(e).catch((err) => (console.error('DNS:', err.message), null));
  const d = decidir({ principal: p, respaldo: r, dns: dns ? dns.apunta : null });
  console.log(`principal ${p ? 'arriba' : 'CAÍDA'} · respaldo ${r ? 'arriba' : 'CAÍDA'} · dominio → ${dns ? dns.apunta ?? 'otro' : 'sin configurar'}`);

  if (d.dns && dns) {
    await dns.cambiar(d.dns);
    console.log(`Dominio apuntado a la web ${d.dns}.`);
  }

  if (!e.GITHUB_TOKEN || !e.GITHUB_REPOSITORY) return d;
  const gh = `https://api.github.com/repos/${e.GITHUB_REPOSITORY}/issues`;
  const abiertos = await api(`${gh}?state=open&labels=${ETIQUETA}&per_page=5`, { token: e.GITHUB_TOKEN });
  const abierto = abiertos[0];
  const hora = new Date().toLocaleString('es-EC', { timeZone: 'America/Guayaquil' });
  if (d.aviso === 'cerrar') {
    if (abierto) {
      await api(`${gh}/${abierto.number}/comments`, { token: e.GITHUB_TOKEN, method: 'POST', body: { body: `La web principal volvió (${hora}).${d.dns ? ' El dominio vuelve a apuntar a la principal.' : ''}` } });
      await api(`${gh}/${abierto.number}`, { token: e.GITHUB_TOKEN, method: 'PATCH', body: { state: 'closed' } });
    }
    return d;
  }
  if (abierto) return d; // ya se avisó
  const ambas = d.aviso === 'ambas';
  const cuerpo = ambas
    ? `Ni la web principal (${principal}) ni la de respaldo (${respaldo}) responden desde ${hora}. Si las dos fallan a la vez, lo más probable es la conexión de Supabase o de la red: revisa https://status.supabase.com y https://www.vercel-status.com.`
    : [
        `La web principal (${principal}) no responde desde ${hora}.`,
        '',
        `**Usa la de respaldo mientras tanto: ${respaldo}** (el panel está en ${respaldo}/panel/).`,
        dns ? 'El dominio del hotel ya apunta a la de respaldo; vuelve solo cuando la principal se recupere.' : 'El bot de WhatsApp ya manda las fotos desde la de respaldo.',
        '',
        'Este aviso se cierra solo cuando la principal vuelve.',
      ].join('\n');
  await api(gh, {
    token: e.GITHUB_TOKEN,
    method: 'POST',
    body: { title: ambas ? 'Las dos webs están caídas' : 'La web principal está caída: usa la de respaldo', body: cuerpo, labels: [ETIQUETA] },
  });
  return d;
}

if (process.argv[1] === fileURLToPath(import.meta.url))
  main().catch((err) => {
    console.error(err.message);
    process.exit(1);
  });
