import { useEffect, useState, type ReactNode } from 'react';
import type { FotoClave } from '../fotos';
import { Foto } from './Foto';

const FOTOS: FotoClave[] = ['terraza', 'caja', 'vender', 'reserva'];

/**
 * Cabecera de Inicio: fotos reales del hotel que se funden despacio una con otra (cada `cada` ms).
 * Se queda quieta con "menos movimiento", en cuanto la persona toca algo y mientras la pestaña está escondida.
 */
export function Portada({ children, cada = 7000 }: { children: ReactNode; cada?: number }) {
  const [i, setI] = useState(0);
  const [quieta, setQuieta] = useState(false);

  useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return setQuieta(true);
    const parar = () => setQuieta(true);
    document.addEventListener('pointerdown', parar, { once: true });
    return () => document.removeEventListener('pointerdown', parar);
  }, []);

  useEffect(() => {
    if (quieta) return;
    const t = window.setInterval(() => !document.hidden && setI((n) => (n + 1) % FOTOS.length), cada);
    return () => window.clearInterval(t);
  }, [quieta, cada]);

  return (
    <div className="portada">
      {FOTOS.map((c, k) => (
        <Foto key={c} clave={c} sizes="(min-width: 1024px) 60rem, 100vw" className={`portada__foto ${k === i ? 'is-activa' : ''}`} />
      ))}
      <div className="portada__txt">{children}</div>
    </div>
  );
}
