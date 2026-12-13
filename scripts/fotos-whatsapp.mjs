#!/usr/bin/env node
// Fotos que manda el asistente de WhatsApp: las 2 primeras de cada tipo de cuarto en fotos/fotos.json
// (por `tipo_sugerido`), más la piscina y la terraza. Corre antes de `astro build` y las copia a
// public/wa/<clave>-<n>.jpg: nombres fijos, así el enlace no cambia entre deploys.
// armar-flujos-n8n.mjs usa `catalogoFotos()` para meter la misma lista en el flujo.
import { copyFileSync, existsSync, mkdirSync, readFileSync, rmSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const raiz = join(dirname(fileURLToPath(import.meta.url)), '..');
const POR_TIPO = 2;
// Áreas comunes que el bot puede mostrar si las piden. piscina-noche-2 no: sale una persona nadando.
const AREAS = { piscina: { nombre: 'Piscina', fotos: ['piscina-noche-1'] }, terraza: { nombre: 'Terraza', fotos: ['terraza-1'] } };

/** { clave: { nombre, fotos: ['<clave>-1.jpg', …], origen: ['hab-…', …] } } */
export function catalogoFotos() {
  const meta = JSON.parse(readFileSync(join(raiz, 'fotos/fotos.json'), 'utf8'));
  const hotel = JSON.parse(readFileSync(join(raiz, 'data/hotel.json'), 'utf8'));
  const cat = {};
  for (const [clave, tipo] of Object.entries(hotel.tipos_habitacion)) {
    const origen = meta.fotos.filter((f) => f.tipo_sugerido === clave).slice(0, POR_TIPO).map((f) => f.archivo);
    if (origen.length) cat[clave] = { nombre: tipo.nombre, origen };
  }
  for (const [clave, a] of Object.entries(AREAS)) cat[clave] = { nombre: a.nombre, origen: a.fotos };
  for (const [clave, t] of Object.entries(cat)) {
    for (const o of t.origen) if (!existsSync(join(raiz, 'fotos', `${o}.jpg`))) throw new Error(`fotos-whatsapp: falta fotos/${o}.jpg (${clave})`);
    t.fotos = t.origen.map((_, i) => `${clave}-${i + 1}.jpg`);
  }
  return cat;
}

/** Catálogo sin el origen: lo que va dentro del flujo de n8n. */
export const catalogoParaFlujo = () =>
  Object.fromEntries(Object.entries(catalogoFotos()).map(([c, t]) => [c, { nombre: t.nombre, fotos: t.fotos }]));

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const destino = join(raiz, 'public/wa');
  rmSync(destino, { recursive: true, force: true });
  mkdirSync(destino, { recursive: true });
  let n = 0;
  for (const t of Object.values(catalogoFotos()))
    t.origen.forEach((o, i) => {
      copyFileSync(join(raiz, 'fotos', `${o}.jpg`), join(destino, t.fotos[i]));
      n++;
    });
  console.log(`fotos-whatsapp: ${n} fotos en public/wa/`);
}
