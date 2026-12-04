import { useState } from 'react';
import { fechaCorta, hoyEC } from '../../lib/format';
import { Icon } from '../../ui/Icon';
import { errorRango, PERIODOS, rangoPeriodo, type Periodo } from './logica';

/** El período que se está mirando (por defecto, este mes) y su rango de fechas, o null si las fechas elegidas no sirven. */
export function usePeriodo() {
  const hoy = hoyEC();
  const [periodo, setPeriodo] = useState<Periodo>('mes');
  const [desde, setDesde] = useState(hoy.slice(0, 8) + '01');
  const [hasta, setHasta] = useState(hoy);
  const errFechas = periodo === 'fechas' ? errorRango(desde, hasta) : null;
  const rango = periodo === 'fechas' ? (errFechas ? null : { desde, hasta }) : rangoPeriodo(periodo, hoy);
  return { hoy, periodo, setPeriodo, desde, setDesde, hasta, setHasta, errFechas, rango };
}

/** Chips de período, fechas a mano y la frase con el rango. Los usan Administración y Gastos. */
export function SelectorPeriodo({ p }: { p: ReturnType<typeof usePeriodo> }) {
  const { hoy, periodo, setPeriodo, desde, setDesde, hasta, setHasta, errFechas, rango } = p;
  return (
    <>
      <div className="adm-periodo" role="group" aria-label="Período">
        {PERIODOS.map((x) => (
          <button key={x.id} type="button" className="adm-chip" aria-pressed={periodo === x.id} onClick={() => setPeriodo(x.id)}>
            {x.texto}
          </button>
        ))}
      </div>
      {periodo === 'fechas' && (
        <div className="adm-fechas">
          <label>
            <span>Desde</span>
            <input type="date" value={desde} max={hoy} onChange={(e) => setDesde(e.target.value)} />
          </label>
          <label>
            <span>Hasta</span>
            <input type="date" value={hasta} max={hoy} onChange={(e) => setHasta(e.target.value)} />
          </label>
          {errFechas && (
            <p className="adm-fechas__error" role="alert">
              <Icon name="alerta" size="sm" /> {errFechas}
            </p>
          )}
        </div>
      )}
      {rango && <p className="adm-rango">{rango.desde === rango.hasta ? fechaCorta(rango.desde) : `${fechaCorta(rango.desde)} al ${fechaCorta(rango.hasta)}`}</p>}
    </>
  );
}
