import { useCallback, useState, type ReactNode } from 'react';
import { Ayuda, Para } from '../../ui/Ayuda';
import '../../styles/caja.css';
import '../../styles/insumos.css';
import { usePerfil } from '../../data/sesion';
import { cargarReporteCaja, cargarReporteCierre, cerrarCaja, pedirPermisoAvisos, permisoAvisos, type Cierre, type ReporteVista, type ResumenCaja, useCaja, useCuadre } from '../../data/caja';
import { CuadreDia } from '../insumos/Cuadre';
import { dinero, fechaCorta, hoyEC } from '../../lib/format';
import { Boton, ErrorCarga, Hoja, Skeleton } from '../../ui/kit';
import { Icon } from '../../ui/Icon';
import { useToast } from '../../ui/Toast';
import { Salidas } from './Salidas';
import { Asistente } from '../../ui/Asistente';
import { Exito } from '../../ui/Exito';
import { esUltimoPaso, pasoAnterior, siguientePaso } from '../../lib/pasos';
import { HojaReporte } from './Reporte';
import { montoEditable } from '../comprobantes/logica';
import { desdeTexto, enlaceWhatsApp, estadoDiferencia, nombreTurno, quienCerro, textoSiguiente, tituloTurno, trozosMensaje, type EstadoCaja } from './logica';

const CHIP: Record<EstadoCaja, { clase: string; icono: 'libre' | 'alerta' | 'mas' }> = {
  cuadra: { clase: 'e-libre', icono: 'libre' },
  faltan: { clase: 'e-ocupado', icono: 'alerta' },
  sobran: { clase: 'e-limpiando', icono: 'mas' },
};

/** Cuadra / Faltan / Sobran: siempre color + ícono + palabra. */
function ChipDif({ dif, grande }: { dif: number; grande?: boolean }) {
  const e = estadoDiferencia(dif);
  const c = CHIP[e.estado];
  return (
    <span className={`chip ${c.clase} ${grande ? 'caja-dif' : ''}`}>
      <Icon name={c.icono} />
      {e.texto}
    </span>
  );
}

function Burbuja({ mensaje }: { mensaje: string }) {
  return (
    <div className="caja-chat">
      <p className="caja-burbuja">
        {trozosMensaje(mensaje).map((x, i) => (x.b ? <strong key={i}>{x.t}</strong> : x.t))}
      </p>
    </div>
  );
}

function AccionesMensaje({ mensaje }: { mensaje: string }) {
  const toast = useToast();
  const copiar = async () => {
    try {
      await navigator.clipboard.writeText(mensaje);
      toast.avisar('Mensaje copiado');
    } catch {
      toast.error('No pudimos copiar. Mantén presionado el texto para copiarlo.');
    }
  };
  return (
    <div className="caja-acciones">
      <a className="btn btn--primary btn--block" href={enlaceWhatsApp(mensaje)} target="_blank" rel="noopener noreferrer">
        <Icon name="chat" size="sm" /> Enviar por WhatsApp
      </a>
      <Boton variante="quiet" block icono="copiar" onClick={() => void copiar()}>
        Copiar
      </Boton>
    </div>
  );
}

type PedirReporte = (titulo: string, cargar: () => Promise<ReporteVista>) => void;

/** Cifras del período abierto y sus movimientos (se ven antes y después del cierre). */
function Entrada({ resumen, titulo, sub, onReporte }: { resumen: ResumenCaja; titulo: string; sub: string; onReporte: () => void }) {
  return (
    <article className="card caja-resumen">
      <p className="caja-resumen__turno">{titulo}</p>
      <p className="caja-resumen__desde">{sub}</p>
      <dl className="caja-cifras">
        <div>
          <dt>Efectivo</dt>
          <dd>{dinero(resumen.efectivo_centavos)}</dd>
        </div>
        <div>
          <dt>Transferencias</dt>
          <dd>{dinero(resumen.transferencia_centavos)}</dd>
        </div>
        <div className="caja-cifras__tarjeta">
          <dt>Tarjeta</dt>
          <dd>{dinero(resumen.tarjeta_centavos)}</dd>
        </div>
        <div className="caja-cifras__total">
          <dt>Total</dt>
          <dd>{dinero(resumen.total_centavos)}</dd>
        </div>
      </dl>
      <details className="caja-movs">
        <summary>
          Ver movimientos ({resumen.movimientos.length})
          <Icon name="siguiente" size="sm" />
        </summary>
        {resumen.movimientos.length === 0 ? (
          <p className="caja-vacio">Todavía no ha entrado nada.</p>
        ) : (
          <ul>
            {resumen.movimientos.map((m, i) => (
              <li key={i}>
                <span className="caja-movs__hora">{m.hora}</span>
                <span className="caja-movs__txt">
                  {m.concepto}
                  <small>{m.medio === 'efectivo' ? 'Efectivo' : m.medio === 'tarjeta' ? 'Tarjeta' : 'Transferencia'}</small>
                </span>
                <b>{dinero(m.monto_centavos)}</b>
              </li>
            ))}
          </ul>
        )}
      </details>
      <Boton variante="quiet" block icono="factura" onClick={onReporte}>
        Ver reporte de ventas
      </Boton>
    </article>
  );
}

