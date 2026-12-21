import { useMemo, useState } from 'react';
import { Ayuda } from '../ui/Ayuda';
import { useCuartos, type Cuarto } from '../data/cuartos';
import { usePerfil } from '../data/sesion';
import { ESTADOS, type Estado } from '../lib/estados';
import { fechaCorta, hoyEC } from '../lib/format';
import { Aviso, ChipEstado, ErrorCarga, Skeleton } from '../ui/kit';
import { Icon } from '../ui/Icon';
import { HojaCuarto } from './HojaCuarto';
import { ListaOcupadas } from './ocupadas/ListaOcupadas';
import { tomarVistaCuartos } from '../data/ocupadas';

// "Ocupado" no va aquí: tiene su propia vista, Ocupadas.
const ORDEN: Estado[] = ['libre', 'por_limpiar', 'limpiando', 'mantenimiento'];

export function Mapa() {
  const { cuartos, cargando, error, recargar, cuartoAbierto, abrirCuarto, pulsos, enCurso, llegaHoy } = useCuartos();
  const { hotel } = usePerfil();
  const [filtro, setFiltro] = useState<Estado | null>(null);
  const [vista, setVista] = useState<'pisos' | 'ocupadas'>(() => tomarVistaCuartos() ?? 'pisos');

  const cuenta = useMemo(() => {
    const c: Record<Estado, number> = { libre: 0, ocupado: 0, por_limpiar: 0, limpiando: 0, mantenimiento: 0 };
    cuartos.forEach((x) => c[x.estado]++);
    return c;
  }, [cuartos]);

  const pisos = useMemo(() => {
    const m = new Map<number, Cuarto[]>();
    cuartos.forEach((c) => m.set(c.piso, [...(m.get(c.piso) ?? []), c]));
    return [...m.entries()].sort((a, b) => b[0] - a[0]);
  }, [cuartos]);

  const abierto = cuartos.find((c) => c.id === cuartoAbierto) ?? null;
  const hoy = hoyEC();

  return (
    <section className="pantalla">
      <header className="pantalla__cab">
        <div>
          <h1>Habitaciones</h1>
          <p className="pantalla__sub">{fechaCorta(hoy)}</p>
        </div>
        <Ayuda pagina="cuartos" titulo="Habitaciones" />
      </header>

      {error ? (
        <ErrorCarga onReintentar={recargar} />
      ) : cargando ? (
        <MapaSkeleton />
      ) : cuartos.length === 0 ? (
        <Aviso icono="cuartos" titulo="Todavía no hay habitaciones cargadas" texto="Cuando la dueña las agregue, aparecerán aquí por piso." />
      ) : (
        <>
          <div className="filtros" role="group" aria-label="Cómo ver las habitaciones">
            <button type="button" className="filtro" aria-pressed={vista === 'pisos'} onClick={() => setVista('pisos')}>
              <Icon name="cuartos" size="sm" /> Por piso
            </button>
            <button type="button" className="filtro" aria-pressed={vista === 'ocupadas'} onClick={() => setVista('ocupadas')}>
              <Icon name="ocupado" size="sm" /> Ocupadas
              <span className="filtro__n">{cuenta.ocupado}</span>
            </button>
          </div>

          {vista === 'ocupadas' ? (
            <ListaOcupadas onVerPisos={() => setVista('pisos')} />
          ) : (
            <>
          <div className="filtros filtros--scroll" role="group" aria-label="Filtrar por estado">
            {ORDEN.map((e) => (
              <button
                key={e}
                type="button"
                className={`filtro filtro--estado e-${e}`}
                aria-pressed={filtro === e}
                onClick={() => setFiltro(filtro === e ? null : e)}
              >
                <Icon name={e} size="sm" />
                {ESTADOS[e].palabra}
                <span className="filtro__n">{cuenta[e]}</span>
              </button>
            ))}
          </div>

          <div className="edificio" role="list" aria-label="Habitaciones por piso">
            <div className="edificio__techo" aria-hidden="true" />
            {pisos.map(([piso, lista]) => (
              <section key={piso} className="piso" role="listitem" aria-label={`Piso ${piso}`}>
                <h2 className="piso__nombre">
                  <span>Piso</span>
                  <b>{piso}</b>
                </h2>
                <ul className="piso__cuartos">
                  {lista.map((c, j) => {
                    const r = enCurso.get(c.id);
                    const l = llegaHoy.get(c.id);
                    return (
                      <li key={c.id} style={{ ['--j' as string]: j }}>
                        <button
                          type="button"
                          className={`cuarto e-${c.estado} ${pulsos.has(c.id) ? 'is-pulso' : ''} ${filtro && filtro !== c.estado ? 'is-tenue' : ''}`}
                          onClick={() => abrirCuarto(c.id)}
                          aria-label={`Habitación ${c.numero}, ${c.tipo}, ${ESTADOS[c.estado].palabra}`}
                        >
                          <span className="cuarto__num">{c.numero}</span>
                          <span className="cuarto__tipo">{c.tipo}</span>
                          <ChipEstado estado={c.estado} />
                          {c.estado === 'ocupado' && r && (
                            <span className="cuarto__huesped">
                              {r.huesped ?? 'Huésped'}
                              <small>
                                Sale {r.salida === hoy ? 'hoy' : fechaCorta(r.salida)} {hotel.checkOut?.slice(0, 5)}
                              </small>
                            </span>
                          )}
                          {c.estado === 'libre' && l && (
                            <span className="cuarto__huesped">
                              <small>Llega hoy · {l.huesped ?? 'Reservado'}</small>
                            </span>
                          )}
                          <span className="cuarto__pulso" aria-hidden="true" />
                          {/* Al cambiar de estado, el color nuevo se extiende desde el punto de la esquina */}
                          {pulsos.has(c.id) && <span className="cuarto__ola" aria-hidden="true" />}
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </section>
            ))}
            <div className="edificio__base" aria-hidden="true" />
          </div>
            </>
          )}
        </>
      )}

      {abierto && <HojaCuarto cuarto={abierto} onCerrar={() => abrirCuarto(null)} />}
    </section>
  );
}

function MapaSkeleton() {
  return (
    <div aria-busy="true" aria-label="Cargando habitaciones" className="edificio">
      {[5, 4, 3, 2, 1].map((p) => (
        <div key={p} className="piso">
          <Skeleton h="2.5rem" w="3rem" />
          <div className="piso__cuartos">
            {Array.from({ length: p === 1 ? 5 : 4 }).map((_, i) => (
              <Skeleton key={i} h="7.5rem" r="14px" />
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}
