import type { PorCobrar as Fila } from "../../data/reservas";
import { dinero, fechaCorta } from "../../lib/format";
import { Icon } from "../../ui/Icon";
import { Aviso, Boton, ErrorCarga, Skeleton } from "../../ui/kit";
import { destinoCobro, type DestinoCobro } from "./logica";
import { ChipReserva } from "./piezas";

/** Quién debe plata: una fila por reserva con saldo y un botón para cargar el pago. */
export function PorCobrar({
  lista,
  error,
  onReintentar,
  onPagar,
}: {
  lista: Fila[] | null;
  error: boolean;
  onReintentar: () => void;
  onPagar: (id: string, destino: DestinoCobro) => void;
}) {
  if (error) return <ErrorCarga onReintentar={onReintentar} />;
  if (lista === null)
    return (
      <div
        className="pila"
        aria-busy="true"
        aria-label="Cargando lo que falta cobrar"
      >
        {[0, 1, 2].map((i) => (
          <Skeleton key={i} h="7rem" />
        ))}
      </div>
    );
  if (lista.length === 0)
    return (
      <Aviso
        foto="cobrar"
        icono="check"
        titulo="Nadie debe nada"
        texto="Todas las reservas están al día. Cuando alguien tenga saldo, aparece aquí."
      />
    );
  return (
    <ul className="rv-cobrar">
      {lista.map((r) => (
        <li key={r.id} className="rv-cobrar__fila">
          <div className="rv-cobrar__quien">
            <strong>{r.huesped ?? "Sin nombre"}</strong>
            <small>{r.telefono ?? "Sin teléfono"}</small>
            <small>
              Habitación {r.habitacion} · {fechaCorta(r.entrada)} al{" "}
              {fechaCorta(r.salida)}
            </small>
            <ChipReserva estado={r.estado} />
          </div>
          <div className="rv-cobrar__plata">
            <small>
              Total {dinero(r.total)} · Pagó {dinero(r.pagado)}
            </small>
            <span className="rv-falta">
              <Icon name="alerta" size="sm" />
              Falta {dinero(r.saldo)}
            </span>
          </div>
          {(() => {
            const d = destinoCobro(r);
            return (
              <Boton icono="dinero" onClick={() => onPagar(r.id, d)}>
                {d === "pago" ? "Cargar pago" : d === "cobrar" ? "Cobrar pendientes" : "Ver la cuenta"}
              </Boton>
            );
          })()}
        </li>
      ))}
    </ul>
  );
}
