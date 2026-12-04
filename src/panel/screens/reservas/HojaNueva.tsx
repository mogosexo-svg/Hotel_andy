import { useEffect, useMemo, useState } from 'react';
import type { Cuarto } from '../../data/cuartos';
import { useOperaciones, type HuespedFila, type ReservaVista } from '../../data/reservas';
import { dinero, fechaCorta, hoyEC } from '../../lib/format';
import { Boton, Hoja } from '../../ui/kit';
import { useToast } from '../../ui/Toast';
import { Icon } from '../../ui/Icon';
import { diasEntre, emailValido, FUENTES, normalizarEmail, sumarDias, validarPaso, validarReserva, type Fuente } from './logica';
import { Asistente } from '../../ui/Asistente';
import { Exito } from '../../ui/Exito';
import { esUltimoPaso, pasoAnterior, siguientePaso } from '../../lib/pasos';
import { Pasos } from './piezas';

export interface Inicio {
  habitacionId?: string;
  entrada?: string;
  huesped?: HuespedFila;
}

interface Props {
  inicio: Inicio;
  cuartos: Cuarto[];
  /** Reservas ya cargadas: sirven para marcar cuartos ocupados en esas fechas. */
  reservas: ReservaVista[];
  onCerrar: () => void;
  onAbrir: (id: string, pagar?: boolean) => void;
}

const PASOS = ['¿Cuándo llega y cuándo se va?', '¿Qué habitación y cuántas personas?', '¿Quién viene?', '¿Por dónde llegó la reserva?'];

const nuevoVacio = { nombre: '', documento: '', telefono: '', email: '', procedencia: '' };

