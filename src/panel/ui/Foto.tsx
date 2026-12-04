import { createContext, useContext, type ReactNode } from 'react';
import type { FotoClave, FotosPanel } from '../fotos';

const Ctx = createContext<FotosPanel>({});

export function FotosProvider({ fotos, children }: { fotos: FotosPanel; children: ReactNode }) {
  return <Ctx.Provider value={fotos}>{children}</Ctx.Provider>;
}

/** Foto real del hotel ya optimizada (webp chico, perezosa). Sin foto, no pinta nada: el contenedor queda con su fondo. */
export function Foto({ clave, alt = '', sizes = '(min-width: 1024px) 22rem, 50vw', className = '' }: { clave: FotoClave; alt?: string; sizes?: string; className?: string }) {
  const f = useContext(Ctx)[clave];
  if (!f) return null;
  return <img className={`foto-panel ${className}`} src={f.src} srcSet={f.srcSet} sizes={sizes} alt={alt} loading="lazy" decoding="async" />;
}
