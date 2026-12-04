import { useCallback, useEffect, useState, type FormEvent } from 'react';
import '../../styles/caja.css';
import '../../styles/insumos.css';
import '../../styles/admin.css';
import { usePerfil } from '../../data/sesion';
import { emailDeSesion, useResumenAdmin, verificarContrasena, type ResumenAdmin } from '../../data/admin';
import { cargarReporteCierre, useCuadre, type ReporteVista } from '../../data/caja';
import { pedirPestanaReservas } from '../../data/reservas';
import { dinero, fechaCorta, hoyEC } from '../../lib/format';
import type { Pagina } from '../../nav';
import { Ayuda, Para } from '../../ui/Ayuda';
import { Icon, type IconoNombre } from '../../ui/Icon';
import { Boton, ErrorCarga, Skeleton } from '../../ui/kit';
import { CuadreDia } from '../insumos/Cuadre';
import { ChipDif } from '../caja/ChipDif';
import { nombreTurno } from '../caja/logica';
import { HojaReporte } from '../caja/Reporte';
import { GraficoDinero } from './GraficoDinero';
import { desbloqueoVigente, errorRango, fraseDiferencias, MINUTOS_DESBLOQUEO, PERIODOS, rangoPeriodo, type Periodo } from './logica';

// El desbloqueo vive solo en memoria: recargar la página o cerrar la pestaña lo borra.
let actividad: { userId: string; t: number } | null = null;
const vigente = (userId: string) => actividad?.userId === userId && desbloqueoVigente(actividad.t, Date.now());
const tocar = (userId: string) => void (actividad = { userId, t: Date.now() });

export function Admin({ ir }: { ir: (p: Pagina) => void }) {
  const { userId } = usePerfil();
  const [abierto, setAbierto] = useState(() => vigente(userId));
  const bloquear = useCallback(() => {
    actividad = null;
    setAbierto(false);
  }, []);

  if (!abierto)
    return (
      <Candado
        onAbrir={() => {
          tocar(userId);
          setAbierto(true);
        }}
      />
    );
  return <Contenido userId={userId} ir={ir} onBloquear={bloquear} />;
}

function Candado({ onAbrir }: { onAbrir: () => void }) {
  const [clave, setClave] = useState('');
  const [msg, setMsg] = useState<string | null>(null);
  const [revisando, setRevisando] = useState(false);

  const enviar = async (e: FormEvent) => {
    e.preventDefault();
    if (!clave || revisando) return;
    setRevisando(true);
    setMsg(null);
    const email = await emailDeSesion();
    const r = email ? await verificarContrasena(email, clave) : 'red';
    setClave('');
    setRevisando(false);
    if (r === 'ok') return onAbrir();
    setMsg(r === 'mal' ? 'Esa contraseña no es correcta' : 'No pudimos revisarla. Mira tu señal e intenta otra vez.');
  };

  return (
    <section className="pantalla pantalla--admin">
      <form className="card adm-candado" onSubmit={(e) => void enviar(e)}>
        <span className="adm-candado__ico" aria-hidden="true">
          <Icon name="candado" size="lg" />
        </span>
        <h1>Administración</h1>
        <p>Para ver el dinero, escribe tu contraseña otra vez</p>
        <label className="adm-candado__campo">
          <span>Tu contraseña</span>
          <input type="password" autoComplete="current-password" value={clave} onChange={(e) => setClave(e.target.value)} aria-invalid={msg ? true : undefined} aria-describedby={msg ? 'adm-error' : undefined} autoFocus />
        </label>
        {msg && (
          <p className="adm-candado__error" id="adm-error" role="alert">
            <Icon name="alerta" size="sm" /> {msg}
          </p>
        )}
        <Boton type="submit" huge block icono="candado" cargando={revisando} disabled={!clave}>
          Abrir
        </Boton>
      </form>
    </section>
  );
}

