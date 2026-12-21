import { useState } from 'react';
import '../../styles/caja.css';
import '../../styles/insumos.css';
import '../../styles/admin.css';
import { usePerfil } from '../../data/sesion';
import { useResumenAdmin, type ResumenAdmin } from '../../data/admin';
import { useGastosResumen, type GastosResumen } from '../../data/gastos';
import { cargarReporteCierre, useCuadre, type ReporteVista } from '../../data/caja';
import { pedirPestanaReservas } from '../../data/reservas';
import { dinero, fechaCorta, hoyEC } from '../../lib/format';
import { resultadoVista } from '../gastos/logica';
import type { Pagina } from '../../nav';
import { Ayuda } from '../../ui/Ayuda';
import { Icon, type IconoNombre } from '../../ui/Icon';
import { Boton, ErrorCarga, Skeleton } from '../../ui/kit';
import { CuadreDia } from '../insumos/Cuadre';
import { ChipDif } from '../caja/ChipDif';
import { nombreTurno } from '../caja/logica';
import { HojaReporte } from '../caja/Reporte';
import { GraficoDinero } from './GraficoDinero';
import { CifraViva, DineroVivo } from '../caja/CifraViva';

/** 62.5 → "62,5 %" (redondeado a una décima mientras cuenta). */
const porcentaje = (n: number) => `${String(Math.round(n * 10) / 10).replace('.', ',')} %`;
import { fraseDiferencias } from './logica';
import { SelectorPeriodo, usePeriodo } from './Periodo';

export function Admin({ ir }: { ir: (p: Pagina) => void }) {
  const { hotelId, rol } = usePerfil();
  const per = usePeriodo();
  const { rango } = per;
  const [reporte, setReporte] = useState<{ titulo: string; cargar: () => Promise<ReporteVista> } | null>(null);
  const cuadre = useCuadre();
  // Finanzas (Aleida) ve solo dinero y gastos: sin cuadre por producto ni ocupación de cuartos (el servidor también se los niega).
  const soloDinero = rol === 'finanzas';

  const { datos, error, recargar } = useResumenAdmin(rango);
  const gastos = useGastosResumen(rango);

  return (
    <section className="pantalla pantalla--admin">
      <header className="pantalla__cab adm-cab">
        <div>
          <h1>Administración</h1>
        </div>
        <div className="adm-cab__acc">
          <Ayuda pagina="admin" titulo="Administración" />
        </div>
      </header>

      <SelectorPeriodo p={per} />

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
        <Resumen d={datos} g={gastos.datos} ir={ir} puedeCobrar={rol === 'duena'} verOcupacion={!soloDinero} onReporte={(titulo, id) => setReporte({ titulo, cargar: () => cargarReporteCierre(hotelId, id) })} />
      )}

      {!soloDinero && (
        <div className="card adm-bloque">
          <h2 className="caja-titulo">Ventas y ganancia de un día</h2>
          <CuadreDia cuadre={cuadre} />
        </div>
      )}

      {reporte && <HojaReporte titulo={reporte.titulo} cargar={reporte.cargar} onCerrar={() => setReporte(null)} />}
    </section>
  );
}

function Cifra({ icono, titulo, valor, children }: { icono: IconoNombre; titulo: string; valor: React.ReactNode; children?: React.ReactNode }) {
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

function TarjetaGastos({ g, ir }: { g: GastosResumen; ir: (p: Pagina) => void }) {
  const r = resultadoVista(g.resultado);
  return (
    <button type="button" className="card adm-gastos" onClick={() => ir('gastos')}>
      <span className="adm-gastos__ico" aria-hidden="true">
        <Icon name="dinero" />
      </span>
      <span className="adm-gastos__txt">
        <small>Gastos del período</small>
        <b>
          <DineroVivo centavos={r.gasto} conCentavos alAparecer />
        </b>
      </span>
      <span className={`adm-gastos__txt ${r.negativo ? 'adm-gastos--mal' : ''}`}>
        <small>
          {r.negativo && <Icon name="alerta" size="sm" />} {r.palabra}
        </small>
        <b>
          <DineroVivo centavos={r.monto} conCentavos alAparecer />
        </b>
      </span>
      <span className="adm-gastos__ver">
        Ver los gastos <Icon name="siguiente" size="sm" />
      </span>
    </button>
  );
}

function Resumen({
  d,
  g,
  ir,
  puedeCobrar,
  verOcupacion,
  onReporte,
}: {
  d: ResumenAdmin;
  g: GastosResumen | null;
  ir: (p: Pagina) => void;
  puedeCobrar: boolean;
  verOcupacion: boolean;
  onReporte: (titulo: string, id: string) => void;
}) {
  const porMedio = (m: string) => d.ingresos.por_medio.find((x) => x.medio === m)?.total ?? 0;
  const debe = d.por_cobrar.reservas;
  return (
    <>
      <div className={`adm-cifras ${verOcupacion ? '' : 'adm-cifras--tres'}`}>
        <Cifra icono="dinero" titulo="Entró" valor={<DineroVivo centavos={d.ingresos.total} conCentavos alAparecer />}>
          <ul className="adm-medios">
            {MEDIO_FILA.map((m) => (
              <li key={m.medio}>
                <Icon name={m.icono} size="sm" /> {m.palabra} <b>
                  <DineroVivo centavos={porMedio(m.medio)} conCentavos alAparecer />
                </b>
              </li>
            ))}
          </ul>
        </Cifra>
        <Cifra icono="tendencia" titulo="Ganancia en ventas" valor={<DineroVivo centavos={d.ventas.ganancia} conCentavos alAparecer />}>
          <p className="adm-cifra__nota">
            Vendiste {dinero(d.ventas.total, true)}, te costó {dinero(d.ventas.costo, true)}
          </p>
        </Cifra>
        <Cifra icono="factura" titulo="Te deben" valor={<DineroVivo centavos={d.por_cobrar.centavos} conCentavos alAparecer />}>
          <p className="adm-cifra__nota">
            {debe === 0 ? 'Nadie debe nada hoy' : `${debe} ${debe === 1 ? 'reserva con saldo' : 'reservas con saldo'} (al día de hoy)`}
          </p>
          {debe > 0 && puedeCobrar && (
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
        {verOcupacion && (
          <Cifra icono="cuartos" titulo="Ocupación promedio" valor={<CifraViva valor={d.ocupacion_promedio_pct} formato={porcentaje} alAparecer />}>
            <p className="adm-cifra__nota">de las habitaciones, en estos días</p>
          </Cifra>
        )}
      </div>

      {g && <TarjetaGastos g={g} ir={ir} />}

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
