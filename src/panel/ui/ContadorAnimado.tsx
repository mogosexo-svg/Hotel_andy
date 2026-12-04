import { useEffect, useRef, useState } from 'react';
import { DURACION_CONTADOR, formatoEntero, valorContador } from '../lib/contador';

/**
 * Número que sube contando al aparecer y cuando cambia (500 ms, ease-out).
 * Con "menos movimiento" se pinta directo. El lector de pantalla oye solo el valor final.
 */
export function ContadorAnimado({ valor, formato = formatoEntero }: { valor: number; formato?: (n: number) => string }) {
  const [v, setV] = useState(0);
  const prev = useRef(0);
  useEffect(() => {
    const desde = prev.current;
    prev.current = valor;
    if (desde === valor || window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      setV(valor);
      return;
    }
    const t0 = performance.now();
    let raf = 0;
    const paso = (t: number) => {
      setV(valorContador(desde, valor, t - t0));
      if (t - t0 < DURACION_CONTADOR) raf = requestAnimationFrame(paso);
    };
    raf = requestAnimationFrame(paso);
    return () => cancelAnimationFrame(raf);
  }, [valor]);
  return (
    <span className="num">
      <span className="num__v" key={valor} aria-hidden="true">
        {formato(v)}
      </span>
      <span className="sr-only">{formato(valor)}</span>
    </span>
  );
}
