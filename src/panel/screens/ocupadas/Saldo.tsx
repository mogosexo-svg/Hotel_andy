import '../../styles/ocupadas.css';
import { estadoSaldo } from '../../lib/ocupadas';
import { Icon } from '../../ui/Icon';

/** "Al día" en verde o "Falta $X" en rojo: color, ícono y palabra juntos. */
export function Saldo({ saldo, total }: { saldo: number; total: number | null }) {
  const s = estadoSaldo(saldo, total);
  return (
    <span className={`saldo saldo--${s.tipo}`}>
      <Icon name={s.tipo === 'aldia' ? 'check' : 'alerta'} size="sm" />
      {s.texto}
    </span>
  );
}
