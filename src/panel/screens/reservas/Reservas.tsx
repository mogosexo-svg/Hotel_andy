import { useEffect, useMemo, useState } from 'react';
import { Ayuda, Para } from '../../ui/Ayuda';
import '../../styles/reservas.css';
import { useCuartos } from '../../data/cuartos';
import { tomarPestanaReservas, usePorCobrar, useReservas, useTemporadaAlta } from '../../data/reservas';
import { fechaCorta, hoyEC } from '../../lib/format';
import { Aviso, Boton, ErrorCarga, Skeleton } from '../../ui/kit';
import { Icon } from '../../ui/Icon';
import { DiaLista } from './DiaLista';
import { HojaNueva, type Inicio } from './HojaNueva';
import { HojaReserva } from './HojaReserva';
import { Huespedes } from './Huespedes';
import { Linea } from './Linea';
import { PorCobrar } from './PorCobrar';
import { diaCorto, diasEntre, rangoDias, sumarDias, type EstadoReserva } from './logica';
import { ChipReserva, useAhora, useAncho } from './piezas';

type Pestana = 'calendario' | 'huespedes' | 'cobrar';
type Modo = 'cuadricula' | 'dia';
const CLAVE_MODO = 'rv-modo';
const LEYENDA: EstadoReserva[] = ['prereserva', 'confirmada', 'en_curso', 'finalizada'];
const OPCIONES = { movil: [14], media: [7], ancha: [7, 14], amplia: [7, 14, 30] } as const;

