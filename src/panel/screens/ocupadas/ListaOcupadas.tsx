import { useCuartos } from '../../data/cuartos';
import { useOcupadas } from '../../data/ocupadas';
import { fechaCorta, hoyEC } from '../../lib/format';
import { Aviso, ErrorCarga, Skeleton } from '../../ui/kit';
import { Saldo } from './Saldo';

/** Todas las habitaciones ocupadas en una sola lista: quién, cuándo sale y si debe algo. */
export function ListaOcupadas({ onVerPisos }: { onVerPisos: () => void }) {
  const { abrirCuarto } = useCuartos();
  const { lista, error, recargar } = useOcupadas();
  const hoy = hoyEC();

  if (error && !lista) return <ErrorCarga onReintentar={recargar} />;
  if (!lista)
    return (
      <div className="pila" aria-busy="true" aria-label="Cargando las habitaciones ocupadas">
        {[0, 1, 2, 3].map((i) => (
          <Skeleton key={i} h="4.5rem" r="18px" />
        ))}
      </div>
    );
  if (lista.length === 0)
    return (
      <Aviso
        foto="habitaciones"
        icono="cuartos"
        titulo="No hay habitaciones ocupadas"
        texto="Cuando alguien haga check-in, aparece aquí con lo que debe."
        accion={{ texto: 'Ver las habitaciones por piso', onClick: onVerPisos }}
      />
    );
  return (
    <ul className="ocu" aria-label="Habitaciones ocupadas">
      {lista.map((o) => (
        <li key={o.reserva_id}>
          <button type="button" className="ocu__fila" onClick={() => abrirCuarto(o.habitacion_id)} aria-label={`Habitación ${o.numero}, ${o.huesped ?? 'sin nombre'}`}>
            <span className="ocu__num">{o.numero}</span>
            <span className="ocu__quien">
              <strong>{o.huesped ?? 'Sin nombre'}</strong>
              <small>Sale {o.salida === hoy ? 'hoy' : fechaCorta(o.salida)}</small>
            </span>
            <Saldo saldo={o.saldo_centavos} total={o.total_centavos} />
          </button>
        </li>
      ))}
    </ul>
  );
}
