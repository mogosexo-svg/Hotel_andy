import { useEffect, useRef, useState } from 'react';
import { dinero, fechaCorta } from '../../lib/format';
import type { ResumenAdmin } from '../../data/admin';

const H = 200;
const M = { t: 12, r: 8, b: 28, l: 46 };
const MEDIOS = [
  { id: 'efectivo', palabra: 'Efectivo', c: 'var(--serie-1)' },
  { id: 'transferencia', palabra: 'Transferencia', c: 'var(--serie-2)' },
  { id: 'tarjeta', palabra: 'Tarjeta', c: 'var(--serie-3)' },
] as const;

/** Lo que entró cada día, en barras apiladas por forma de pago. Toca un día para ver sus cifras. */
export function GraficoDinero({ dias }: { dias: ResumenAdmin['por_dia'] }) {
  const [sel, setSel] = useState<number | null>(null);
  const caja = useRef<HTMLElement>(null);
  const [W, setW] = useState(600);
  useEffect(() => {
    const el = caja.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setW(Math.max(280, Math.round(e.contentRect.width))));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const max = Math.max(100, ...dias.map((d) => d.total));
  const iw = W - M.l - M.r;
  const ih = H - M.t - M.b;
  const slot = iw / Math.max(1, dias.length);
  const ancho = Math.max(2, Math.min(slot * 0.7, 40));
  const y = (v: number) => M.t + ih - (v / max) * ih;
  const ticks = [0, Math.round(max / 2), max];
  const s = sel != null ? dias[sel] : null;

  return (
    <figure className="grafico" ref={caja}>
      <ul className="adm-leyenda">
        {MEDIOS.map((m) => (
          <li key={m.id}>
            <i style={{ background: m.c }} aria-hidden="true" />
            {m.palabra}
          </li>
        ))}
      </ul>
      <div className="grafico__tip" aria-live="polite">
        {s ? (
          <>
            <b>{fechaCorta(s.dia)}</b> · {dinero(s.total, true)}
            {s.total > 0 && ` (efectivo ${dinero(s.efectivo, true)}, transferencia ${dinero(s.transferencia, true)}, tarjeta ${dinero(s.tarjeta, true)})`}
          </>
        ) : (
          <span>Toca un día para ver cuánto entró</span>
        )}
      </div>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Dinero que entró por día, por forma de pago" onPointerLeave={() => setSel(null)}>
        {ticks.map((t) => (
          <g key={t}>
            <line x1={M.l} x2={W - M.r} y1={y(t)} y2={y(t)} className={t === 0 ? 'g-eje' : 'g-grid'} />
            <text x={M.l - 8} y={y(t) + 5} textAnchor="end" className="g-txt">
              {dinero(t)}
            </text>
          </g>
        ))}
        {dias.map((d, i) => {
          let base = 0;
          const x = M.l + i * slot + (slot - ancho) / 2;
          return (
            // Cada día crece desde la base, en cascada corta de izquierda a derecha (solo al entrar).
            <g key={d.dia} className="adm-dia" style={{ ['--i' as string]: i }} opacity={sel == null || sel === i ? 1 : 0.45}>
              {MEDIOS.map((m) => {
                const v = d[m.id];
                const y0 = y(base);
                base += v;
                return v > 0 ? <rect key={m.id} x={x} y={y(base)} width={ancho} height={Math.max(1, y0 - y(base))} fill={m.c} /> : null;
              })}
            </g>
          );
        })}
        {dias.map((d, i) => (
          <rect key={d.dia} x={M.l + i * slot} y={M.t} width={slot} height={ih} fill="transparent" onPointerEnter={() => setSel(i)} onPointerDown={() => setSel(i)} />
        ))}
        {[0, Math.floor((dias.length - 1) / 2), dias.length - 1].map((i, k) =>
          dias[i] ? (
            <text key={k} x={M.l + i * slot + slot / 2} y={H - 6} textAnchor={k === 0 ? 'start' : k === 2 ? 'end' : 'middle'} className="g-txt">
              {fechaCorta(dias[i].dia)}
            </text>
          ) : null,
        )}
      </svg>
      {/* La tabla va dentro de un div: una tabla no se encoge a 1 px y estiraba la página con un scroll vacío. */}
      <div className="sr-only">
        <table>
          <caption>Dinero que entró por día</caption>
          <thead>
            <tr>
              <th>Día</th>
              <th>Efectivo</th>
              <th>Transferencia</th>
              <th>Tarjeta</th>
              <th>Total</th>
            </tr>
          </thead>
          <tbody>
            {dias.map((d) => (
              <tr key={d.dia}>
                <td>{fechaCorta(d.dia)}</td>
                <td>{dinero(d.efectivo, true)}</td>
                <td>{dinero(d.transferencia, true)}</td>
                <td>{dinero(d.tarjeta, true)}</td>
                <td>{dinero(d.total, true)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </figure>
  );
}
