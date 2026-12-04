import { useId, useState, type ReactNode } from 'react';
import { Icon } from './Icon';

/** Las acciones que no son la principal de la pantalla: escondidas tras "Más opciones" y a la vista al tocar. Se cierra sola al elegir una. */
export function MasOpciones({ children }: { children: ReactNode }) {
  const [abierto, setAbierto] = useState(false);
  const id = useId();
  return (
    <div className={`mas-op ${abierto ? 'is-abierto' : ''}`}>
      <button type="button" className="btn btn--quiet mas-op__btn" aria-expanded={abierto} aria-controls={id} onClick={() => setAbierto((v) => !v)}>
        <Icon name="mas" size="sm" />
        Más opciones
      </button>
      {abierto && (
        <div className="mas-op__lista" id={id} onClick={(e) => (e.target as HTMLElement).closest('button') && setAbierto(false)}>
          {children}
        </div>
      )}
    </div>
  );
}
