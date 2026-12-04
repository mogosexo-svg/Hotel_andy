import { useEffect, useId, useRef, useState } from 'react';
import '../styles/ocupadas.css';
import type { AccionFab, ACCIONES_FAB } from '../lib/fab';
import { Icon } from './Icon';

/** Botón flotante "+": las acciones de todos los días a un toque, desde cualquier pantalla. */
export function Fab({ acciones, onElegir }: { acciones: typeof ACCIONES_FAB; onElegir: (id: AccionFab) => void }) {
  const [abierto, setAbierto] = useState(false);
  const caja = useRef<HTMLDivElement>(null);
  const boton = useRef<HTMLButtonElement>(null);
  const menuId = useId();

  useEffect(() => {
    if (!abierto) return;
    caja.current?.querySelector<HTMLElement>('.fab__item')?.focus();
    const fuera = (e: PointerEvent) => !caja.current?.contains(e.target as Node) && setAbierto(false);
    const tecla = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setAbierto(false);
        boton.current?.focus();
      } else if (e.key === 'Tab') {
        // Foco atrapado: Tab recorre las acciones y el botón, y vuelve al principio.
        const f = [...(caja.current?.querySelectorAll<HTMLElement>('button') ?? [])];
        const i = f.indexOf(document.activeElement as HTMLElement);
        const sig = f[(i + (e.shiftKey ? -1 : 1) + f.length) % f.length];
        e.preventDefault();
        sig?.focus();
      }
    };
    document.addEventListener('pointerdown', fuera);
    document.addEventListener('keydown', tecla);
    return () => {
      document.removeEventListener('pointerdown', fuera);
      document.removeEventListener('keydown', tecla);
    };
  }, [abierto]);

  if (acciones.length === 0) return null;
  return (
    <div className="fab" ref={caja}>
      {abierto && (
        <ul className="fab__menu" id={menuId} aria-label="Acciones rápidas">
          {acciones.map((a) => (
            <li key={a.id}>
              <button
                type="button"
                className="fab__item"
                onClick={() => {
                  setAbierto(false);
                  onElegir(a.id);
                }}
              >
                <Icon name={a.icono} />
                {a.texto}
              </button>
            </li>
          ))}
        </ul>
      )}
      <button
        ref={boton}
        type="button"
        className="fab__btn"
        aria-label="Acciones rápidas"
        aria-expanded={abierto}
        aria-controls={abierto ? menuId : undefined}
        onClick={() => setAbierto((v) => !v)}
      >
        <Icon name="mas" size="lg" />
        <span className="fab__txt">Acciones</span>
      </button>
    </div>
  );
}
