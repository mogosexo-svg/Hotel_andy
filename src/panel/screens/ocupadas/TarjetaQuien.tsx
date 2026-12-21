import { useEffect, useState } from 'react';
import { useAcciones, type CuentaReserva } from '../../data/acciones';
import { cargarEstadia } from '../../data/ocupadas';
import type { ReservaCuarto } from '../../data/cuartos';
import { usePerfil } from '../../data/sesion';
import { dinero, fechaCorta, hoyEC } from '../../lib/format';
import { horaIngreso } from '../../lib/ocupadas';
import { Boton, Skeleton } from '../../ui/kit';
import { Saldo } from './Saldo';

/** Arriba de la hoja de una habitación ocupada: quién está, cuándo entró y sale, y cómo va la plata. */
export function TarjetaQuien({
  reserva,
  version,
  onPago,
  onCuenta,
}: {
  reserva: ReservaCuarto;
  /** Sube cuando se registra un pago o se toca la cuenta: vuelve a pedir el saldo. */
  version: number;
  onPago: () => void;
  onCuenta: () => void;
}) {
  const { hotel } = usePerfil();
  const acc = useAcciones();
  const [cuenta, setCuenta] = useState<CuentaReserva | null | undefined>(undefined);
  const [estadia, setEstadia] = useState<{ telefono: string | null; checkInEn: string | null } | null | undefined>(undefined);

  useEffect(() => {
    let vivo = true;
    void acc.cuenta(reserva.id).then((c) => vivo && setCuenta(c));
    return () => {
      vivo = false;
    };
  }, [acc, reserva.id, version]);
  useEffect(() => {
    let vivo = true;
    void cargarEstadia(reserva.id).then((e) => vivo && setEstadia(e));
    return () => {
      vivo = false;
    };
  }, [reserva.id, version]);

  const hora = hotel.checkOut ? hotel.checkOut.slice(0, 5) : '';
  const ingreso = estadia?.checkInEn ? horaIngreso(estadia.checkInEn) : null;
  const entro = estadia === undefined ? null : estadia?.checkInEn ? `${fechaCorta(estadia.checkInEn)} · ${ingreso}` : `${fechaCorta(reserva.entrada)} · aún no hace check-in`;

  return (
    <section className="quien" aria-label="Quién está">
      <p className="quien__rotulo">Quién está</p>
      <h3 className="quien__nombre">{reserva.huesped ?? 'Sin nombre'}</h3>
      <p className="quien__sub">
        {reserva.personas} {reserva.personas === 1 ? 'persona' : 'personas'}
        {estadia?.telefono && (
          <>
            {' · '}
            <a href={`tel:${estadia.telefono.replace(/\s/g, '')}`}>{estadia.telefono}</a>
          </>
        )}
      </p>
      <dl className="datos quien__datos">
        <div>
          <dt>Entró</dt>
          <dd>{entro ?? <Skeleton h="1.2rem" w="9rem" />}</dd>
        </div>
        <div>
          <dt>Sale</dt>
          <dd>{`${reserva.salida === hoyEC() ? 'Hoy' : fechaCorta(reserva.salida)} · ${hora}`.replace(/ · $/, '')}</dd>
        </div>
        {cuenta === undefined ? (
          <div>
            <dt>Cuenta</dt>
            <dd>
              <Skeleton h="1.2rem" w="9rem" />
            </dd>
          </div>
        ) : cuenta === null ? (
          <div>
            <dt>Cuenta</dt>
            <dd>No se pudo traer</dd>
          </div>
        ) : (
          <>
            <div>
              <dt>Habitación</dt>
              <dd>{cuenta.total_centavos == null ? 'Por definir' : dinero(cuenta.total_centavos)}</dd>
            </div>
            <div>
              <dt>Pagado</dt>
              <dd>{dinero(cuenta.pagado_centavos)}</dd>
            </div>
            <div className="quien__saldo">
              <dt>Saldo</dt>
              <dd>
                <Saldo saldo={cuenta.saldo_centavos} total={cuenta.total_centavos} />
              </dd>
            </div>
          </>
        )}
      </dl>
      <div className="quien__acciones">
        <Boton icono="dinero" onClick={onPago}>
          Agregar pago
        </Boton>
        <Boton variante="quiet" icono="factura" onClick={onCuenta}>
          Ver la cuenta
        </Boton>
      </div>
    </section>
  );
}
