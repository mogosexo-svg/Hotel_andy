import { useCallback, useEffect, useId, useRef, useState, type ButtonHTMLAttributes, type PointerEvent as ReactPointerEvent, type ReactNode } from 'react';
import { Icon, type IconoNombre } from './Icon';
import { ESTADOS, type Estado } from '../lib/estados';
import { MARCA_MINIMO, type NivelStock } from '../lib/stock';
import type { FotoClave } from '../fotos';
import { Foto } from './Foto';

/* ---------- Botón ---------- */
interface BtnProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variante?: 'primary' | 'quiet' | 'ghost' | 'danger';
  block?: boolean;
  huge?: boolean;
  cargando?: boolean;
  icono?: IconoNombre;
}
export function Boton({ variante = 'primary', block, huge, cargando, icono, className = '', children, ...rest }: BtnProps) {
  return (
    <button
      type="button"
      {...rest}
      disabled={rest.disabled || cargando}
      aria-busy={cargando || undefined}
      className={`btn btn--${variante} ${block ? 'btn--block' : ''} ${huge ? 'btn--huge' : ''} ${className}`}
    >
      {(cargando || icono) && <Icon name={cargando ? 'recargar' : (icono as IconoNombre)} size="sm" />}
      {children}
    </button>
  );
}

/* ---------- Chip de estado (color + ícono + palabra) ---------- */
export function ChipEstado({ estado }: { estado: Estado }) {
  return (
    <span className={`chip e-${estado}`}>
      <Icon name={estado} />
      {ESTADOS[estado].palabra}
    </span>
  );
}

/* ---------- Hoja inferior ---------- */
/** Distancia (px) o velocidad (px/ms) hacia abajo con la que soltar la hoja la cierra. */
const CIERRA_DIST = 0.28;
const CIERRA_VEL = 0.55;

export function Hoja({ titulo, onCerrar, children }: { titulo: ReactNode; onCerrar: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const fondoRef = useRef<HTMLDivElement>(null);
  const id = useId();
  const [saliendo, setSaliendo] = useState(false);
  const cerrarRef = useRef(onCerrar);
  cerrarRef.current = onCerrar;
  // Salida suave (transición, no animación: si el padre no desmonta, vuelve sola a su sitio)
  const cerrar = useCallback(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return cerrarRef.current();
    setSaliendo(true);
    window.setTimeout(() => {
      cerrarRef.current();
      setSaliendo(false);
    }, 200);
  }, []);

  /* Arrastrar hacia abajo desde el asa o la cabecera: la hoja sigue al dedo y, si baja lo suficiente
     (o se suelta con impulso), se cierra desde donde está. Si no, vuelve a su sitio. Solo transform. */
  const arrastre = useRef<{ y0: number; t: number; y: number; v: number; id: number } | null>(null);
  const pintar = (dy: number, conTransicion: boolean) => {
    const hoja = ref.current;
    const fondo = fondoRef.current;
    if (!hoja || !fondo) return;
    hoja.style.transition = conTransicion ? 'transform var(--d-2) var(--ease)' : 'none';
    // Hacia arriba solo cede un poco (resistencia), hacia abajo sigue al dedo
    const y = dy < 0 ? -Math.sqrt(-dy) * 2 : dy;
    hoja.style.transform = y ? `translateY(${y}px)` : '';
    fondo.classList.toggle('is-arrastre', !conTransicion);
    fondo.style.setProperty('--velo', dy > 0 ? String(Math.max(0.35, 1 - dy / (hoja.offsetHeight * 1.4))) : '1');
  };
  const onPointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.pointerType === 'mouse' || window.matchMedia('(min-width: 700px)').matches) return;
    if ((e.target as HTMLElement).closest('button, a, input, select, textarea')) return;
    arrastre.current = { y0: e.clientY, t: e.timeStamp, y: 0, v: 0, id: e.pointerId };
    e.currentTarget.setPointerCapture(e.pointerId);
  };
  const onPointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    const a = arrastre.current;
    if (!a || a.id !== e.pointerId) return;
    const y = e.clientY - a.y0;
    const dt = Math.max(1, e.timeStamp - a.t);
    a.v = (y - a.y) / dt;
    a.y = y;
    a.t = e.timeStamp;
    pintar(y, false);
  };
  const onPointerUp = (e: ReactPointerEvent<HTMLDivElement>) => {
    const a = arrastre.current;
    if (!a || a.id !== e.pointerId) return;
    arrastre.current = null;
    const alto = ref.current?.offsetHeight ?? 1;
    if (a.y > alto * CIERRA_DIST || (a.y > 24 && a.v > CIERRA_VEL)) {
      // Sigue bajando desde donde la soltaste, a la velocidad del gesto
      const hoja = ref.current;
      if (hoja) {
        hoja.style.transition = 'transform 220ms var(--ease-in)';
        hoja.style.transform = `translateY(${alto + 24}px)`;
      }
      fondoRef.current?.style.setProperty('--velo', '0');
      window.setTimeout(() => cerrarRef.current(), 220);
    } else pintar(0, true);
  };

  useEffect(() => {
    const previo = document.activeElement as HTMLElement | null;
    ref.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') cerrar();
    };
    document.addEventListener('keydown', onKey);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = overflow;
      previo?.focus?.();
    };
  }, [cerrar]);
  return (
    <div ref={fondoRef} className={`hoja-fondo ${saliendo ? 'hoja--sale' : ''}`} onMouseDown={(e) => e.target === e.currentTarget && cerrar()}>
      <div className="hoja" role="dialog" aria-modal="true" aria-labelledby={id} tabIndex={-1} ref={ref}>
        <div className="hoja__agarre" onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={onPointerUp} onPointerCancel={onPointerUp}>
          <div className="hoja__asa" aria-hidden="true" />
          <div className="hoja__cabeza">
            <h2 className="hoja__titulo" id={id}>
              {titulo}
            </h2>
            <button type="button" className="btn-cerrar" onClick={cerrar} aria-label="Cerrar">
              <Icon name="cerrar" />
            </button>
          </div>
        </div>
        {children}
      </div>
    </div>
  );
}

