import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import '../../styles/reporte.css';
import { usePerfil } from '../../data/sesion';
import { pedirPestanaReservas } from '../../data/reservas';
import type { ReporteVista } from '../../data/caja';
import { mensajeError } from '../../lib/errores';
import { dinero as dineroCorto } from '../../lib/format';
import { Aviso, Boton, Hoja, Skeleton } from '../../ui/kit';

// En el reporte todo lleva centavos, como en el papel ($2,00, no $2).
const dinero = (c: number | null | undefined) => dineroCorto(c, true);
import { Icon } from '../../ui/Icon';
import { agruparPorMedio, comparar, nombreTurno, type FilaReporte, type Comparacion } from './logica';

const fechaHora = (iso: string) =>
  new Intl.DateTimeFormat('es-EC', { timeZone: 'America/Guayaquil', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date(iso)).replace(/\./g, '');
const fechaTurno = (fecha: string) => new Intl.DateTimeFormat('es-EC', { timeZone: 'UTC', weekday: 'long', day: 'numeric', month: 'long' }).format(new Date(fecha + 'T12:00:00Z'));

const SENTIDO: Record<Comparacion['sentido'], { clase: string; icono: 'sale' | 'llega' | 'check' }> = {
  sube: { clase: 'e-libre', icono: 'sale' },
  baja: { clase: 'e-ocupado', icono: 'llega' },
  igual: { clase: 'e-mantenimiento', icono: 'check' },
};

const NOMBRE_MEDIO = { efectivo: 'Efectivo', transferencia: 'Transferencia', tarjeta: 'Tarjeta' } as const;

function Concepto({ f }: { f: FilaReporte }) {
  if (!f.concepto) return null;
  return <small>{f.cantidad && f.cantidad > 1 ? `${f.cantidad} × ${f.concepto}` : f.concepto}</small>;
}

function Tabla({ filas }: { filas: FilaReporte[] }) {
  const grupos = agruparPorMedio(filas);
  const total = {
    valor: filas.reduce((s, f) => s + f.valor, 0),
    iva: filas.reduce((s, f) => s + f.iva, 0),
    total: filas.reduce((s, f) => s + f.total, 0),
  };
  return (
    <div className="rep-caja">
      <table className="rep-tabla">
        <thead>
          <tr>
            <th scope="col">Habitación</th>
            <th scope="col" className="rep-num">
              No. personas
            </th>
            <th scope="col">Cliente</th>
            <th scope="col" className="rep-num">
              Valor
            </th>
            <th scope="col" className="rep-num">
              IVA
            </th>
            <th scope="col" className="rep-num">
              Total
            </th>
            <th scope="col" className="rep-num">
              Saldo
            </th>
            <th scope="col">Forma de pago</th>
          </tr>
        </thead>
        {grupos.map((g) => (
          <tbody key={g.medio}>
            <tr className="rep-grupo">
              <th colSpan={8} scope="colgroup">
                {NOMBRE_MEDIO[g.medio]}
              </th>
            </tr>
            {g.filas.length === 0 && (
              <tr className="rep-vacia">
                <td colSpan={8}>Sin ventas</td>
              </tr>
            )}
            {g.filas.map((f, i) => (
              <tr key={i} className="rep-fila">
                <td data-l="Habitación">{f.habitacion ?? '—'}</td>
                <td data-l="Personas" className="rep-num">
                  {f.personas ?? '—'}
                </td>
                <th scope="row" className="rep-cliente">
                  {f.cliente}
                  <Concepto f={f} />
                </th>
                <td data-l="Valor" className="rep-num">
                  {dinero(f.valor)}
                </td>
                <td data-l="IVA" className="rep-num">
                  {dinero(f.iva)}
                </td>
                <td data-l="Total" className="rep-num rep-fuerte">
                  {dinero(f.total)}
                </td>
                <td data-l="Saldo" className={`rep-num ${f.saldo && f.saldo > 0 ? 'rep-debe' : ''}`}>
                  {f.saldo == null ? '—' : dinero(f.saldo)}
                </td>
                <td data-l="Pago" className="rep-medio">
                  {NOMBRE_MEDIO[f.medio]}
                </td>
              </tr>
            ))}
            <tr className="rep-sub">
              <th colSpan={3} scope="row">
                Subtotal
              </th>
              <td data-l="Valor" className="rep-num">
                {dinero(g.valor)}
              </td>
              <td data-l="IVA" className="rep-num">
                {dinero(g.iva)}
              </td>
              <td data-l="Total" className="rep-num">
                {dinero(g.total)}
              </td>
              <td colSpan={2} className="rep-relleno" />
            </tr>
          </tbody>
        ))}
        <tfoot>
          <tr className="rep-total">
            <th colSpan={3} scope="row">
              {filas.length} {filas.length === 1 ? 'venta' : 'ventas'} · Total
            </th>
            <td data-l="Valor" className="rep-num">
              {dinero(total.valor)}
            </td>
            <td data-l="IVA" className="rep-num">
              {dinero(total.iva)}
            </td>
            <td data-l="Total" className="rep-num">
              {dinero(total.total)}
            </td>
            <td colSpan={2} className="rep-relleno" />
          </tr>
        </tfoot>
      </table>
    </div>
  );
}

function BarraMedios({ ef, tr, ta }: { ef: number; tr: number; ta: number }) {
  const suma = ef + tr + ta;
  if (suma <= 0) return null;
  const pe = Math.round((ef / suma) * 100);
  const pt = Math.round((tr / suma) * 100);
  const pc = Math.max(0, 100 - pe - pt);
  const partes = [
    { k: 'ef', t: 'Efectivo', v: ef, p: pe },
    { k: 'tr', t: 'Transferencia', v: tr, p: pt },
    { k: 'ta', t: 'Tarjeta', v: ta, p: pc },
  ];
  return (
    <div className="rep-medios">
      <div className="rep-barra" role="img" aria-label={partes.map((x) => `${x.t} ${x.p} %`).join(', ')}>
        {partes.filter((x) => x.v > 0).map((x) => (
          <span key={x.k} style={{ flexGrow: x.v }} className={`rep-barra__${x.k}`} />
        ))}
      </div>
      <ul className="rep-leyenda">
        {partes.map((x) => (
          <li key={x.k}>
            <i className={`rep-barra__${x.k}`} aria-hidden="true" /> {x.t} {dinero(x.v)} · {x.p} %
          </li>
        ))}
      </ul>
    </div>
  );
}

function Documento({ vista, imprimir }: { vista: ReporteVista; imprimir?: boolean }) {
  const { hotel } = usePerfil();
  const { reporte: r, iva } = vista;
  const comp = comparar(r.total.total, r.anterior_total);
  const efectivo = r.por_medio.find((m) => m.medio === 'efectivo')?.total ?? 0;
  const transf = r.por_medio.find((m) => m.medio === 'transferencia')?.total ?? 0;
  const tarjeta = r.por_medio.find((m) => m.medio === 'tarjeta')?.total ?? 0;
  const cobrar = r.por_cobrar;
  return (
    <div className={`rep ${imprimir ? 'rep--imp' : ''}`}>
      <header className="rep-cab">
        {imprimir && (
          <>
            <h1>Reporte de ventas</h1>
            <p className="rep-cab__hotel">{hotel.nombre}</p>
          </>
        )}
        <p>
          <b>
            Cierre de {nombreTurno(r.turno)} · {fechaTurno(r.fecha)}
          </b>
        </p>
        <p>
          Período: desde {fechaHora(r.desde)} hasta {fechaHora(r.hasta)}
        </p>
      </header>

      {r.filas.length === 0 ? <p className="rep-nada">No hay ventas en este período.</p> : <Tabla filas={r.filas} />}

      <p className="rep-nota">
        {iva ? `IVA desglosado del precio: ${iva.consumos_pct} % en consumos, ${iva.hospedaje_pct} % en hospedaje.` : 'IVA desglosado del precio cobrado, según la regla del hotel.'}
      </p>

      <div className="rep-extras">
        <div className="rep-extra">
          {cobrar.centavos > 0 ? (
            <p>
              <Icon name="dinero" size="sm" /> Faltan cobrar <b>{dinero(cobrar.centavos)}</b> en {cobrar.reservas} {cobrar.reservas === 1 ? 'reserva' : 'reservas'}
              {!imprimir && (
                <>
                  {' '}
                  <a className="rep-enlace" href="#/reservas" onClick={() => pedirPestanaReservas('cobrar')}>
                    Ver por cobrar
                  </a>
                </>
              )}
            </p>
          ) : (
            <p>
              <Icon name="check" size="sm" /> No hay saldos por cobrar.
            </p>
          )}
        </div>
        {!imprimir && comp && (
          <div className="rep-extra">
            <span className={`chip ${SENTIDO[comp.sentido].clase}`}>
              <Icon name={SENTIDO[comp.sentido].icono} />
              {comp.texto}
            </span>
          </div>
        )}
        {!imprimir && <BarraMedios ef={efectivo} tr={transf} ta={tarjeta} />}
      </div>

      {imprimir && (
        <footer className="rep-pie">
          Impreso el {new Intl.DateTimeFormat('es-EC', { timeZone: 'America/Guayaquil', dateStyle: 'long', timeStyle: 'short', hour12: false }).format(new Date())}
        </footer>
      )}
    </div>
  );
}

/** Hoja con el reporte de ventas. `cargar` tiene que ser estable (se crea al abrir la hoja). */
export function HojaReporte({ titulo, cargar, onCerrar }: { titulo: string; cargar: () => Promise<ReporteVista>; onCerrar: () => void }) {
  const [vista, setVista] = useState<ReporteVista | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    let vivo = true;
    cargar()
      .then((v) => vivo && setVista(v))
      .catch((e: { message: string; code?: string }) => vivo && setError(mensajeError(e)));
    return () => {
      vivo = false;
    };
  }, [cargar]);

  return (
    <Hoja titulo={titulo} onCerrar={onCerrar}>
      {error ? (
        <Aviso error icono="alerta" titulo="No pudimos cargar el reporte" texto={error} />
      ) : !vista ? (
        <div aria-busy="true" aria-label="Cargando el reporte">
          <Skeleton h="14rem" r="14px" />
        </div>
      ) : (
        <>
          <div className="rep-acciones">
            <Boton variante="quiet" icono="factura" onClick={() => window.print()}>
              Imprimir
            </Boton>
          </div>
          <Documento vista={vista} />
          {createPortal(
            <div className="rep-print">
              <Documento vista={vista} imprimir />
            </div>,
            document.body,
          )}
        </>
      )}
    </Hoja>
  );
}
