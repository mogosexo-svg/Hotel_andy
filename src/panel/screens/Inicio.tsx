import { useCallback, useEffect, useMemo, useState } from 'react';
import { supabase } from '../../lib/supabase';
import type { Database } from '../../lib/database.types';
import { usePerfil } from '../data/sesion';
import { useCuartos } from '../data/cuartos';
import { hoyEC, saludo } from '../lib/format';
import { nombreTurno } from './caja/logica';
import { nivelStock } from '../lib/stock';
import type { Pagina } from '../nav';
import { Aviso, BarraStock, Boton, ErrorCarga, Skeleton } from '../ui/kit';
import { paginasDe } from '../nav';
import { pedirPestanaReservas } from '../data/reservas';
import { TARJETAS_INICIO, frasesResumen, tarjetasInicio, type TarjetaId } from '../lib/inicio';
import { TarjetaFoto } from '../ui/TarjetaFoto';
import { Ayuda, Para } from '../ui/Ayuda';
import type { IconoNombre } from '../ui/Icon';
import { pedirAccionInsumos } from '../data/insumos';
import { pedirVistaCuartos } from '../data/ocupadas';
import { Icon } from '../ui/Icon';
import { GraficoOcupacion, GraficoCanales } from './graficos';
import { HojaCuarto } from './HojaCuarto';
import { cargarTemporadas } from '../data/config';
import { Fichas, MedidorOcupacion, TarjetaHoy, TarjetaIngresos, TarjetaPisos, type DiaIngreso, type Ficha } from './inicio/Widgets';

interface Movimiento {
  reserva_id: string;
  codigo: string;
  habitacion: string;
  huesped: string | null;
  personas?: number;
  estado: string;
}
interface Insumo {
  producto_id: string;
  nombre: string;
  stock: number | null;
  minimo: number | null;
  unidad: string;
}
export interface Resumen {
  cuartos: number;
  ocupados: number;
  ocupacion_pct: number;
  por_limpiar: number;
  limpiando: number;
  en_arreglo: number;
  llegadas_hoy: Movimiento[];
  salidas_hoy: Movimiento[];
  insumos_bajos: Insumo[];
  /** null para quien no es la dueña: el dinero es solo suyo (lo decide el servidor). */
  dinero_mes_centavos: number | null;
}
export type FilaIngreso = Database['public']['Functions']['ocupacion_ingresos']['Returns'][number];