/* ---------- Skeleton ---------- */
export function Skeleton({ h = '1rem', w = '100%', r }: { h?: string; w?: string; r?: string }) {
  return <div className="sk" style={{ height: h, width: w, borderRadius: r }} aria-hidden="true" />;
}

/* ---------- Vacío / error ---------- */
export function Aviso({
  icono,
  titulo,
  texto,
  accion,
  error,
  foto,
}: {
  icono: IconoNombre;
  /** Estado vacío con una foto real del hotel arriba. */
  foto?: FotoClave;
  titulo: string;
  texto?: string;
  accion?: { texto: string; onClick: () => void; icono?: IconoNombre };
  error?: boolean;
}) {
  return (
    <div className={`aviso ${error ? 'aviso--error' : ''} ${foto ? 'aviso--foto' : ''}`} role={error ? 'alert' : undefined}>
      {foto && (
        <div className="aviso__foto">
          <Foto clave={foto} sizes="20rem" />
        </div>
      )}
      <div className="aviso__ico">
        <Icon name={icono} size="lg" />
      </div>
      <h2 className="aviso__titulo">{titulo}</h2>
      {texto && <p className="aviso__texto">{texto}</p>}
      {accion && (
        <Boton variante={error ? 'quiet' : 'primary'} onClick={accion.onClick} icono={accion.icono}>
          {accion.texto}
        </Boton>
      )}
    </div>
  );
}

export function ErrorCarga({ onReintentar, texto }: { onReintentar: () => void; texto?: string }) {
  return (
    <Aviso
      error
      icono="alerta"
      titulo="No pudimos cargar esto"
      texto={texto ?? 'Parece que no hay buena señal. Tus datos están a salvo: intenta otra vez.'}
      accion={{ texto: 'Intentar otra vez', onClick: onReintentar, icono: 'recargar' }}
    />
  );
}

/* ---------- Contador animado: vive en ContadorAnimado.tsx ---------- */
export { ContadorAnimado as Contador } from './ContadorAnimado';

/* ---------- Barra de nivel de stock ---------- */
export function BarraStock({ nivel, pct }: { nivel: NivelStock; pct: number }) {
  return (
    <div className={`barra n-${nivel}`} aria-hidden="true">
      <div className="barra__relleno" style={{ ['--pct' as string]: pct }} />
      {nivel !== 'sin_minimo' && nivel !== 'sin_contar' && (
        <div className="barra__minimo" style={{ left: `${MARCA_MINIMO * 100}%` }} />
      )}
    </div>
  );
}
