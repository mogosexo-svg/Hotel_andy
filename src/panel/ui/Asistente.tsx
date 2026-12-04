import { useEffect, useRef, type ReactNode } from 'react';
import { esUltimoPaso, textoPaso } from '../lib/pasos';
import { Icon, type IconoNombre } from './Icon';
import { Boton } from './kit';

/**
 * Flujo paso a paso dentro de un <form>: "Paso 1 de 3: ¿Cuándo llega?", el contenido del paso y Atrás / Siguiente grandes.
 * Dentro de un <form>, el botón principal es `type="submit"`: el form decide si avanza o termina (así Enter también avanza).
 */
export function Asistente({
  pasos,
  paso,
  onAtras,
  final,
  error,
  volver,
  onSiguiente,
  children,
}: {
  /** Sin <form> (p. ej. el paso tiene hojas con su propio form): los botones avanzan con este callback. */
  onSiguiente?: () => void;
  /** En el paso 1, "Atrás" vuelve a la pantalla anterior (si no, no se muestra). */
  volver?: boolean;
  /** La pregunta de cada paso, en palabras de la dueña. */
  pasos: string[];
  paso: number;
  onAtras: () => void;
  /** Botón del último paso. */
  final: { texto: string; icono: IconoNombre; cargando?: boolean; disabled?: boolean };
  error?: string | null;
  children: ReactNode;
}) {
  const total = pasos.length;
  const ultimo = esUltimoPaso(paso, total);
  const previo = useRef(paso);
  const dir = paso >= previo.current ? 1 : -1;
  const titulo = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    // Al cambiar de paso, el foco va a la pregunta nueva (lector de pantalla y teclado no se pierden).
    if (previo.current !== paso) {
      titulo.current?.focus({ preventScroll: true });
      titulo.current?.scrollIntoView({ block: 'start' });
    }
    previo.current = paso;
  }, [paso]);

  return (
    <div className="asis">
      <div className="asis__progreso" aria-hidden="true">
        {pasos.map((p, i) => (
          <span key={p} className={`asis__seg ${i < paso ? 'is-hecho' : i === paso ? 'is-actual' : ''}`} />
        ))}
      </div>
      <div className="asis__cuerpo" key={paso} style={{ ['--asis-dir' as string]: dir }}>
        <h3 className="asis__titulo" tabIndex={-1} ref={titulo}>
          <span className="asis__n">{textoPaso(paso, total)}:</span> {pasos[paso]}
        </h3>
        {children}
      </div>
      {error && (
        <p className="campo__error" role="alert">
          {error}
        </p>
      )}
      <div className="asis__botones">
        {(paso > 0 || volver) && (
          <Boton variante="quiet" icono="atras" className="asis__atras" onClick={onAtras}>
            Atrás
          </Boton>
        )}
        {ultimo ? (
          <Boton type={onSiguiente ? 'button' : 'submit'} onClick={onSiguiente} huge icono={final.icono} cargando={final.cargando} disabled={final.disabled}>
            {final.texto}
          </Boton>
        ) : (
          <button type={onSiguiente ? 'button' : 'submit'} onClick={onSiguiente} className="btn btn--primary btn--huge asis__sig">
            Siguiente
            <Icon name="siguiente" size="sm" />
          </button>
        )}
      </div>
    </div>
  );
}