function TarjetaSalidas({ resumen, onSalidas }: { resumen: ResumenCaja; onSalidas: () => void }) {
  const [abierta, setAbierta] = useState(false);
  const n = resumen.salidas_registradas ?? 0;
  return (
    <>
      <article className="card caja-salidas">
        <h2 className="caja-salidas__titulo">Lo que salió en este turno</h2>
        <p className="caja-salidas__txt">{n === 0 ? 'Antes de cerrar, anota lo que se vendió y cuenta el inventario.' : `Anotaste ${n} ${n === 1 ? 'salida' : 'salidas'}.`}</p>
        <Boton variante={n === 0 ? 'primary' : 'quiet'} block icono={n === 0 ? 'inventario' : 'mas'} onClick={() => setAbierta(true)}>
          {n === 0 ? 'Ventas e inventario' : 'Anotar más'}
        </Boton>
      </article>
      {abierta && <Salidas onCerrar={() => setAbierta(false)} onGuardado={onSalidas} />}
    </>
  );
}

/** Caja de la noche ya cerrada: lo que sigue entrando va al próximo cierre. */
function Cerrada({ resumen, onSalidas, onReporte }: { resumen: ResumenCaja; onSalidas: () => void; onReporte: () => void }) {
  return (
    <>
      <div className="caja-cerrada" role="status">
        <span className="caja-cerrada__ico">
          <Icon name="libre" />
        </span>
        <p>
          <b>La caja de hoy quedó cerrada.</b> Puedes seguir anotando ventas e inventario.
        </p>
      </div>
      <Entrada resumen={resumen} titulo="Lo que va entrando" sub={`${textoSiguiente(resumen.siguiente)}.`} onReporte={onReporte} />
      <TarjetaSalidas resumen={resumen} onSalidas={onSalidas} />
    </>
  );
}