export function HojaNueva({ inicio, cuartos, reservas, onCerrar, onAbrir }: Props) {
  const ops = useOperaciones();
  const toast = useToast();
  const hoy = hoyEC();
  const [entrada, setEntrada] = useState(inicio.entrada ?? hoy);
  const [salida, setSalida] = useState(sumarDias(inicio.entrada ?? hoy, 1));
  const [habitacionId, setHabitacionId] = useState<string>(inicio.habitacionId ?? '');
  const [personas, setPersonas] = useState(2);
  const [mascota, setMascota] = useState(false);
  const [fuente, setFuente] = useState<Fuente>('whatsapp');
  const [aparta, setAparta] = useState<boolean | null>(null); // null = según la fuente
  const [notas, setNotas] = useState('');
  const [huesped, setHuesped] = useState<HuespedFila | null>(inicio.huesped ?? null);
  const [creando, setCreando] = useState(false);
  const [nuevo, setNuevo] = useState(nuevoVacio);
  const [q, setQ] = useState('');
  const [resultados, setResultados] = useState<HuespedFila[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);
  const [hecha, setHecha] = useState<{ id: string; codigo: string; total: number | null; deshecha: boolean } | null>(null);
  const [paso, setPaso] = useState(0);

  const cuarto = cuartos.find((c) => c.id === habitacionId) ?? null;
  const max = cuarto?.maxPersonas || 12;
  const apartaFinal = aparta ?? (fuente === 'whatsapp' || fuente === 'telefono' || fuente === 'web');
  const noches = Math.max(0, diasEntre(entrada, salida));

  useEffect(() => {
    if (personas > max) setPersonas(max);
  }, [max, personas]);

  // Búsqueda de huéspedes (espera a que deje de escribir)
  useEffect(() => {
    if (huesped || creando) return;
    let vivo = true;
    const id = window.setTimeout(() => {
      void ops.buscarHuespedes(q).then((r) => vivo && setResultados(r.ok ? r.valor : []));
    }, q ? 250 : 0);
    return () => {
      vivo = false;
      window.clearTimeout(id);
    };
  }, [q, huesped, creando, ops]);

  const ocupados = useMemo(() => {
    const s = new Set<string>();
    if (salida > entrada)
      reservas.forEach((r) => {
        if (r.entrada < salida && r.salida > entrada) s.add(r.habitacionId);
      });
    return s;
  }, [reservas, entrada, salida]);

  function cambiarEntrada(v: string) {
    setEntrada(v);
    if (v && salida <= v) setSalida(sumarDias(v, 1));
  }

  const borrador = () => ({ entrada, salida, habitacionId: habitacionId || null, personas, maxPersonas: cuarto?.maxPersonas ?? 0, hayHuesped: !!huesped || (creando && nuevo.nombre.trim().length > 1) });
  const correoMal = () => !huesped && creando && !emailValido(normalizarEmail(nuevo.email));

  /** Siguiente: revisa solo lo que ya se preguntó. En el último paso, crea la reserva. */
  function avanzar(e: { preventDefault(): void }) {
    e.preventDefault();
    if (esUltimoPaso(paso, PASOS.length)) return void crear();
    const falla = validarPaso(paso, borrador(), hoy) ?? (paso === 2 && correoMal() ? 'Revisa el correo del huésped, por ejemplo nombre@correo.com.' : null);
    if (falla) return setError(falla);
    setError(null);
    setPaso(siguientePaso(paso, PASOS.length));
  }

  async function crear() {
    const falla = validarReserva(borrador(), hoy);
    if (falla) return setError(falla);
    if (correoMal()) return setError('Revisa el correo del huésped, por ejemplo nombre@correo.com.');
    setError(null);
    setEnviando(true);
    const r = await ops.crear({
      habitacionId,
      entrada,
      salida,
      personas,
      mascota,
      fuente,
      estado: apartaFinal ? 'prereserva' : 'confirmada',
      notas,
      huespedId: huesped?.id ?? null,
      huespedNuevo: huesped ? null : nuevo,
    });
    setEnviando(false);
    if (!r.ok) return setError(r.mensaje);
    setHecha({ id: r.valor.id, codigo: r.valor.codigo, total: r.valor.total, deshecha: false });
  }

  async function deshacer() {
    if (!hecha) return;
    const c = await ops.cancelar(hecha.id, 'Creada por error');
    if (c.ok) setHecha({ ...hecha, deshecha: true });
    else toast.error(c.mensaje);
  }

  if (hecha)
    return (
      <Hoja titulo={hecha.deshecha ? 'Reserva deshecha' : 'Reserva creada'} onCerrar={onCerrar}>
        {hecha.deshecha ? (
          <div className="pila">
            <div className="rv-listo is-deshecha">
              <Icon name="deshacer" size="lg" />
              <div>
                <strong>
                  Habitación {cuarto?.numero} · {fechaCorta(entrada)} al {fechaCorta(salida)}
                </strong>
                <span>La reserva quedó cancelada.</span>
              </div>
            </div>
            <div className="hoja__acciones">
              <Boton huge onClick={onCerrar} icono="check">
                Listo
              </Boton>
            </div>
          </div>
        ) : (
          <Exito
            titulo="¡Listo, reserva creada!"
            texto={
              <>
                <b>{huesped?.nombre ?? nuevo.nombre.trim()}</b> en la habitación <b>{cuarto?.numero}</b>, del {fechaCorta(entrada)} al {fechaCorta(salida)} ({noches}{' '}
                {noches === 1 ? 'noche' : 'noches'}). Total: <b>{hecha.total == null ? 'por definir' : dinero(hecha.total)}</b>. Código {hecha.codigo}.
              </>
            }
          >
            {hecha.total == null && <p className="rv-ayuda">Booking y Airbnb todavía no tienen tarifa cargada. El total se define cuando la dueña la cargue.</p>}
            <p className="exito__que">¿Qué sigue? Si ya mandó el anticipo, regístralo ahora.</p>
            <Boton huge icono="dinero" onClick={() => onAbrir(hecha.id, true)}>
              Registrar anticipo
            </Boton>
            <Boton variante="quiet" icono="check" onClick={onCerrar}>
              Listo, volver
            </Boton>
            <Boton variante="ghost" icono="deshacer" onClick={() => void deshacer()}>
              Me equivoqué: deshacer la reserva
            </Boton>
          </Exito>
        )}
      </Hoja>
    );

  const ordenadas = [...cuartos].sort((a, b) => a.numero.localeCompare(b.numero, 'es', { numeric: true }));

  return (
    <Hoja titulo="Nueva reserva" onCerrar={onCerrar}>
      <form className="pila rv-form" onSubmit={avanzar} noValidate>
        <Asistente
          pasos={PASOS}
          paso={paso}
          error={error}
          onAtras={() => {
            setError(null);
            setPaso(pasoAnterior(paso));
          }}
          final={{ texto: 'Crear reserva', icono: 'calendario', cargando: enviando }}
        >
          {paso === 0 && (
            <>
              <div className="rv-par">
                <div className="campo">
                  <label htmlFor="rv-ent">Llega el</label>
                  <input id="rv-ent" type="date" className="input" min={hoy} value={entrada} onChange={(e) => cambiarEntrada(e.target.value)} />
                </div>
                <div className="campo">
                  <label htmlFor="rv-sal">Se va el</label>
                  <input id="rv-sal" type="date" className="input" min={sumarDias(entrada || hoy, 1)} value={salida} onChange={(e) => setSalida(e.target.value)} />
                </div>
              </div>
              {noches > 0 && (
                <p className="asis__resumen">
                  <Icon name="cama" />
                  <span>
                    <b>
                      {noches} {noches === 1 ? 'noche' : 'noches'}
                    </b>
                    : del {fechaCorta(entrada)} al {fechaCorta(salida)}
                  </span>
                </p>
              )}
            </>
          )}

          {paso === 1 && (
            <>
              <fieldset className="opciones rv-habs">
                <legend className="campo__etiqueta">Toca la habitación</legend>
                <div className="rv-habs__grid">
                  {ordenadas.map((c) => {
                    const ocupada = ocupados.has(c.id);
                    return (
                      <label key={c.id} className={`opcion rv-hab ${habitacionId === c.id ? 'is-on' : ''} ${ocupada ? 'is-ocupada' : ''}`}>
                        <input type="radio" name="habitacion" disabled={ocupada} checked={habitacionId === c.id} onChange={() => setHabitacionId(c.id)} />
                        <span className="rv-hab__num">{c.numero}</span>
                        <small>{ocupada ? 'Ocupada esas fechas' : `${c.tipo} · hasta ${c.maxPersonas}`}</small>
                      </label>
                    );
                  })}
                </div>
              </fieldset>
              <div className="campo">
                <span className="campo__etiqueta" id="rv-pers">
                  ¿Cuántas personas?
                </span>
                <div className="rv-fila-campos">
                  <Pasos valor={personas} max={max} onCambio={setPersonas} etiqueta="Personas" />
                  <label className={`opcion rv-mascota ${mascota ? 'is-on' : ''}`}>
                    <input type="checkbox" checked={mascota} onChange={(e) => setMascota(e.target.checked)} />
                    <span>Trae mascota</span>
                    {mascota && <Icon name="check" size="sm" />}
                  </label>
                </div>
                {cuarto && <p className="rv-ayuda">En la {cuarto.numero} caben hasta {cuarto.maxPersonas} personas.</p>}
              </div>
            </>
          )}

          {paso === 2 && (
            <div className="campo">
              {huesped ? (
                <div className="rv-huesped-sel">
                  <div>
                    <strong>{huesped.nombre}</strong>
                    <small>{[huesped.telefono, huesped.procedencia].filter(Boolean).join(' · ') || 'Sin más datos'}</small>
                  </div>
                  <Boton variante="ghost" icono="editar" onClick={() => setHuesped(null)}>
                    Cambiar
                  </Boton>
                </div>
              ) : creando ? (
                <div className="rv-nuevo">
                  <div className="campo">
                    <label htmlFor="rv-hn">Nombre completo</label>
                    <input id="rv-hn" className="input" autoComplete="off" value={nuevo.nombre} onChange={(e) => setNuevo({ ...nuevo, nombre: e.target.value })} />
                  </div>
                  <div className="campo">
                    <label htmlFor="rv-ht">Teléfono o WhatsApp</label>
                    <input id="rv-ht" className="input" inputMode="tel" autoComplete="off" placeholder="099 123 4567" value={nuevo.telefono} onChange={(e) => setNuevo({ ...nuevo, telefono: e.target.value })} />
                  </div>
                  <div className="campo">
                    <label htmlFor="rv-he">Correo electrónico (opcional)</label>
                    <input
                      id="rv-he"
                      className="input"
                      type="email"
                      inputMode="email"
                      autoComplete="email"
                      placeholder="nombre@correo.com"
                      aria-invalid={!emailValido(normalizarEmail(nuevo.email))}
                      aria-describedby={emailValido(normalizarEmail(nuevo.email)) ? undefined : 'rv-he-e'}
                      value={nuevo.email}
                      onChange={(e) => setNuevo({ ...nuevo, email: e.target.value })}
                    />
                    {!emailValido(normalizarEmail(nuevo.email)) && (
                      <p id="rv-he-e" className="campo__error" role="alert">
                        Revisa el correo, por ejemplo nombre@correo.com.
                      </p>
                    )}
                  </div>
                  <div className="rv-par">
                    <div className="campo">
                      <label htmlFor="rv-hd">Cédula o pasaporte</label>
                      <input id="rv-hd" className="input" autoComplete="off" value={nuevo.documento} onChange={(e) => setNuevo({ ...nuevo, documento: e.target.value })} />
                    </div>
                    <div className="campo">
                      <label htmlFor="rv-hp">De dónde viene</label>
                      <input id="rv-hp" className="input" autoComplete="off" placeholder="Quito, Cali…" value={nuevo.procedencia} onChange={(e) => setNuevo({ ...nuevo, procedencia: e.target.value })} />
                    </div>
                  </div>
                  <Boton variante="ghost" icono="buscar" onClick={() => setCreando(false)}>
                    Buscar uno que ya existe
                  </Boton>
                </div>
              ) : (
                <>
                  <input
                    type="search"
                    className="input"
                    placeholder="Busca por nombre o teléfono"
                    aria-label="Buscar huésped por nombre o teléfono"
                    autoComplete="off"
                    value={q}
                    onChange={(e) => setQ(e.target.value)}
                  />
                  <ul className="rv-resultados">
                    {resultados === null && <li className="rv-ayuda">Buscando…</li>}
                    {resultados?.slice(0, q ? 6 : 3).map((h) => (
                      <li key={h.id}>
                        <button type="button" className="rv-resultado" onClick={() => setHuesped(h)}>
                          <strong>{h.nombre}</strong>
                          <small>{[h.telefono, h.procedencia].filter(Boolean).join(' · ') || 'Sin más datos'}</small>
                        </button>
                      </li>
                    ))}
                    {resultados?.length === 0 && <li className="rv-ayuda">No encontramos a nadie con eso.</li>}
                  </ul>
                  <Boton
                    variante="quiet"
                    icono="mas"
                    onClick={() => {
                      setNuevo({ ...nuevoVacio, nombre: /\d/.test(q) ? '' : q, telefono: /\d/.test(q) ? q : '' });
                      setCreando(true);
                    }}
                  >
                    Es un huésped nuevo
                  </Boton>
                </>
              )}
            </div>
          )}

          {paso === 3 && (
            <>
              <fieldset className="opciones rv-fuentes">
                <legend className="campo__etiqueta">Elige una</legend>
                <div className="rv-fuentes__grid">
                  {FUENTES.map((f) => (
                    <label key={f.id} className={`opcion ${fuente === f.id ? 'is-on' : ''}`}>
                      <input type="radio" name="fuente" checked={fuente === f.id} onChange={() => setFuente(f.id)} />
                      <span>{f.texto}</span>
                    </label>
                  ))}
                </div>
              </fieldset>

              <fieldset className="opciones">
                <legend className="campo__etiqueta">Cómo queda</legend>
                {(
                  [
                    [true, 'Apartar 2 horas', 'Se libera sola si no pagan el anticipo.'],
                    [false, 'Ya está confirmada', 'Por ejemplo, viene de Booking o ya pagó.'],
                  ] as const
                ).map(([v, t, sub]) => (
                  <label key={t} className={`opcion rv-opcion2 ${apartaFinal === v ? 'is-on' : ''}`}>
                    <input type="radio" name="estado" checked={apartaFinal === v} onChange={() => setAparta(v)} />
                    <span>
                      {t}
                      <small>{sub}</small>
                    </span>
                    {apartaFinal === v && <Icon name="check" size="sm" />}
                  </label>
                ))}
              </fieldset>

              <div className="campo">
                <label htmlFor="rv-notas">Notas (si hace falta)</label>
                <textarea id="rv-notas" className="input rv-notas" maxLength={300} placeholder="Ej.: llega tarde, pide cuna" value={notas} onChange={(e) => setNotas(e.target.value)} />
              </div>
            </>
          )}
        </Asistente>
      </form>
    </Hoja>
  );
}
