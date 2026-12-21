import { useMemo, useRef, useState } from 'react';
import '../../styles/caja.css';
import '../../styles/insumos.css';
import '../../styles/admin.css';
import '../../styles/gastos.css';
import { anularGasto, useGastosResumen, type GastoFila, type GastosResumen } from '../../data/gastos';
import { dinero, fechaCorta } from '../../lib/format';
import { Ayuda, Para } from '../../ui/Ayuda';
import { CLAVES_CAT, Icon } from '../../ui/Icon';
import { Aviso, Boton, ErrorCarga, Hoja, Skeleton } from '../../ui/kit';
import { useToast } from '../../ui/Toast';
import { SelectorPeriodo, usePeriodo } from '../admin/Periodo';
import { DonaGastos } from './DonaGastos';
import { DineroVivo } from '../caja/CifraViva';
import { useFlip } from '../../ui/flip';
import { RegistrarGasto } from './RegistrarGasto';
import { conProporcion, filtrarLista, iconoCategoria, resultadoVista, sePuedeAnular, type CategoriaConParte } from './logica';

const MEDIO: Record<string, string> = { efectivo: 'Efectivo', transferencia: 'Transferencia', tarjeta: 'Tarjeta' };

export function Gastos() {
  const per = usePeriodo();
  const { datos, error, recargar } = useGastosResumen(per.rango);
  const [registrando, setRegistrando] = useState(false);

  if (registrando)
    return (
      <section className="pantalla pantalla--gastos">
        <RegistrarGasto
          onCerrar={(guardado) => {
            setRegistrando(false);
            if (guardado) recargar();
          }}
        />
      </section>
    );

  return (
    <section className="pantalla pantalla--gastos">
      <header className="pantalla__cab adm-cab">
        <div>
          <h1>Gastos</h1>
          <Para pagina="gastos" />
        </div>
        <div className="adm-cab__acc">
          <Ayuda pagina="gastos" titulo="Gastos" />
        </div>
      </header>

      <Boton huge icono="mas" className="gas-registrar" onClick={() => setRegistrando(true)}>
        Registrar gasto
      </Boton>

      <SelectorPeriodo p={per} />

      {error ? (
        <ErrorCarga onReintentar={recargar} texto={error} />
      ) : !datos ? (
        per.rango && (
          <div className="gas-cargando" aria-busy="true" aria-label="Cargando">
            <Skeleton h="8rem" r="22px" />
            <Skeleton h="10rem" r="22px" />
          </div>
        )
      ) : (
        <Contenido d={datos} onCambio={recargar} />
      )}
    </section>
  );
}

function Contenido({ d, onCambio }: { d: GastosResumen; onCambio: () => void }) {
  const [filtro, setFiltro] = useState<string | null>(null);
  const [anulando, setAnulando] = useState<GastoFila | null>(null);
  const r = resultadoVista(d.resultado);
  const cats = useMemo(() => conProporcion(d.por_categoria, d.total), [d.por_categoria, d.total]);
  const elegida = cats.find((c) => c.clave === filtro) ?? null;
  const lista = useMemo(() => filtrarLista(d.lista, d.por_categoria, elegida ? filtro : null), [d.lista, d.por_categoria, elegida, filtro]);
  const listaRef = useRef<HTMLUListElement>(null);
  useFlip(listaRef, lista);

  return (
    <>
      <article className={`card gas-resultado ${r.negativo ? 'is-perdida' : ''}`} aria-label="Resultado del período">
        <div className="gas-resultado__col">
          <span className="gas-resultado__t">
            <Icon name="dinero" size="sm" /> Entró
          </span>
          <b>
            <DineroVivo centavos={r.entro} conCentavos alAparecer />
          </b>
        </div>
        <div className="gas-resultado__col">
          <span className="gas-resultado__t">
            <Icon name="factura" size="sm" /> Se gastó
          </span>
          <b>
            <DineroVivo centavos={r.gasto} conCentavos alAparecer />
          </b>
        </div>
        <div className="gas-resultado__col gas-resultado__final">
          <span className="gas-resultado__t">
            <Icon name={r.negativo ? 'alerta' : 'tendencia'} size="sm" /> {r.palabra}
          </span>
          <b>
            <DineroVivo centavos={r.monto} conCentavos alAparecer />
          </b>
        </div>
      </article>

      {d.por_categoria.length === 0 ? (
        <Aviso foto="cobrar" icono="factura" titulo="En estos días no se gastó nada" texto="Cuando anotes un gasto o cargues una factura de insumos, aparece aquí." />
      ) : (
        <>
          <div className="gas-bloque">
            <h2 className="caja-titulo">Gastos por categoría</h2>
            <div className="gas-cats-y-dona">
              <ul className="gas-cats">
                {cats.map((c) => (
                  <li key={c.clave}>
                    <TarjetaCategoria c={c} activa={filtro === c.clave} onClick={() => setFiltro(filtro === c.clave ? null : c.clave)} />
                  </li>
                ))}
              </ul>
              <DonaGastos cats={cats} total={d.total} />
            </div>
          </div>

          <div className="gas-bloque">
            <h2 className="caja-titulo">{elegida ? elegida.etiqueta : 'Todos los gastos'}</h2>
            {elegida && (
              <p className="gas-filtro" role="status">
                <span>
                  Mostrando solo <b>{elegida.etiqueta}</b>
                </span>
                <Boton variante="quiet" icono="cerrar" onClick={() => setFiltro(null)}>
                  Ver todos
                </Boton>
              </p>
            )}
            {/* Al filtrar por categoría, las filas que quedan se deslizan a su sitio y las otras se van con un fundido (FLIP). */}
            <ul className="gas-lista" ref={listaRef}>
              {lista.map((f, i) => (
                <li key={`${f.origen}-${f.id}`} data-flip={`${f.origen}-${f.id}`} className="card gas-fila" style={{ ['--i' as string]: i }}>
                  <span className="gas-fila__fecha">{fechaCorta(f.fecha)}</span>
                  <span className="gas-fila__quien">
                    <b>{f.concepto}</b>
                    <small>
                      {f.etiqueta}
                      {f.proveedor ? ` · ${f.proveedor}` : ''}
                    </small>
                  </span>
                  <span className="gas-fila__medio">{f.origen === 'compra' ? 'Factura de insumos' : f.medio ? MEDIO[f.medio] : 'Sin forma de pago'}</span>
                  <b className="gas-fila__monto">{dinero(f.monto, true)}</b>
                  {sePuedeAnular(f) && (
                    <Boton variante="ghost" icono="deshacer" className="gas-fila__anular" aria-label={`Anular el gasto ${f.concepto}`} onClick={() => setAnulando(f)}>
                      Anular
                    </Boton>
                  )}
                </li>
              ))}
            </ul>
            {d.lista.length >= 500 && <p className="caja-vacio">Se muestran los 500 más recientes. Elige un período más corto para ver el resto.</p>}
          </div>
        </>
      )}

      {anulando && (
        <HojaAnular
          gasto={anulando}
          onCerrar={() => setAnulando(null)}
          onAnulado={() => {
            setAnulando(null);
            onCambio();
          }}
        />
      )}
    </>
  );
}

