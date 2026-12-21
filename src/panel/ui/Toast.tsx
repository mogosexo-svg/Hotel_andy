import { createContext, useCallback, useContext, useMemo, useRef, useState, type ReactNode } from 'react';
import { Icon } from './Icon';
import { sinEmoji } from '../lib/format';

interface ToastItem {
  id: number;
  texto: string;
  error?: boolean;
  saliendo?: boolean;
  /** Cuánto dura en pantalla: la barrita de "Deshacer" se vacía en ese tiempo. */
  ms: number;
  deshacer?: () => void | Promise<void>;
}

interface ToastApi {
  /** Aviso corto. Con `deshacer` muestra el botón "Deshacer" 7 s. */
  avisar: (texto: string, opts?: { deshacer?: () => void | Promise<void> }) => void;
  error: (texto: string) => void;
}

const Ctx = createContext<ToastApi | null>(null);

export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([]);
  const seq = useRef(0);

  const quitar = useCallback((id: number) => {
    setItems((l) => l.map((t) => (t.id === id ? { ...t, saliendo: true } : t)));
    window.setTimeout(() => setItems((l) => l.filter((t) => t.id !== id)), 250); // = --d-2: no cortar la salida
  }, []);

  const api = useMemo<ToastApi>(() => {
    const poner = (t: Omit<ToastItem, 'id' | 'ms'>, ms: number) => {
      const id = ++seq.current;
      // Móvil: un aviso a la vez (el nuevo reemplaza al anterior). Escritorio: hasta 3.
      const max = window.matchMedia('(min-width: 1024px)').matches ? 3 : 1;
      setItems((l) => [...l.slice(Math.max(0, l.length - (max - 1))), { ...t, id, ms }]);
      window.setTimeout(() => quitar(id), ms);
    };
    return {
      avisar: (texto, opts) => poner({ texto, deshacer: opts?.deshacer }, opts?.deshacer ? 7000 : 4000),
      error: (texto) => poner({ texto, error: true }, 8000),
    };
  }, [quitar]);

  return (
    <Ctx.Provider value={api}>
      {children}
      <div className="toasts" role="status" aria-live="polite">
        {items.map((t) => (
          <div key={t.id} className={`toast ${t.error ? 'toast--error' : ''} ${t.saliendo ? 'toast--sale' : ''}`} style={{ ['--toast-ms' as string]: `${t.ms}ms` }}>
            {t.error ? <Icon name="alerta" /> : <Icon name="check" className="toast__ok" />}
            <span className="toast__texto">{sinEmoji(t.texto)}</span>
            {t.deshacer && (
              <button
                type="button"
                className="btn"
                onClick={() => {
                  quitar(t.id);
                  void t.deshacer?.();
                }}
              >
                <Icon name="deshacer" size="sm" /> Deshacer
              </button>
            )}
            {/* Cuánto tiempo queda para deshacer: una barrita que se vacía (solo transform) */}
            {t.deshacer && <span className="toast__tiempo" aria-hidden="true" />}
          </div>
        ))}
      </div>
    </Ctx.Provider>
  );
}

export function useToast(): ToastApi {
  const c = useContext(Ctx);
  if (!c) throw new Error('useToast fuera de ToastProvider');
  return c;
}
