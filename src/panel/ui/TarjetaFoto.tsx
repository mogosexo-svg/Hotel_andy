import type { FotoClave } from '../fotos';
import { Foto } from './Foto';
import { Icon, type IconoNombre } from './Icon';

/** Tarjeta grande para tocar: foto real arriba, dibujo + palabra abajo. `nota` es un aviso corto ("2 esperando"). */
export function TarjetaFoto({ foto, icono, texto, nota, onClick, recorrido }: { foto: FotoClave; icono: IconoNombre; texto: string; nota?: string; onClick: () => void; recorrido?: string }) {
  return (
    <button type="button" className="tfoto" onClick={onClick} data-recorrido={recorrido}>
      <span className="tfoto__img">
        <Foto clave={foto} sizes="(min-width: 1024px) 18rem, 46vw" />
      </span>
      <span className="tfoto__pie">
        <span className="tfoto__ico">
          <Icon name={icono} />
        </span>
        <span className="tfoto__txt">{texto}</span>
      </span>
      {nota && <span className="tfoto__nota">{nota}</span>}
    </button>
  );
}