function Contenido({ userId, ir, onBloquear }: { userId: string; ir: (p: Pagina) => void; onBloquear: () => void }) {
  const { hotelId } = usePerfil();
  const hoy = hoyEC();
  const [periodo, setPeriodo] = useState<Periodo>('mes');
  const [desde, setDesde] = useState(hoy.slice(0, 8) + '01');
  const [hasta, setHasta] = useState(hoy);
  const [reporte, setReporte] = useState<{ titulo: string; cargar: () => Promise<ReporteVista> } | null>(null);
  const cuadre = useCuadre();

  // Cualquier toque cuenta como actividad; sin toques, a los 10 minutos se bloquea sola.
  useEffect(() => {
    const marca = () => tocar(userId);
    const revisar = () => !vigente(userId) && onBloquear();
    const eventos = ['pointerdown', 'keydown', 'scroll'] as const;
    eventos.forEach((e) => document.addEventListener(e, marca, { passive: true, capture: true }));
    document.addEventListener('visibilitychange', revisar);
    const t = window.setInterval(revisar, 15_000);
    return () => {
      eventos.forEach((e) => document.removeEventListener(e, marca, { capture: true }));
      document.removeEventListener('visibilitychange', revisar);
      window.clearInterval(t);
    };
  }, [userId, onBloquear]);

  const errFechas = periodo === 'fechas' ? errorRango(desde, hasta) : null;
  const rango = periodo === 'fechas' ? (errFechas ? null : { desde, hasta }) : rangoPeriodo(periodo, hoy);
  const { datos, error, recargar } = useResumenAdmin(rango);

  return (
    <section className="pantalla pantalla--admin">
      <header className="pantalla__cab adm-cab">
        <div>
          <h1>Administración</h1>
          <Para pagina="admin" />
          <p className="pantalla__sub">Se cierra sola si no tocas nada por {MINUTOS_DESBLOQUEO} minutos.</p>
        </div>
        <div className="adm-cab__acc">
          <Boton variante="ghost" icono="candado" onClick={onBloquear}>
            Bloquear ahora
          </Boton>
          <Ayuda pagina="admin" titulo="Administración" />
        </div>
      </header>

      <div className="adm-periodo" role="group" aria-label="Período">
        {PERIODOS.map((p) => (
          <button key={p.id} type="button" className="adm-chip" aria-pressed={periodo === p.id} onClick={() => setPeriodo(p.id)}>
            {p.texto}
          </button>
        ))}
      </div>
      {periodo === 'fechas' && (
        <div className="adm-fechas">
          <label>
            <span>Desde</span>
            <input type="date" value={desde} max={hoy} onChange={(e) => setDesde(e.target.value)} />
          </label>
          <label>
            <span>Hasta</span>
            <input type="date" value={hasta} max={hoy} onChange={(e) => setHasta(e.target.value)} />
          </label>
          {errFechas && (
            <p className="adm-fechas__error" role="alert">
              <Icon name="alerta" size="sm" /> {errFechas}
            </p>
          )}
        </div>
      )}
      {rango && <p className="adm-rango">{rango.desde === rango.hasta ? fechaCorta(rango.desde) : `${fechaCorta(rango.desde)} al ${fechaCorta(rango.hasta)}`}</p>}

      {error ? (
        <ErrorCarga onReintentar={recargar} texto={error} />
      ) : !datos ? (
        rango && (
          <div className="adm-cifras" aria-busy="true" aria-label="Cargando">
            {[0, 1, 2, 3].map((i) => (
              <Skeleton key={i} h="9rem" r="22px" />
            ))}
          </div>
        )
      ) : (
        <Resumen d={datos} ir={ir} onReporte={(titulo, id) => setReporte({ titulo, cargar: () => cargarReporteCierre(hotelId, id) })} />
      )}

      <div className="card adm-bloque">
        <h2 className="caja-titulo">Ventas y ganancia de un día</h2>
        <CuadreDia cuadre={cuadre} />
      </div>

      {reporte && <HojaReporte titulo={reporte.titulo} cargar={reporte.cargar} onCerrar={() => setReporte(null)} />}
    </section>
  );
}

function Cifra({ icono, titulo, valor, children }: { icono: IconoNombre; titulo: string; valor: string; children?: React.ReactNode }) {
  return (
    <article className="card adm-cifra">
      <h2>
        <Icon name={icono} /> {titulo}
      </h2>
      <p className="adm-cifra__num">{valor}</p>
      {children}
    </article>
  );
}