function TarjetaCategoria({ c, activa, onClick }: { c: CategoriaConParte; activa: boolean; onClick: () => void }) {
  const unidad = c.origen === 'insumos' ? (c.n === 1 ? 'factura' : 'facturas') : c.n === 1 ? 'gasto' : 'gastos';
  return (
    <button type="button" className={`card gas-cat ${activa ? 'is-activa' : ''}`} aria-pressed={activa} onClick={onClick}>
      <span className="gas-cat__ico" aria-hidden="true">
        <Icon name={iconoCategoria(c.origen, c.categoria, CLAVES_CAT)} />
      </span>
      <span className="gas-cat__nombre">{c.etiqueta}</span>
      {c.origen === 'insumos' && <span className="gas-cat__marca">Compras de insumos</span>}
      <b className="gas-cat__total">
        <DineroVivo centavos={c.total} conCentavos />
      </b>
      <span className="gas-cat__n">
        {c.n} {unidad} · {String(c.pct).replace('.', ',')} %
      </span>
      <span className="gas-cat__barra" aria-hidden="true">
        <i style={{ ['--pct' as string]: c.pct / 100 }} />
      </span>
    </button>
  );
}

function HojaAnular({ gasto, onCerrar, onAnulado }: { gasto: GastoFila; onCerrar: () => void; onAnulado: () => void }) {
  const toast = useToast();
  const [motivo, setMotivo] = useState('');
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState('');
  const confirmar = async () => {
    if (!motivo.trim()) return setError('Escribe por qué lo anulas.');
    setEnviando(true);
    setError('');
    const e = await anularGasto(gasto.id, motivo);
    setEnviando(false);
    if (e) return setError(e);
    toast.avisar('Gasto anulado');
    onAnulado();
  };
  return (
    <Hoja titulo="¿Anular este gasto?" onCerrar={onCerrar}>
      <form
        className="gas-anular"
        onSubmit={(e) => {
          e.preventDefault();
          void confirmar();
        }}
      >
        <p className="gas-anular__que">
          <b>{gasto.concepto}</b>
          <span>
            {dinero(gasto.monto, true)} · {fechaCorta(gasto.fecha)}
          </span>
        </p>
        <p>El gasto deja de contar en el resultado, pero queda guardado en el historial.</p>
        <div className="campo">
          <label htmlFor="gas-motivo">¿Por qué lo anulas?</label>
          <input id="gas-motivo" className="input" autoComplete="off" value={motivo} onChange={(e) => setMotivo(e.target.value)} aria-invalid={error ? true : undefined} aria-describedby={error ? 'gas-motivo-e' : undefined} autoFocus />
        </div>
        {error && (
          <p className="campo__error" id="gas-motivo-e" role="alert">
            {error}
          </p>
        )}
        <div className="hoja__acciones">
          <Boton type="submit" variante="danger" huge icono="deshacer" cargando={enviando}>
            Sí, anular el gasto
          </Boton>
          <Boton variante="quiet" onClick={onCerrar}>
            No, dejarlo
          </Boton>
        </div>
      </form>
    </Hoja>
  );
}