export function Inicio({ ir, porRevisar, cierre }: { ir: (p: Pagina) => void; porRevisar: number; cierre: string | null }) {
  const { hotelId, nombre, rol } = usePerfil();
  const { tick } = useCuartos();
  const [resumen, setResumen] = useState<Resumen | null>(null);
  const [serie, setSerie] = useState<FilaIngreso[] | null>(null);
  const [temporada, setTemporada] = useState<string | null>(null);
  const [error, setError] = useState(false);

  const cargar = useCallback(async () => {
    const [r, s] = await Promise.all([
      supabase.rpc('resumen_inicio', { p_hotel: hotelId }),
      // Ingresos: solo la dueña (el servidor lo niega a los demás).
      rol === 'duena' ? supabase.rpc('ocupacion_ingresos', { p_hotel: hotelId, p_dias: 30 }) : Promise.resolve({ data: [], error: null }),
    ]);
    if (r.error || s.error) return setError(true);
    setError(false);
    setResumen(r.data as unknown as Resumen);
    setSerie(s.data ?? []);
  }, [hotelId, rol]);

  useEffect(() => {
    void cargar().catch(() => setError(true));
  }, [cargar, tick]);

  // La temporada de hoy es un dato de apoyo: si no se puede leer, la tarjeta simplemente no la muestra.
  useEffect(() => {
    const hoy = hoyEC();
    cargarTemporadas(hotelId)
      .then((ts) => {
        const t = ts.find((x) => !x.esBase && x.rangos.some((r) => r.desde <= hoy && hoy <= r.hasta)) ?? ts.find((x) => x.esBase);
        setTemporada(t?.nombre ?? null);
      })
      .catch(() => setTemporada(null));
  }, [hotelId]);

  const hoy = hoyEC();
  const primer = nombre.split(' ')[0];

  const paginas = paginasDe(rol).map((p) => p.id);
  const tocar = (t: (typeof TARJETAS_INICIO)[number]) => {
    if (t.id === 'vender') pedirAccionInsumos('venta');
    else if (t.id === 'reserva') pedirPestanaReservas('nueva');
    else if (t.id === 'cobrar') pedirPestanaReservas('cobrar');
    ir(t.pagina);
  };
  const nota = (id: TarjetaId): string | undefined => {
    if (!resumen) return undefined;
    if (id === 'limpieza' && resumen.por_limpiar) return `${resumen.por_limpiar} por limpiar`;
    if (id === 'insumos' && resumen.insumos_bajos.length) return `${resumen.insumos_bajos.length} se ${resumen.insumos_bajos.length === 1 ? 'está' : 'están'} acabando`;
    if (id === 'caja' && cierre) return `Toca el de ${nombreTurno(cierre)}`;
    if (id === 'habitaciones') return `${resumen.ocupados} ${resumen.ocupados === 1 ? 'ocupada' : 'ocupadas'}`;
    return undefined;
  };

  return (
    <section className="pantalla pantalla--inicio">
      <header className="pantalla__cab">
        <div>
          <p className="inicio-saludo">
            {saludo()}, {primer}
          </p>
          <h1>¿Qué quieres hacer?</h1>
          <Para pagina="inicio" />
        </div>
        <Ayuda pagina="inicio" titulo="Inicio" />
      </header>

      {resumen && (
        <ul className="frases" aria-label="El hotel hoy">
          {frasesResumen({ llegan: resumen.llegadas_hoy.length, salen: resumen.salidas_hoy.length, ocupadas: resumen.ocupados, porLimpiar: resumen.por_limpiar }).map((f) => (
            <li key={f.id} className={`frase frase--${f.id}`}>
              <span className="frase__ico">
                <Icon name={ICONO_FRASE[f.id] ?? 'inicio'} />
              </span>
              <span>
                {f.antes}
                <b>{f.n}</b>
                {f.despues}
              </span>
            </li>
          ))}
        </ul>
      )}

      <nav className="acciones-foto" aria-label="¿Qué quieres hacer?">
        {tarjetasInicio(paginas).map((t) => (
          <TarjetaFoto key={t.id} foto={t.foto} icono={t.icono} texto={t.texto} nota={nota(t.id)} onClick={() => tocar(t)} />
        ))}
      </nav>

      <h2 className="inicio-sub">Cómo está el hotel</h2>
      {error ? (
        <ErrorCarga onReintentar={() => void cargar()} />
      ) : !resumen || !serie ? (
        <InicioSkeleton />
      ) : (
        <InicioDatos r={resumen} serie={serie} ir={ir} hoy={hoy} temporada={temporada} porRevisar={porRevisar} cierre={cierre} />
      )}
    </section>
  );
}

const ICONO_FRASE: Record<string, IconoNombre> = { llegan: 'llega', salen: 'sale', ocupadas: 'ocupado', limpiar: 'por_limpiar' };

