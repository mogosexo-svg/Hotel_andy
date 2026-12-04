import { useState } from 'react';
import { AYUDA } from '../lib/ayuda';
import type { Pagina } from '../nav';
import { Foto } from './Foto';
import { Icon } from './Icon';
import { Hoja } from './kit';

/** Botón "? Ayuda": abre 2 o 3 pasos con foto o dibujo, en vez de tooltips escondidos. `onRecorrido` agrega "Ver el recorrido otra vez". */
export function Ayuda({ pagina, titulo, onRecorrido }: { pagina: Pagina; titulo: string; onRecorrido?: () => void }) {
  const [abierta, setAbierta] = useState(false);
  const a = AYUDA[pagina];
  return (
    <>
      <button type="button" className="btn btn--ghost ayuda-btn" onClick={() => setAbierta(true)} aria-haspopup="dialog">
        <Icon name="ayuda" size="sm" />
        Ayuda
      </button>
      {abierta && (
        <Hoja titulo={`Cómo se usa: ${titulo}`} onCerrar={() => setAbierta(false)}>
          <ol className="ayuda">
            {a.pasos.map((p, i) => (
              <li key={i} className="ayuda__paso">
                <span className="ayuda__dibujo">
                  {p.foto ? <Foto clave={p.foto} sizes="7rem" /> : null}
                  <span className="ayuda__ico">
                    <Icon name={p.icono} size="lg" />
                  </span>
                </span>
                <span className="ayuda__txt">
                  <b>Paso {i + 1}</b>
                  {p.texto}
                </span>
              </li>
            ))}
          </ol>
          <div className="hoja__acciones">
            {onRecorrido && (
              <button
                type="button"
                className="btn btn--quiet"
                onClick={() => {
                  setAbierta(false);
                  onRecorrido();
                }}
              >
                <Icon name="siguiente" size="sm" />
                Ver el recorrido otra vez
              </button>
            )}
            <button type="button" className="btn btn--primary btn--huge" onClick={() => setAbierta(false)}>
              <Icon name="check" size="sm" />
              Entendido
            </button>
          </div>
        </Hoja>
      )}
    </>
  );
}

/** La frase de arriba de cada pantalla: para qué sirve. */
export const Para = ({ pagina }: { pagina: Pagina }) => <p className="pantalla__para">{AYUDA[pagina].para}</p>;