export function Reservas() {
  const hoy = hoyEC();
  const ancho = useAncho();
  const { cuartos, cargando: cargandoCuartos, error: errorCuartos, recargar: recargarCuartos } = useCuartos();
  // Pedido desde fuera (botón "+", Inicio): qué abrir al llegar.
  const [pedido] = useState(tomarPestanaReservas);
  const [pestana, setPestana] = useState<Pestana>(pedido === 'cobrar' ? 'cobrar' : 'calendario');
  const [desde, setDesde] = useState(hoy);
  const [dia, setDia] = useState(hoy);
  const [nueva, setNueva] = useState<Inicio | null>(pedido === 'nueva' ? {} : null);
  const [abierta, setAbierta] = useState<{ id: string; pagar?: boolean; abrir?: 'cuenta' | 'cobrar' } | null>(null);
  const ahora = useAhora();

  const [vista, setVista] = useState(7);
  const [modo, setModo] = useState<Modo>(() => {
    if (pedido === 'llegadas') return 'dia';
    try {
      return localStorage.getItem(CLAVE_MODO) === 'dia' ? 'dia' : 'cuadricula';
    } catch {
      return 'cuadricula';
    }
  });
  const elegirModo = (m: Modo) => {
    setModo(m);
    try {
      localStorage.setItem(CLAVE_MODO, m);
    } catch {
      /* sin almacenamiento: se queda la elección de esta sesión */
    }
  };
  const lista = ancho === 'movil' || modo === 'dia';
  const [dir, setDir] = useState<1 | -1>(1);
  const opciones: readonly number[] = OPCIONES[ancho];
  const n = opciones.includes(vista) ? vista : opciones[opciones.length - 1];
  const alta = useTemporadaAlta();
  const dias = useMemo(() => rangoDias(desde, n), [desde, n]);
  const { reservas, cargando, error, pulsos, parchar, recargar, refrescar } = useReservas(desde, n);
  const cobrar = usePorCobrar();

  useEffect(() => {
    if (diasEntre(desde, dia) < 0 || diasEntre(desde, dia) >= n) setDia(desde);
  }, [desde, dia, n]);

  const mover = (delta: number) => {
    setDir(delta > 0 ? 1 : -1);
    setDesde((d) => sumarDias(d, delta));
  };
  const a = diaCorto(dias[0] ?? desde);
  const z = diaCorto(dias[n - 1] ?? desde);
  const rango = a.mes === z.mes ? `${a.num} – ${z.num} ${z.mes}` : `${a.num} ${a.mes} – ${z.num} ${z.mes}`;

  const abrirNueva = (i: Inicio) => setNueva(i);
  const alCrearVacia = (cuartoId: string, d: string) => abrirNueva({ habitacionId: cuartoId, entrada: d });

  return (
    <section className="pantalla rv">
      <header className="pantalla__cab rv-cab">
        <div>
          <h1>Reservas</h1>
          <Para pagina="reservas" />
          <p className="pantalla__sub">{fechaCorta(hoy)} · se actualiza solo</p>
        </div>
        <Boton icono="mas" onClick={() => abrirNueva({ entrada: pestana === 'calendario' && lista ? dia : undefined })}>
          Nueva reserva
        </Boton>
        <Ayuda pagina="reservas" titulo="Reservas" />
      </header>

      <div className="filtros" role="group" aria-label="Qué quieres ver">
        <button type="button" className="filtro" aria-pressed={pestana === 'calendario'} onClick={() => setPestana('calendario')}>
          <Icon name="calendario" size="sm" /> Calendario
        </button>
        <button type="button" className="filtro" aria-pressed={pestana === 'huespedes'} onClick={() => setPestana('huespedes')}>
          <Icon name="huespedes" size="sm" /> Huéspedes
        </button>
        <button type="button" className="filtro" aria-pressed={pestana === 'cobrar'} onClick={() => setPestana('cobrar')}>
          <Icon name="dinero" size="sm" /> Por cobrar
          {cobrar.lista && cobrar.lista.length > 0 && <span className="filtro__n filtro__n--alerta">{cobrar.lista.length}</span>}
        </button>
      </div>

      {pestana === 'cobrar' ? (
        <PorCobrar lista={cobrar.lista} error={cobrar.error} onReintentar={cobrar.recargar} onPagar={(id, d) => setAbierta(d === 'pago' ? { id, pagar: true } : { id, abrir: d })} />
      ) : pestana === 'huespedes' ? (
        <Huespedes onNueva={abrirNueva} onAbrirReserva={(id) => setAbierta({ id })} />
      ) : errorCuartos || error ? (
        <ErrorCarga
          onReintentar={() => {
            recargarCuartos();
            recargar();
          }}
        />
      ) : cargandoCuartos ? (
        <CalendarioSkeleton />
      ) : cuartos.length === 0 ? (
        <Aviso icono="cuartos" titulo="Todavía no hay habitaciones cargadas" texto="Cuando la dueña los agregue, podrás reservarlas aquí." />
      ) : (
        <>
          <div className="rv-barra">
            <div className="rv-nav" role="group" aria-label="Moverse por las fechas">
              <button type="button" className="rv-nav__btn" onClick={() => mover(-7)} aria-label="Una semana antes">
                <Icon name="anterior" />
                Antes
              </button>
              <button type="button" className="rv-nav__btn" onClick={() => mover(7)} aria-label="Una semana después">
                Después
                <Icon name="siguiente" />
              </button>
              <Boton
                variante="quiet"
                disabled={desde === hoy}
                onClick={() => {
                  setDir(desde > hoy ? -1 : 1);
                  setDesde(hoy);
                  setDia(hoy);
                }}
              >
                Hoy
              </Boton>
            </div>
            <p className="rv-rango" aria-live="polite">
              {rango}
            </p>
            {ancho !== 'movil' && (
              <div className="rv-vista rv-modo" role="group" aria-label="Cómo ver las reservas">
                <button type="button" className="rv-vista__op" aria-pressed={modo === 'cuadricula'} onClick={() => elegirModo('cuadricula')}>
                  Cuadrícula
                </button>
                <button type="button" className="rv-vista__op" aria-pressed={modo === 'dia'} onClick={() => elegirModo('dia')}>
                  Por día
                </button>
              </div>
            )}
            {opciones.length > 1 && (
              <div className="rv-vista" role="group" aria-label="Cuántos días ver">
                {opciones.map((o) => (
                  <button key={o} type="button" className="rv-vista__op" aria-pressed={n === o} onClick={() => setVista(o)}>
                    {o} días
                  </button>
                ))}
              </div>
            )}
            {!lista && (
              <ul className="rv-leyenda" aria-label="Qué significa cada color">
                {LEYENDA.map((e) => (
                  <li key={e}>
                    <ChipReserva estado={e} />
                  </li>
                ))}
              </ul>
            )}
          </div>

          {cargando ? (
            <CalendarioSkeleton />
          ) : (
            <>
              {reservas.length === 0 && (
                <div className="rv-vacio-cal">
                  <Icon name="calendario" />
                  <p>No hay reservas del {rango}. {lista ? 'Toca una habitación libre para crear una.' : 'Toca un día libre de una habitación para crear una.'}</p>
                </div>
              )}
              {lista ? (
                <DiaLista
                  dias={dias}
                  hoy={hoy}
                  dia={dia}
                  onDia={setDia}
                  cuartos={cuartos}
                  reservas={reservas}
                  pulsos={pulsos}
                  ahora={ahora}
                  onVacia={alCrearVacia}
                  onAbrir={(id) => setAbierta({ id })}
                />
              ) : (
                <Linea dias={dias} hoy={hoy} cuartos={cuartos} reservas={reservas} pulsos={pulsos} ahora={ahora} alta={alta} dir={dir} onVacia={alCrearVacia} onAbrir={(id) => setAbierta({ id })} />
              )}
              {!(modo === 'dia' && ancho !== 'movil') && (
                <p className="rv-ayuda rv-pie">Cada barra empieza a la tarde de la entrada y termina a la mañana de la salida.</p>
              )}
            </>
          )}
        </>
      )}

      {nueva && (
        <HojaNueva
          inicio={nueva}
          cuartos={cuartos}
          reservas={reservas}
          onCerrar={() => setNueva(null)}
          onAbrir={(id, pagar) => {
            setNueva(null);
            setAbierta({ id, pagar });
          }}
        />
      )}
      {abierta && <HojaReserva id={abierta.id} pagar={abierta.pagar} abrir={abierta.abrir} cuartos={cuartos} reservas={reservas} parchar={parchar} refrescar={() => Promise.all([refrescar(), cobrar.refrescar()]).then(() => undefined)} onCerrar={() => setAbierta(null)} />}
    </section>
  );
}

function CalendarioSkeleton() {
  return (
    <div className="pila" aria-busy="true" aria-label="Cargando el calendario">
      <Skeleton h="3.5rem" />
      {[0, 1, 2, 3, 4, 5].map((i) => (
        <Skeleton key={i} h="3.25rem" />
      ))}
    </div>
  );
}
