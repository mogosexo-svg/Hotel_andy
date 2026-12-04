import { useEffect, useState, type SyntheticEvent } from 'react';
import { usePerfil } from '../../data/sesion';
import { registrarGasto } from '../../data/gastos';
import { dinero, fechaCorta, hoyEC } from '../../lib/format';
import { esUltimoPaso, pasoAnterior, siguientePaso } from '../../lib/pasos';
import { Asistente } from '../../ui/Asistente';
import { Exito } from '../../ui/Exito';
import { Icon } from '../../ui/Icon';
import { Boton } from '../../ui/kit';
import { CATEGORIAS_GASTO, errorDelPaso, validarGasto } from './logica';

const PASOS = ['¿En qué se gastó?', '¿Cuánto y cuándo?', '¿Quieres agregar algo más?'];
const MEDIOS = [
  { id: 'efectivo', palabra: 'Efectivo', icono: 'dinero' },
  { id: 'transferencia', palabra: 'Transferencia', icono: 'transferencia' },
  { id: 'tarjeta', palabra: 'Tarjeta', icono: 'tarjeta' },
] as const;
type Medio = (typeof MEDIOS)[number]['id'];

/** Registrar un gasto paso a paso. `onCerrar(true)` si se guardó alguno (la pantalla recarga sus cifras). */
export function RegistrarGasto({ onCerrar }: { onCerrar: (guardado: boolean) => void }) {
  const { hotelId } = usePerfil();
  const hoy = hoyEC();
  const [paso, setPaso] = useState(0);
  const [categoria, setCategoria] = useState('');
  const [monto, setMonto] = useState('');
  const [fecha, setFecha] = useState(hoy);
  const [concepto, setConcepto] = useState('');
  const [medio, setMedio] = useState<Medio | null>(null);
  const [proveedor, setProveedor] = useState('');
  const [foto, setFoto] = useState<File | null>(null);
  const [vista, setVista] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [enviando, setEnviando] = useState(false);
  const [hecho, setHecho] = useState<{ monto: number; categoria: string } | null>(null);

  useEffect(() => {
    if (!foto) return setVista(null);
    const u = URL.createObjectURL(foto);
    setVista(u);
    return () => URL.revokeObjectURL(u);
  }, [foto]);

  const { errores, monto: centavos } = validarGasto({ categoria, monto, fecha, concepto }, hoy);
  const nombreCat = CATEGORIAS_GASTO.find((c) => c.clave === categoria)?.nombre ?? '';

  const guardar = async () => {
    if (centavos == null) return;
    setEnviando(true);
    setError('');
    const e = await registrarGasto(hotelId, { fecha, categoria, concepto, monto: centavos, medio, proveedor, foto });
    setEnviando(false);
    if (e) return setError(e);
    setHecho({ monto: centavos, categoria: nombreCat });
  };
  const avanzar = (ev?: SyntheticEvent) => {
    ev?.preventDefault();
    const malo = errorDelPaso(paso, errores);
    if (malo) return setError(malo);
    setError('');
    if (esUltimoPaso(paso, PASOS.length)) return void guardar();
    setPaso(siguientePaso(paso, PASOS.length));
  };
  const otro = () => {
    setPaso(0);
    setCategoria('');
    setMonto('');
    setFecha(hoy);
    setConcepto('');
    setMedio(null);
    setProveedor('');
    setFoto(null);
    setHecho(null);
  };

  if (hecho)
    return (
      <article className="card gas-exito">
        <Exito titulo="¡Listo! Anotaste el gasto" texto={`${dinero(hecho.monto, true)} en ${hecho.categoria}.`}>
          <Boton block huge icono="check" onClick={() => onCerrar(true)}>
            Ver los gastos
          </Boton>
          <Boton variante="quiet" block icono="mas" onClick={otro}>
            Registrar otro gasto
          </Boton>
        </Exito>
      </article>
    );

  return (
    <form className="gas-asis" onSubmit={avanzar} noValidate>
      <h1 className="gas-asis__titulo">Registrar gasto</h1>
      <Asistente
        pasos={PASOS}
        paso={paso}
        volver
        error={error}
        onAtras={() => {
          setError('');
          if (paso === 0) onCerrar(false);
          else setPaso(pasoAnterior(paso));
        }}
        final={{ texto: 'Guardar gasto', icono: 'check', cargando: enviando }}
      >
        {paso === 0 && (
          <div className="gas-elegir" role="radiogroup" aria-label="¿En qué se gastó?">
            {CATEGORIAS_GASTO.map((c) => (
              <label key={c.clave} className="gas-op">
                <input
                  type="radio"
                  name="categoria"
                  className="sr-only"
                  checked={categoria === c.clave}
                  onChange={() => {
                    setCategoria(c.clave);
                    setError('');
                  }}
                />
                <span className="gas-op__ico" aria-hidden="true">
                  <Icon name={c.icono} size="lg" />
                </span>
                <span className="gas-op__txt">
                  <b>{c.nombre}</b>
                  <small>{c.pista}</small>
                </span>
                <Icon name="check" size="sm" className="gas-op__ok" />
              </label>
            ))}
          </div>
        )}

        {paso === 1 && (
          <div className="card gas-campos">
            <div className="campo">
              <label htmlFor="gas-monto">¿Cuánto fue?</label>
              <div className="caja-monto">
                <span aria-hidden="true">$</span>
                <input
                  id="gas-monto"
                  className="input"
                  inputMode="decimal"
                  autoComplete="off"
                  placeholder="0"
                  value={monto}
                  onChange={(e) => setMonto(e.target.value)}
                  aria-invalid={error && errores.monto ? true : undefined}
                />
              </div>
            </div>
            <div className="campo">
              <label htmlFor="gas-fecha">¿Qué día fue?</label>
              <input id="gas-fecha" className="input" type="date" value={fecha} max={hoy} onChange={(e) => setFecha(e.target.value)} />
            </div>
            <div className="campo">
              <label htmlFor="gas-concepto">¿En qué fue? Escríbelo corto</label>
              <input id="gas-concepto" className="input" maxLength={120} autoComplete="off" placeholder="Por ejemplo: Luz de noviembre" value={concepto} onChange={(e) => setConcepto(e.target.value)} />
            </div>
          </div>
        )}

        {paso === 2 && (
          <div className="card gas-campos">
            <p className="gas-resumen">
              <Icon name="factura" size="sm" />
              <span>
                {nombreCat} · <b>{centavos != null ? dinero(centavos, true) : ''}</b> · {fecha === hoy ? 'hoy' : fechaCorta(fecha)}
              </span>
            </p>
            <p className="asis__intro">Esto es opcional: puedes guardar sin llenar nada.</p>
            <div className="campo">
              <span className="campo__etiqueta" id="gas-medio-t">
                ¿Cómo se pagó?
              </span>
              <div className="gas-medios" role="group" aria-labelledby="gas-medio-t">
                {MEDIOS.map((m) => (
                  <button key={m.id} type="button" className="adm-chip gas-medio" aria-pressed={medio === m.id} onClick={() => setMedio(medio === m.id ? null : m.id)}>
                    <Icon name={m.icono} size="sm" /> {m.palabra}
                  </button>
                ))}
              </div>
            </div>
            <div className="campo">
              <label htmlFor="gas-prov">¿A quién se le pagó?</label>
              <input id="gas-prov" className="input" autoComplete="off" placeholder="Nombre de la persona o la empresa" value={proveedor} onChange={(e) => setProveedor(e.target.value)} />
            </div>
            <label className="ins-foto">
              {vista ? <img src={vista} alt="Foto del recibo" /> : <Icon name="foto" />}
              <span>{vista ? 'Cambiar la foto del recibo' : 'Tomar o elegir una foto del recibo'}</span>
              <input type="file" accept="image/*" className="sr-only" onChange={(e) => setFoto(e.target.files?.[0] ?? null)} />
            </label>
          </div>
        )}
      </Asistente>
    </form>
  );
}