const MEDIO_FILA: { medio: 'efectivo' | 'transferencia' | 'tarjeta'; palabra: string; icono: IconoNombre }[] = [
  { medio: 'efectivo', palabra: 'Efectivo', icono: 'dinero' },
  { medio: 'transferencia', palabra: 'Transferencia', icono: 'transferencia' },
  { medio: 'tarjeta', palabra: 'Tarjeta', icono: 'tarjeta' },
];

function Resumen({ d, ir, onReporte }: { d: ResumenAdmin; ir: (p: Pagina) => void; onReporte: (titulo: string, id: string) => void }) {
  const porMedio = (m: string) => d.ingresos.por_medio.find((x) => x.medio === m)?.total ?? 0;
  const debe = d.por_cobrar.reservas;
  return (
    <>
      <div className="adm-cifras">
        <Cifra icono="dinero" titulo="Entró" valor={dinero(d.ingresos.total, true)}>
          <ul className="adm-medios">
            {MEDIO_FILA.map((m) => (
              <li key={m.medio}>
                <Icon name={m.icono} size="sm" /> {m.palabra} <b>{dinero(porMedio(m.medio), true)}</b>
              </li>
            ))}
          </ul>
        </Cifra>
        <Cifra icono="tendencia" titulo="Ganancia en ventas" valor={dinero(d.ventas.ganancia, true)}>
          <p className="adm-cifra__nota">
            Vendiste {dinero(d.ventas.total, true)}, te costó {dinero(d.ventas.costo, true)}
          </p>
        </Cifra>
        <Cifra icono="factura" titulo="Te deben" valor={dinero(d.por_cobrar.centavos, true)}>
          <p className="adm-cifra__nota">
            {debe === 0 ? 'Nadie debe nada hoy' : `${debe} ${debe === 1 ? 'reserva con saldo' : 'reservas con saldo'} (al día de hoy)`}
          </p>
          {debe > 0 && (
            <Boton
              variante="quiet"
              icono="siguiente"
              onClick={() => {
                pedirPestanaReservas('cobrar');
                ir('reservas');
              }}
            >
              Ver quién debe
            </Boton>
          )}
        </Cifra>
        <Cifra icono="cuartos" titulo="Ocupación promedio" valor={`${String(d.ocupacion_promedio_pct).replace('.', ',')} %`}>
          <p className="adm-cifra__nota">de las habitaciones, en estos días</p>
        </Cifra>
      </div>

      <div className="adm-dos">
        <div className="card adm-bloque">
          <h2 className="caja-titulo">Dinero por día</h2>
          {d.ingresos.total === 0 ? <p className="caja-vacio">En estos días no entró dinero.</p> : <GraficoDinero dias={d.por_dia} />}
        </div>

        <div className="card adm-bloque">
          <h2 className="caja-titulo">Cierres de caja</h2>
          <p className={`adm-dif ${d.diferencias.cierres_con_diferencia ? 'adm-dif--hay' : ''}`}>{fraseDiferencias(d.diferencias, d.cierres.length)}</p>
          {d.cierres.length > 0 && (
            <ul className="caja-hist">
              {[...d.cierres].reverse().map((c) => (
                <li key={c.id}>
                  <button type="button" className="card caja-fila" onClick={() => onReporte(`Cierre de ${nombreTurno(c.turno)} · ${fechaCorta(c.fecha)}`, c.id)}>
                    <span className="caja-fila__quien">
                      <b>
                        Cierre de {nombreTurno(c.turno)} · {c.fecha === hoyEC() ? 'hoy' : fechaCorta(c.fecha)}
                      </b>
                      <small>{c.cerrado_por_nombre ? `Cerró ${c.cerrado_por_nombre}` : 'Cierre guardado'}</small>
                    </span>
                    <span className="caja-fila__monto">{dinero(c.total, true)}</span>
                    <ChipDif dif={c.diferencia ?? 0} />
                    <Icon name="siguiente" size="sm" />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </>
  );
}