function InicioDatos({ r, serie, ir, hoy, temporada, porRevisar, cierre }: { r: Resumen; serie: FilaIngreso[]; ir: (p: Pagina) => void; hoy: string; temporada: string | null; porRevisar: number; cierre: string | null }) {
  const { cuartos, cuartoAbierto, abrirCuarto } = useCuartos();
  const libres = Math.max(0, r.cuartos - r.ocupados - r.por_limpiar - r.limpiando - r.en_arreglo);
  const hayDatos = useMemo(() => serie.some((f) => f.cuartos_ocupados > 0 || f.ingresos_centavos > 0), [serie]);
  const dias = useMemo<DiaIngreso[]>(() => {
    const m = new Map<string, number>();
    serie.forEach((f) => m.set(f.dia, (m.get(f.dia) ?? 0) + f.ingresos_centavos));
    return [...m.entries()].sort((a, b) => a[0].localeCompare(b[0])).map(([dia, centavos]) => ({ dia, centavos }));
  }, [serie]);
  const fichas: Ficha[] = [
    { id: 'limpiar', icono: 'por_limpiar', clase: 'e-por_limpiar', titulo: 'Por limpiar', n: r.por_limpiar, sub: r.por_limpiar === 1 ? 'habitación esperando' : 'habitaciones esperando', pagina: 'limpieza' },
    { id: 'limpiando', icono: 'limpiando', clase: 'e-limpiando', titulo: 'Limpiando', n: r.limpiando, sub: r.limpiando === 1 ? 'habitación ahora' : 'habitaciones ahora', pagina: 'limpieza' },
    { id: 'arreglo', icono: 'mantenimiento', clase: 'e-mantenimiento', titulo: 'En arreglo', n: r.en_arreglo, sub: r.en_arreglo === 1 ? 'habitación fuera de servicio' : 'habitaciones fuera de servicio', pagina: 'cuartos' },
    { id: 'stock', icono: 'inventario', clase: 'e-stock', titulo: 'Se está acabando', n: r.insumos_bajos.length, sub: r.insumos_bajos.length === 1 ? 'insumo por reponer' : 'insumos por reponer', pagina: 'inventario' },
  ];
  const abierto = cuartos.find((c) => c.id === cuartoAbierto) ?? null;
  const [masNumeros, setMasNumeros] = useState(false);

  return (
    <>
    <div className="inicio bento">
      {cierre && (
        <button type="button" className="card b-card b-comp" onClick={() => ir('caja')}>
          <span className="b-burbuja">
            <Icon name="caja" />
          </span>
          <span className="b-comp__txt">
            <b>Toca el cierre de {nombreTurno(cierre)}</b>
            <small>Cuenta el efectivo y manda el resumen por WhatsApp</small>
          </span>
          <Icon name="siguiente" size="sm" />
        </button>
      )}
      {porRevisar > 0 && (
        <button type="button" className="card b-card b-comp" onClick={() => ir('comprobantes')}>
          <span className="b-burbuja">
            <Icon name="factura" />
          </span>
          <span className="b-comp__txt">
            <b>{porRevisar === 1 ? '1 comprobante por revisar' : `${porRevisar} comprobantes por revisar`}</b>
            <small>Fotos de anticipos que mandaron por WhatsApp</small>
          </span>
          <Icon name="siguiente" size="sm" />
        </button>
      )}
      <button type="button" className="card b-card b-comp" onClick={() => { pedirVistaCuartos('ocupadas'); ir('cuartos'); }}>
        <span className="b-burbuja">
          <Icon name="ocupado" />
        </span>
        <span className="b-comp__txt">
          <b>Ocupadas ahora: {r.ocupados}</b>
          <small>{r.ocupados === 0 ? 'Ninguna por ahora' : 'Quién está y cuánto falta por cobrar'}</small>
        </span>
        <Icon name="siguiente" size="sm" />
      </button>
      <TarjetaHoy hoy={hoy} llegadas={r.llegadas_hoy.length} salidas={r.salidas_hoy.length} temporada={temporada} ir={ir} />
      <TarjetaPisos cuartos={cuartos} abrirCuarto={abrirCuarto} ir={ir} />
      <MedidorOcupacion pct={r.ocupacion_pct} ocupados={r.ocupados} total={r.cuartos} libres={libres} />
      <Fichas fichas={fichas} ir={ir} />
      {r.dinero_mes_centavos != null && <TarjetaIngresos dias={dias} dineroMes={r.dinero_mes_centavos} />}

      <div className="card b-card b-mov">
        <div className="mov">
          <Lista titulo="Llegan hoy" icono="llega" items={r.llegadas_hoy} vacio="Nadie llega hoy" />
          <Lista titulo="Salen hoy" icono="sale" items={r.salidas_hoy} vacio="Nadie sale hoy" />
        </div>
      </div>

      <button type="button" className="card b-card tarjeta tarjeta--insumos b-insumos" onClick={() => ir('inventario')}>
        <span className="card__titulo">Se está acabando</span>
        {r.insumos_bajos.length === 0 ? (
          <span className="tarjeta__ok">
            <Icon name="libre" /> Los insumos están bien
          </span>
        ) : (
          <ul className="bajos">
            {r.insumos_bajos.slice(0, 4).map((p) => {
              const n = nivelStock(p.stock, p.minimo, p.unidad);
              return (
                <li key={p.producto_id}>
                  <span className="bajos__fila">
                    <b>{p.nombre}</b>
                    <span className={`insumo__frase n-${n.nivel}`}>{n.frase}</span>
                  </span>
                  <BarraStock nivel={n.nivel} pct={n.pct} />
                </li>
              );
            })}
          </ul>
        )}
        <span className="card__pie">
          {r.insumos_bajos.length > 4 ? `Ver los ${r.insumos_bajos.length}` : 'Ver los insumos'} <Icon name="siguiente" size="sm" />
        </span>
      </button>

      {r.dinero_mes_centavos == null ? null : !masNumeros ? (
        <div className="b-masnum">
          <Boton variante="quiet" icono="tendencia" onClick={() => setMasNumeros(true)}>
            Ver más números del mes
          </Boton>
        </div>
      ) : (
        <>
      <div className="card b-card tarjeta tarjeta--grafico b-ocup">
        <h2 className="card__titulo">Habitaciones ocupadas por día</h2>
        <p className="grafico__sub">Últimos 30 días</p>
        {hayDatos ? (
          <GraficoOcupacion serie={serie} />
        ) : (
          <Aviso icono="cuartos" titulo="Aún no hay estadías en estos días" texto="Cuando haya reservas con check-in, aquí verás cómo se fue llenando el hotel." accion={{ texto: 'Ver las habitaciones', onClick: () => ir('cuartos') }} />
        )}
      </div>

      <div className="card b-card tarjeta tarjeta--grafico tarjeta--canales b-canales">
        <h2 className="card__titulo">Ingresos por canal</h2>
        <p className="grafico__sub">Últimos 30 días</p>
        {hayDatos ? <GraficoCanales serie={serie} /> : <p className="tarjeta__linea">Todavía no hay ingresos que mostrar.</p>}
      </div>
        </>
      )}
    </div>
    {abierto && <HojaCuarto cuarto={abierto} onCerrar={() => abrirCuarto(null)} />}
    </>
  );
}

function Lista({ titulo, icono, items, vacio }: { titulo: string; icono: 'llega' | 'sale'; items: Movimiento[]; vacio: string }) {
  return (
    <div className="mov__col">
      <h2 className="mov__titulo">
        <Icon name={icono} size="sm" />
        {titulo}
        <span className="mov__n">{items.length}</span>
      </h2>
      {items.length === 0 ? (
        <p className="mov__vacio">{vacio}</p>
      ) : (
        <ul>
          {items.map((m) => (
            <li key={m.reserva_id}>
              <span className="mov__cuarto">{m.habitacion}</span>
              <span className="mov__quien">{m.huesped ?? 'Sin nombre'}</span>
              {m.personas != null && <span className="mov__pers">{m.personas} pers.</span>}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function InicioSkeleton() {
  return (
    <div className="inicio bento" aria-busy="true" aria-label="Cargando el resumen">
      <Skeleton h="13rem" r="22px" />
      <Skeleton h="28rem" r="22px" />
      <Skeleton h="15rem" r="22px" />
      <Skeleton h="15rem" r="22px" />
      <Skeleton h="15rem" r="22px" />
    </div>
  );
}
