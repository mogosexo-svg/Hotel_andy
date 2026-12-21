import { useEffect, useRef, useState } from 'react';
import '../../styles/caja.css';
import { DURACION_CONTADOR, valorContador } from '../../lib/contador';
import { dinero } from '../../lib/format';

/**
 * Cifra que cuenta hasta su valor nuevo (500 ms, ease-out) y entra desde el lado del cambio:
 * si sube, llega desde abajo; si baja, desde arriba. Con `alAparecer` también cuenta desde 0 al montarse.
 * A diferencia de `ContadorAnimado`, no impone tamaño: hereda la letra de donde se pone (KPIs, filas, totales).
 * Números tabulares para que no bailen mientras cuentan. Con "menos movimiento" se pinta directo.
 */
export function CifraViva({ valor, formato, alAparecer = false }: { valor: number; formato: (n: number) => string; alAparecer?: boolean }) {
  const [v, setV] = useState(alAparecer ? 0 : valor);
  const [dir, setDir] = useState<'sube' | 'baja' | null>(null);
  const prev = useRef(alAparecer ? 0 : valor);
  const montado = useRef(false);
  useEffect(() => {
    const desde = prev.current;
    prev.current = valor;
    const quieto = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (montado.current && desde !== valor) setDir(valor > desde ? 'sube' : 'baja');
    montado.current = true;
    if (desde === valor || quieto) {
      setV(valor);
      return;
    }
    const t0 = performance.now();
    let raf = 0;
    const paso = (t: number) => {
      setV(valorContador(desde, valor, t - t0));
      if (t - t0 < DURACION_CONTADOR) raf = requestAnimationFrame(paso);
      else setV(valor);
    };
    raf = requestAnimationFrame(paso);
    return () => cancelAnimationFrame(raf);
  }, [valor]);
  return (
    <span className={`cifra-viva ${dir ? `cifra-viva--${dir}` : ''}`} key={dir ? valor : undefined}>
      <span aria-hidden="true">{formato(v)}</span>
      <span className="sr-only">{formato(valor)}</span>
    </span>
  );
}

/** Dinero en centavos que cuenta al cambiar. */
export function DineroVivo({ centavos, conCentavos = false, alAparecer }: { centavos: number; conCentavos?: boolean; alAparecer?: boolean }) {
  return <CifraViva valor={centavos} formato={(n) => dinero(n, conCentavos)} alAparecer={alAparecer} />;
}
