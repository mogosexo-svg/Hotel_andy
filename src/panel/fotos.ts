// Qué foto real del hotel (carpeta fotos/) acompaña a cada tarjeta, ayuda o estado vacío del panel.
// La página /panel las convierte a webp chico en el build (astro:assets) y se las pasa al panel ya optimizadas.
export const FOTOS_PANEL = {
  vender: 'terraza-3',
  reserva: 'hab-matrimonial-vista-1',
  cobrar: 'terraza-2',
  caja: 'piscina-noche-1',
  habitaciones: 'hab-dos-camas-sofa-1',
  limpieza: 'hab-doble-1',
  insumos: 'hab-triple-std-5',
  terraza: 'terraza-1',
} as const;

export type FotoClave = keyof typeof FOTOS_PANEL;
export interface FotoPanel {
  src: string;
  srcSet: string;
}
export type FotosPanel = Partial<Record<FotoClave, FotoPanel>>;
