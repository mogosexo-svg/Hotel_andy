import { Icon } from '../../ui/Icon';
import { estadoDiferencia, type EstadoCaja } from './logica';

const CHIP: Record<EstadoCaja, { clase: string; icono: 'libre' | 'alerta' | 'mas' }> = {
  cuadra: { clase: 'e-libre', icono: 'libre' },
  faltan: { clase: 'e-ocupado', icono: 'alerta' },
  sobran: { clase: 'e-limpiando', icono: 'mas' },
};

/** Cuadra / Faltan / Sobran: siempre color + ícono + palabra. */
export function ChipDif({ dif, grande }: { dif: number; grande?: boolean }) {
  const e = estadoDiferencia(dif);
  const c = CHIP[e.estado];
  return (
    // `key` por estado: al pasar de Cuadra a Faltan (o al revés) el chip vuelve a entrar; mientras se teclea dentro del mismo estado, no salta.
    <span key={grande ? e.estado : undefined} className={`chip ${c.clase} ${grande ? 'caja-dif' : ''}`}>
      <Icon name={c.icono} />
      {e.texto}
    </span>
  );
}
