import { useCallback, useEffect, useRef, useState } from 'react';
import { supabase } from '../../lib/supabase';
import { usePerfil } from './sesion';
import { useCuartos } from './cuartos';
import { armarOcupadas, type Ocupada } from '../lib/ocupadas';

/**
 * Habitaciones ocupadas con huésped y saldo. Único punto de carga: cuando exista la RPC `habitaciones_ocupadas`
 * (devuelve `Ocupada[]`), basta cambiar el cuerpo de esta función.
 */
export async function cargarOcupadas(hotelId: string, cuartos: { id: string; numero: string; piso: number; tipo: string; estado: string }[]): Promise<Ocupada[]> {
  const { data, error } = await supabase
    .from('reservas')
    .select('id, codigo, habitacion_id, entrada, salida, personas, check_in_en, total_centavos, huespedes(nombre, telefono), pagos(monto_centavos), consumos(total_centavos, medio, anulado_en)')
    .eq('hotel_id', hotelId)
    .eq('estado', 'en_curso');
  if (error) throw error;
  return armarOcupadas(data ?? [], cuartos);
}

/** Lista viva: se vuelve a pedir cuando cambian reservas, pagos, consumos o el estado de las habitaciones. */
export function useOcupadas() {
  const { hotelId } = usePerfil();
  const { cuartos, tick } = useCuartos();
  const [lista, setLista] = useState<Ocupada[] | null>(null);
  const [error, setError] = useState(false);
  const [intento, setIntento] = useState(0);
  const cuartosRef = useRef(cuartos);
  cuartosRef.current = cuartos;
  const hayCuartos = cuartos.length > 0;

  const cargar = useCallback(
    () => cargarOcupadas(hotelId, cuartosRef.current).then((l) => (setLista(l), setError(false))),
    [hotelId],
  );

  useEffect(() => {
    if (!hayCuartos) return;
    let vivo = true;
    cargar().catch(() => vivo && setError(true));
    return () => {
      vivo = false;
    };
  }, [cargar, hayCuartos, tick, intento]);

  useEffect(() => {
    let espera = 0;
    const canal = supabase.channel(`ocupadas-${hotelId}`);
    for (const table of ['pagos', 'consumos'])
      canal.on('postgres_changes', { event: '*', schema: 'public', table }, () => {
        window.clearTimeout(espera);
        espera = window.setTimeout(() => void cargar().catch(() => undefined), 200);
      });
    canal.subscribe();
    return () => {
      window.clearTimeout(espera);
      void supabase.removeChannel(canal);
    };
  }, [hotelId, cargar]);

  return { lista, error, recargar: () => setIntento((n) => n + 1) };
}

/** Teléfono y hora real de ingreso de una reserva (el resto del "Quién está" ya está en el panel). */
export async function cargarEstadia(reservaId: string): Promise<{ telefono: string | null; checkInEn: string | null } | null> {
  const { data, error } = await supabase.from('reservas').select('check_in_en, huespedes(telefono)').eq('id', reservaId).maybeSingle();
  if (error || !data) return null;
  return { telefono: data.huespedes?.telefono ?? null, checkInEn: data.check_in_en };
}

/** Atajo desde otras pantallas: "abre Cuartos en la vista Ocupadas". */
let vistaPendiente: 'ocupadas' | null = null;
export const pedirVistaCuartos = (v: 'ocupadas') => void (vistaPendiente = v);
export function tomarVistaCuartos(): 'ocupadas' | null {
  const v = vistaPendiente;
  vistaPendiente = null;
  return v;
}
