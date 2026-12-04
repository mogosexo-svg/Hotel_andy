import { useEffect, useState } from 'react';
import { supabase } from '../../lib/supabase';
import { usePerfil } from './sesion';
import { mensajeError } from '../lib/errores';
import { reducirFoto } from './insumos';

export interface GastoFila {
  id: string;
  origen: 'gasto' | 'compra';
  fecha: string;
  categoria: string;
  etiqueta: string;
  concepto: string;
  proveedor: string | null;
  monto: number;
  medio: 'efectivo' | 'transferencia' | 'tarjeta' | null;
}
export interface GastoCategoria {
  origen: 'gasto' | 'insumos';
  categoria: string;
  etiqueta: string;
  total: number;
  n: number;
}
export interface GastosResumen {
  desde: string;
  hasta: string;
  total: number;
  por_categoria: GastoCategoria[];
  por_dia: { dia: string; total: number }[];
  lista: GastoFila[];
  resultado: { ingresos: number; gastos: number; neto: number };
}

/** Gastos y resultado de un período (dueña y finanzas). `rango` null = todavía no es válido. */
export function useGastosResumen(rango: { desde: string; hasta: string } | null) {
  const { hotelId } = usePerfil();
  const [datos, setDatos] = useState<GastosResumen | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [intento, setIntento] = useState(0);
  const desde = rango?.desde;
  const hasta = rango?.hasta;
  useEffect(() => {
    if (!desde || !hasta) return;
    let vivo = true;
    setDatos(null);
    setError(null);
    void supabase.rpc('gastos_resumen', { p_hotel: hotelId, p_desde: desde, p_hasta: hasta }).then(({ data, error: e }) => {
      if (!vivo) return;
      if (e) setError(mensajeError(e));
      else setDatos(data as unknown as GastosResumen);
    });
    return () => {
      vivo = false;
    };
  }, [hotelId, desde, hasta, intento]);
  return { datos, error, recargar: () => setIntento((n) => n + 1) };
}

export interface NuevoGasto {
  fecha: string;
  categoria: string;
  concepto: string;
  monto: number;
  medio: 'efectivo' | 'transferencia' | 'tarjeta' | null;
  proveedor: string;
  foto: File | null;
}

/** Sube la foto del recibo (si hay) a `<hotel>/gastos/` y registra el gasto. Devuelve null si salió bien o el mensaje de error. */
export async function registrarGasto(hotelId: string, g: NuevoGasto): Promise<string | null> {
  let ruta: string | undefined;
  if (g.foto) {
    const chica = await reducirFoto(g.foto);
    ruta = `${hotelId}/gastos/${crypto.randomUUID()}.jpg`;
    const { error: e } = await supabase.storage.from('hotel').upload(ruta, chica, { contentType: chica.type || 'image/jpeg' });
    if (e) return 'No pudimos subir la foto del recibo. Intenta otra vez o sigue sin foto.';
  }
  const { error } = await supabase.rpc('registrar_gasto', {
    p_hotel: hotelId,
    p_fecha: g.fecha,
    p_categoria: g.categoria,
    p_concepto: g.concepto.trim(),
    p_monto_centavos: g.monto,
    ...(g.medio && { p_medio: g.medio }),
    ...(g.proveedor.trim() && { p_proveedor: g.proveedor.trim() }),
    ...(ruta && { p_comprobante_path: ruta }),
  });
  return error ? mensajeError(error) : null;
}

export async function anularGasto(id: string, motivo: string): Promise<string | null> {
  const { error } = await supabase.rpc('anular_gasto', { p_gasto: id, p_motivo: motivo.trim() });
  return error ? mensajeError(error) : null;
}
