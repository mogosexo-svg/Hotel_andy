import { useCallback, useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react';
import { ladoGlobo, type PasoRecorrido } from '../lib/recorrido';
import { esUltimoPaso, textoPaso } from '../lib/pasos';
import { Icon } from './Icon';

interface Caja {
  x: number;
  y: number;
  w: number;
  h: number;
}
const MARGEN = 10;

/**
 * Recorrido de la primera vez: oscurece la pantalla, ilumina con un foco lo que se explica
 * (el elemento con `data-recorrido="<objetivo>"`) y lo cuenta en un globo grande.
 * Foco atrapado entre sus botones, Esc cierra y el globo se anuncia con aria-live.
 */
export function Recorrido({ pasos, onTerminar }: { pasos: PasoRecorrido[]; onTerminar: () => void }) {
  const [i, setI] = useState(0);
  const [caja, setCaja] = useState<Caja | null>(null);
  const [alto, setAlto] = useState(() => window.innerHeight);
  const dialogo = useRef<HTMLDivElement>(null);
  const principal = useRef<HTMLButtonElement>(null);
  const paso = pasos[i];
  const ultimo = esUltimoPaso(i, pasos.length);

  const medir = useCallback(() => {
    const el = paso && document.querySelector<HTMLElement>(`[data-recorrido="${paso.objetivo}"]`);
    setAlto(window.innerHeight);
    if (!el) return setCaja(null);
    const r = el.getBoundingClientRect();
    setCaja({ x: r.left - MARGEN, y: r.top - MARGEN, w: r.width + MARGEN * 2, h: r.height + MARGEN * 2 });
  }, [paso]);

  // Al cambiar de paso: llevar el objetivo al centro y medir donde quedó.
  useLayoutEffect(() => {
    const el = paso && document.querySelector<HTMLElement>(`[data-recorrido="${paso.objetivo}"]`);
    const quieto = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    el?.scrollIntoView({ block: 'center', behavior: quieto ? 'auto' : 'smooth' });
    medir();
  }, [paso, medir]);

  useEffect(() => {
    window.addEventListener('scroll', medir, { passive: true });
    window.addEventListener('resize', medir);
    return () => {
      window.removeEventListener('scroll', medir);
      window.removeEventListener('resize', medir);
    };
  }, [medir]);

  // Foco al botón principal en cada paso; al cerrar, vuelve a donde estaba.
  useEffect(() => {
    principal.current?.focus({ preventScroll: true });
  }, [i]);
  useEffect(() => {
    const previo = document.activeElement as HTMLElement | null;
    return () => previo?.focus?.({ preventScroll: true });
  }, []);

  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      onTerminar();
      return;
    }
    if (e.key !== 'Tab') return;
    const botones = [...(dialogo.current?.querySelectorAll<HTMLButtonElement>('button') ?? [])];
    if (botones.length === 0) return;
    const primero = botones[0];
    const fin = botones[botones.length - 1];
    if (e.shiftKey && document.activeElement === primero) {
      e.preventDefault();
      fin.focus();
    } else if (!e.shiftKey && document.activeElement === fin) {
      e.preventDefault();
      primero.focus();
    }
  };

  if (!paso) return null;
  const lado = caja ? ladoGlobo(caja.y + caja.h / 2, alto) : 'abajo';

  return (
    <div className="reco" role="dialog" aria-modal="true" aria-label="Recorrido por el inicio" ref={dialogo} onKeyDown={onKey}>
      {caja ? (
        <div
          className="reco__foco"
          aria-hidden="true"
          style={{ width: caja.w, height: caja.h, transform: `translate3d(${caja.x}px, ${caja.y}px, 0)` }}
        />
      ) : (
        <div className="reco__velo" aria-hidden="true" />
      )}
      <div className={`reco__globo reco__globo--${lado}`}>
        <p className="reco__n">{textoPaso(i, pasos.length)}</p>
        <p className="reco__texto" aria-live="polite" key={i}>
          {paso.texto}
        </p>
        <div className="reco__botones">
          {ultimo ? (
            <button type="button" className="btn btn--primary btn--huge" ref={principal} onClick={onTerminar}>
              <Icon name="check" size="sm" />
              Ya entendí
            </button>
          ) : (
            <>
              <button type="button" className="btn btn--quiet reco__ya" onClick={onTerminar}>
                Ya entendí
              </button>
              <button type="button" className="btn btn--primary btn--huge" ref={principal} onClick={() => setI((n) => n + 1)}>
                Siguiente
                <Icon name="siguiente" size="sm" />
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
