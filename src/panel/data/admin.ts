import { useEffect, useState } from 'react';
import { supabase } from '../../lib/supabase';
import { usePerfil } from './sesion';
import { mensajeError } from '../lib/errores';

export type Medio = 'efectivo' | 'transferencia' | 'tarjeta';
export interface ResumenAdmin {
  desde: string;
  hasta: string;
  ingresos: { total: number; por_medio: { medio: Medio; total: number }[] };
  por_dia: { dia: string; total: number; efectivo: number; transferencia: number; tarjeta: number }[];
  cierres: {
    id: string;
    fecha: string;
    turno: string;
    total: number;
    efectivo_esperado: number | null;
    efectivo_contado: number | null;
    diferencia: number | null;
    cerrado_por_nombre: string | null;
    cerrado_en: string;
  }[];
  diferencias: { faltante_total: number; sobrante_total: number; cierres_con_diferencia: number };
  ventas: { total: number; costo: number; ganancia: number };
  hospedaje_total: number;
  por_cobrar: { centavos: number; reservas: number };
  ocupacion_promedio_pct: number;
}

/** El dinero de un período (solo la dueña: el servidor se lo niega a los demás). `rango` null = todavía no es válido. */
export function useResumenAdmin(rango: { desde: string; hasta: string } | null) {
  const { hotelId } = usePerfil();
  const [datos, setDatos] = useState<ResumenAdmin | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [intento, setIntento] = useState(0);
  const desde = rango?.desde;
  const hasta = rango?.hasta;
  useEffect(() => {
    if (!desde || !hasta) return;
    let vivo = true;
    setDatos(null);
    setError(null);
    void supabase.rpc('resumen_admin', { p_hotel: hotelId, p_desde: desde, p_hasta: hasta }).then(({ data, error: e }) => {
      if (!vivo) return;
      if (e) setError(mensajeError(e));
      else setDatos(data as unknown as ResumenAdmin);
    });
    return () => {
      vivo = false;
    };
  }, [hotelId, desde, hasta, intento]);
  return { datos, error, recargar: () => setIntento((n) => n + 1) };
}

/** Verifica la contraseña de quien ya tiene la sesión abierta. Nunca la guarda ni la registra. */
export async function verificarContrasena(email: string, password: string): Promise<'ok' | 'mal' | 'red'> {
  const { error } = await supabase.auth.signInWithPassword({ email, password });
  if (!error) return 'ok';
  return error.status === 400 || error.status === 401 || /invalid login/i.test(error.message) ? 'mal' : 'red';
}

export async function emailDeSesion(): Promise<string | null> {
  const { data } = await supabase.auth.getSession();
  return data.session?.user.email ?? null;
}