export function Caja() {
  const { hotelId, rol } = usePerfil();
  const { resumen, cierres, cargando, error, recargar, refrescar } = useCaja();
  const [hecho, setHecho] = useState<Cierre | null>(null);
  const [abierto, setAbierto] = useState<Cierre | null>(null);
  const [detalle, setDetalle] = useState(false);
  const [reporte, setReporte] = useState<{ titulo: string; cargar: () => Promise<ReporteVista> } | null>(null);
  const pedirReporte = useCallback<PedirReporte>((titulo, cargar) => setReporte({ titulo, cargar }), []);
  const cuadre = useCuadre();
  const [permiso, setPermiso] = useState(permisoAvisos);

  const sub = hecho
    ? 'Caja cerrada'
    : resumen?.cerrado
      ? 'Todo listo por hoy'
      : resumen
        ? tituloTurno(resumen.turno, resumen.hora)
        : 'Cuenta lo que entró y cierra la caja';

  let cuerpo: ReactNode;
  if (error && !resumen) cuerpo = <ErrorCarga onReintentar={recargar} />;
  else if (cargando || !resumen)
    cuerpo = (
      <div className="caja-col" aria-busy="true" aria-label="Cargando la caja">
        <Skeleton h="12rem" r="22px" />
        <Skeleton h="14rem" r="22px" />
      </div>
    );
  else if (hecho)
    cuerpo = <ExitoCaja cierre={hecho} onListo={() => setHecho(null)} onReporte={() => pedirReporte('Reporte de ventas', () => cargarReporteCierre(hotelId, hecho.id))} />;
  else if (resumen.cerrado)
    cuerpo = <Cerrada resumen={resumen} onSalidas={refrescar} onReporte={() => pedirReporte('Reporte de ventas', () => cargarReporteCaja(hotelId))} />;
  else
    cuerpo = (
      <Contar
        key={`${resumen.fecha}-${resumen.turno}`}
        resumen={resumen}
        hotelId={hotelId}
        onSalidas={refrescar}
        onReporte={() => pedirReporte('Reporte de ventas', () => cargarReporteCaja(hotelId))}
        onCerrado={(c) => {
          setHecho(c);
          refrescar();
        }}
      />
    );

  return (
    <section className="pantalla pantalla--caja">
      <header className="pantalla__cab">
        <div>
          <h1>Caja</h1>
          <Para pagina="caja" />
          <p className="pantalla__sub">{sub}</p>
        </div>
        {permiso === 'default' && (
          <Boton variante="ghost" icono="campana" onClick={() => void pedirPermisoAvisos().then(setPermiso)}>
            Avisarme en este dispositivo
          </Boton>
        )}
        {permiso === 'granted' && (
          <p className="caja-avisos-on">
            <Icon name="check" size="sm" /> Te avisamos en este dispositivo
          </p>
        )}
        <Ayuda pagina="caja" titulo="Caja" />
      </header>

      <div className="caja">
        <div className="caja-col">{cuerpo}</div>
        {/* Cierres anteriores y ganancias: solo la dueña (el servidor no se los da a recepción). */}
        {resumen && rol === 'duena' && (
          <aside className="caja-col" aria-label="Cierres anteriores">
            <h2 className="caja-titulo">Últimos cierres</h2>
            {cierres.length === 0 ? (
              <p className="caja-vacio">Cuando cierres la caja, el resumen queda guardado aquí.</p>
            ) : (
              <ul className="caja-hist">
                {cierres.map((c) => (
                  <li key={c.id}>
                    <button type="button" className="card caja-fila" onClick={() => setAbierto(c)}>
                      <span className="caja-fila__quien">
                        <b>
                          Cierre de {nombreTurno(c.turno)} · {c.fecha === hoyEC() ? 'hoy' : fechaCorta(c.fecha)}
                        </b>
                        <small>
                          {quienCerro(c.mensaje) ? `Cerró ${quienCerro(c.mensaje)}` : 'Cierre guardado'}
                          {c.tarjeta_centavos > 0 && ` · Tarjeta ${dinero(c.tarjeta_centavos)}`}
                        </small>
                      </span>
                      <span className="caja-fila__monto">{dinero(c.total_centavos)}</span>
                      <ChipDif dif={c.diferencia_centavos ?? 0} />
                      <Icon name="siguiente" size="sm" />
                    </button>
                  </li>
                ))}
              </ul>
            )}
            <Boton variante="quiet" block icono="inventario" onClick={() => setDetalle(true)}>
              Ver ventas y ganancia del día
            </Boton>
          </aside>
        )}
      </div>

      {detalle && (
        <Hoja titulo="Ventas del día" onCerrar={() => setDetalle(false)}>
          <CuadreDia cuadre={cuadre} />
        </Hoja>
      )}

      {abierto && (
        <Hoja titulo={`Cierre de ${nombreTurno(abierto.turno)} · ${fechaCorta(abierto.fecha)}`} onCerrar={() => setAbierto(null)}>
          <div className="caja-hoja">
            <Burbuja mensaje={abierto.mensaje} />
            <AccionesMensaje mensaje={abierto.mensaje} />
            <Boton variante="quiet" block icono="factura" onClick={() => pedirReporte(`Ventas del cierre de ${nombreTurno(abierto.turno)}`, () => cargarReporteCierre(hotelId, abierto.id))}>
              Ver reporte de ventas
            </Boton>
          </div>
        </Hoja>
      )}

      {reporte && <HojaReporte titulo={reporte.titulo} cargar={reporte.cargar} onCerrar={() => setReporte(null)} />}
    </section>
  );
}

const PASOS_CAJA = ['Revisa lo que entró', '¿Cuánto efectivo hay en la caja?', '¿Quieres anotar algo?'];

