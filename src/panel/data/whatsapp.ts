import { useCallback, useEffect, useMemo, useState } from 'react';
import { supabase } from '../../lib/supabase';
import { usePerfil } from './sesion';
import { mensajeError } from '../lib/errores';

export type Resultado = { ok: true } | { ok: false; mensaje: string };

/** Cliente que espera a una persona: número extranjero o el bot lo pasó (lo pidió, queja, pago, texto raro). */
export interface PorAtender {
  alertaId: string;
  conversacionId: string;
  telefono: string;
  extranjero: boolean;
  mensaje: string;
  creadaEn: string;
}
/** Venta cobrada que recepción anuló (solo la ve la dueña). */
export interface VentaAnulada {
  alertaId: string;
  mensaje: string;
  creadaEn: string;
}

/** Lo que espera atención en WhatsApp. Se actualiza solo (Realtime de alertas). */
export function useWhatsapp(activo: boolean) {
  const { hotelId, rol } = usePerfil();
  const [porAtender, setPorAtender] = useState<PorAtender[]>([]);
  const [anuladas, setAnuladas] = useState<VentaAnulada[]>([]);
  const [cargando, setCargando] = useState(activo);
  const [error, setError] = useState(false);
  const [intento, setIntento] = useState(0);

  const cargar = useCallback(async () => {
    const tipos = rol === 'duena' ? ['numero_extranjero', 'pasar_a_persona', 'venta_anulada'] : ['numero_extranjero', 'pasar_a_persona'];
    const { data, error: err } = await supabase
      .from('alertas')
      .select('id, tipo, mensaje, creada_en, conversacion_id, conversaciones(telefono, extranjero)')
      .eq('hotel_id', hotelId)
      .in('tipo', tipos as never)
      .is('resuelta_en', null)
      .order('creada_en');
    if (err) throw err;
    const filas = (data ?? []) as unknown as {
      id: string;
      tipo: string;
      mensaje: string;
      creada_en: string;
      conversacion_id: string | null;
      conversaciones: { telefono: string; extranjero: boolean } | null;
    }[];
    setPorAtender(
      filas
        .filter((f) => f.tipo !== 'venta_anulada' && f.conversacion_id && f.conversaciones)
        .map((f) => ({
          alertaId: f.id,
          conversacionId: f.conversacion_id!,
          telefono: f.conversaciones!.telefono,
          extranjero: f.conversaciones!.extranjero,
          mensaje: f.mensaje,
          creadaEn: f.creada_en,
        })),
    );
    setAnuladas(filas.filter((f) => f.tipo === 'venta_anulada').map((f) => ({ alertaId: f.id, mensaje: f.mensaje, creadaEn: f.creada_en })));
    setError(false);
  }, [hotelId, rol]);

  useEffect(() => {
    if (!activo) return;
    let vivo = true;
    cargar()
      .catch(() => vivo && setError(true))
      .finally(() => vivo && setCargando(false));
    return () => {
      vivo = false;
    };
  }, [activo, cargar, intento]);

  useEffect(() => {
    if (!activo) return;
    let espera = 0;
    const canal = supabase
      .channel(`whatsapp-${hotelId}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'alertas' }, () => {
        window.clearTimeout(espera);
        espera = window.setTimeout(() => void cargar().catch(() => undefined), 150);
      })
      .subscribe();
    return () => {
      window.clearTimeout(espera);
      void supabase.removeChannel(canal);
    };
  }, [activo, hotelId, cargar]);

  return useMemo(
    () => ({
      porAtender,
      anuladas,
      total: porAtender.length + anuladas.length,
      cargando,
      error,
      recargar: () => setIntento((n) => n + 1),
      refrescar: () => cargar().catch(() => undefined),
    }),
    [porAtender, anuladas, cargando, error, cargar],
  );
}

const resultado = (e: { message: string; code?: string } | null): Resultado => (e ? { ok: false, mensaje: mensajeError(e) } : { ok: true });

export const atenderConversacion = async (id: string, devolverAlBot: boolean) =>
  resultado((await supabase.rpc('atender_conversacion', { p_conversacion: id, p_devolver_al_bot: devolverAlBot })).error);
export const marcarVista = async (alertaId: string) =>
  resultado((await supabase.from('alertas').update({ resuelta_en: new Date().toISOString() }).eq('id', alertaId)).error);

/** Enlace para abrir el chat en WhatsApp (solo dígitos). */
export const enlaceWhatsapp = (telefono: string) => `https://wa.me/${telefono.replace(/\D/g, '')}`;
