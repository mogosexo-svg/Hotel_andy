import { useEffect, useId, useRef, type ReactNode } from 'react';
import { Celebracion } from './Celebracion';

/** Pantalla de "¡Listo!": un check que se dibuja, una frase y qué sigue (los botones van en `children`). */
export function Exito({ titulo, texto, children }: { titulo: string; texto?: ReactNode; children?: ReactNode }) {
  const mascara = useId();
  const ref = useRef<HTMLDivElement>(null);
  // Llega desde el final de un formulario largo: que la celebración se vea sin tener que subir.
  useEffect(() => {
    ref.current?.scrollIntoView({ block: 'start' });
  }, []);
  return (
    <div className="exito" role="status" ref={ref}>
      <span className="exito__centro">
        <Celebracion />
        <svg className="exito__marca" viewBox="0 0 96 96" aria-hidden="true">
          <circle className="exito__onda" cx="48" cy="48" r="44" />
          <circle className="exito__fondo" cx="48" cy="48" r="44" />
          <mask id={mascara}>
            {/* El check "se dibuja" de izquierda a derecha: la máscara crece solo con transform. */}
            <rect className="exito__revela" x="22" y="26" width="54" height="46" fill="#fff" />
          </mask>
          <path className="exito__check" d="M29 49.5l12.5 12.5L67 36" mask={`url(#${mascara})`} />
        </svg>
      </span>
      <h3 className="exito__titulo">{titulo}</h3>
      {texto && <p className="exito__texto">{texto}</p>}
      {children && <div className="exito__sigue">{children}</div>}
    </div>
  );
}