function Contar({ resumen, hotelId, onCerrado, onSalidas, onReporte }: { resumen: ResumenCaja; hotelId: string; onCerrado: (c: Cierre) => void; onSalidas: () => void; onReporte: () => void }) {
  const [texto, setTexto] = useState('');
  const [nota, setNota] = useState('');
  const [error, setError] = useState('');
  const [enviando, setEnviando] = useState(false);
  const [paso, setPaso] = useState(0);
  const contado = montoEditable(texto);
  const raro = texto.trim() !== '' && contado === null;

  const cerrar = async () => {
    if (contado === null) return setError('Escribe cuánto efectivo hay en la caja, por ejemplo 25 o 25,50.');
    setEnviando(true);
    setError('');
    const r = await cerrarCaja(hotelId, resumen.turno, contado, nota);
    setEnviando(false);
    if (r.ok) onCerrado(r.cierre);
    else setError(r.mensaje);
  };
  const avanzar = () => {
    if (paso === 1 && contado === null) return setError('Escribe cuánto efectivo hay en la caja, por ejemplo 25 o 25,50.');
    setError('');
    if (esUltimoPaso(paso, PASOS_CAJA.length)) return void cerrar();
    setPaso(siguientePaso(paso, PASOS_CAJA.length));
  };

  return (
    <div className="caja-asis">
      <Asistente
        pasos={PASOS_CAJA}
        paso={paso}
        error={error}
        onSiguiente={avanzar}
        onAtras={() => {
          setError('');
          setPaso(pasoAnterior(paso));
        }}
        final={{ texto: 'Cerrar caja', icono: 'caja', cargando: enviando, disabled: contado === null }}
      >
        {paso === 0 && (
          <>
            <p className="asis__intro">Mira lo que entró en este turno. Si falta anotar ventas o contar el inventario, hazlo antes de seguir.</p>
            <Entrada resumen={resumen} titulo={tituloTurno(resumen.turno, resumen.hora)} sub={`Cuenta lo que entró ${desdeTexto(resumen.desde)}`} onReporte={onReporte} />
            <TarjetaSalidas resumen={resumen} onSalidas={onSalidas} />
          </>
        )}
        {paso === 1 && (
          <div className="card caja-contar">
            <div className="campo">
              <label htmlFor="caja-efectivo">Cuenta los billetes y monedas, y escribe el total</label>
              <div className="caja-monto">
                <span aria-hidden="true">$</span>
                <input
                  id="caja-efectivo"
                  className="input"
                  inputMode="decimal"
                  autoComplete="off"
                  placeholder="0"
                  value={texto}
                  onChange={(e) => setTexto(e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && avanzar()}
                  aria-describedby="caja-dif"
                />
              </div>
            </div>
            <div id="caja-dif" className="caja-dif-fila" aria-live="polite">
              {contado !== null ? (
                <>
                  <ChipDif dif={contado - resumen.efectivo_centavos} grande />
                  <span className="caja-dif-fila__sub">Debería haber {dinero(resumen.efectivo_centavos)} en efectivo</span>
                </>
              ) : (
                <span className="caja-dif-fila__sub">{raro ? 'Escribe solo números, como 25 o 25,50' : `Debería haber ${dinero(resumen.efectivo_centavos)} en efectivo`}</span>
              )}
            </div>
          </div>
        )}
        {paso === 2 && (
          <div className="card caja-contar">
            {contado !== null && (
              <p className="asis__resumen">
                <Icon name="caja" />
                <span>
                  Contaste <b>{dinero(contado)}</b> en efectivo.
                </span>
                <ChipDif dif={contado - resumen.efectivo_centavos} />
              </p>
            )}
            <div className="campo">
              <label htmlFor="caja-nota">Nota (opcional): por ejemplo, por qué falta o sobra</label>
              <textarea id="caja-nota" className="input rv-notas" maxLength={200} value={nota} onChange={(e) => setNota(e.target.value)} />
            </div>
          </div>
        )}
      </Asistente>
    </div>
  );
}

function ExitoCaja({ cierre, onListo, onReporte }: { cierre: Cierre; onListo: () => void; onReporte: () => void }) {
  return (
    <article className="card caja-exito">
      <Exito titulo={`¡Listo! Cerraste la caja de ${nombreTurno(cierre.turno)}`} texto="Este es el resumen. Mándalo por WhatsApp para que quede registrado.">
        <Burbuja mensaje={cierre.mensaje} />
        <AccionesMensaje mensaje={cierre.mensaje} />
        <Boton variante="quiet" block icono="factura" onClick={onReporte}>
          Ver reporte
        </Boton>
        <Boton variante="ghost" block icono="check" onClick={onListo}>
          Listo
        </Boton>
      </Exito>
    </article>
  );
}
