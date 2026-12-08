import { useState } from 'react';
import { usePerfil } from '../../data/sesion';
import { cargarUsuarios, guardarUsuario, useCarga, type Usuario } from '../../data/config';
import { ROL_PALABRA, type Rol } from '../../lib/estados';
import { Boton } from '../../ui/kit';
import { Icon } from '../../ui/Icon';
import { Cambiar, Estados, HojaCambio, Intro, Opciones, Renglon, useGuardar } from './ui';

const ROLES: { valor: Rol; titulo: string; texto: string }[] = [
  {
    valor: 'duena',
    titulo: 'Dueña',
    texto: 'Ve y cambia todo, incluida esta configuración.',
  },
  {
    valor: 'recepcion',
    titulo: 'Recepción',
    texto: 'Reservas, entradas y salidas, habitaciones e insumos.',
  },
  {
    valor: 'limpieza',
    titulo: 'Limpieza',
    texto: 'Solo ve las habitaciones que le toca limpiar.',
  },
  {
    valor: 'finanzas',
    titulo: 'Finanzas',
    texto: 'Finanzas: solo ve el dinero (cierres, ingresos y gastos). No puede tocar reservas ni habitaciones.',
  },
];

export function Usuarios() {
  const { hotelId, userId } = usePerfil();
  const { datos, error, recargar, reintentar } = useCarga(() => cargarUsuarios(hotelId), [hotelId]);
  const guardar = useGuardar(recargar);
  const [u, setU] = useState<Usuario | null>(null);
  const [rol, setRol] = useState<Rol>('recepcion');
  const [wa, setWa] = useState<Usuario | null>(null);
  const [numero, setNumero] = useState('');

  return (
    <div className="cfg-seccion">
      <Intro titulo="Quién tiene acceso" texto="Las personas que pueden entrar al panel y lo que cada una puede hacer." />
      <Estados
        datos={datos}
        error={error}
        onReintentar={reintentar}
        hijos={(lista) => (
          <>
            <section className="card cfg-card" aria-label="Usuarios">
              <ul className="cfg-lista">
                {lista.map((x) => {
                  const yo = x.userId === userId;
                  return (
                    <Renglon
                      key={x.userId}
                      etiqueta={x.nombre}
                      ayuda={[yo ? 'Eres tú' : null, x.whatsapp ? `Avisos al WhatsApp ${x.whatsapp}` : 'Sin avisos por WhatsApp'].filter(Boolean).join(' · ')}
                      valor={
                        <span className={`cfg-estado ${x.activo ? 'is-activo' : 'is-inactivo'}`}>
                          <Icon name={x.activo ? 'libre' : 'mantenimiento'} size="sm" />
                          {ROL_PALABRA[x.rol]} · {x.activo ? 'Con acceso' : 'Sin acceso'}
                        </span>
                      }
                      acciones={
                        <>
                          <Cambiar
                            texto="WhatsApp"
                            etiqueta={`WhatsApp de ${x.nombre}`}
                            onClick={() => {
                              setNumero(x.whatsapp ?? '');
                              setWa(x);
                            }}
                          />
                          {yo ? null : (
                          <>
                            <Cambiar
                              texto="Cambiar cargo"
                              etiqueta={x.nombre}
                              onClick={() => {
                                setRol(x.rol);
                                setU(x);
                              }}
                            />
                            <Boton
                              variante={x.activo ? 'ghost' : 'quiet'}
                              aria-label={`${x.activo ? 'Quitar el acceso a' : 'Dar acceso otra vez a'} ${x.nombre}`}
                              onClick={() =>
                                void guardar(
                                  () => guardarUsuario(hotelId, x.userId, { activo: !x.activo }, { activo: x.activo }),
                                  x.activo ? `${x.nombre} ya no puede entrar` : `${x.nombre} puede entrar otra vez`,
                                )
                              }
                            >
                              {x.activo ? 'Quitar acceso' : 'Dar acceso'}
                            </Boton>
                          </>
                          )}
                        </>
                      }
                    />
                  );
                })}
              </ul>
            </section>

            <section className="card cfg-card cfg-card--suave" aria-labelledby="u-nuevo">
              <h3 id="u-nuevo" className="cfg-card__titulo">
                Agregar a una persona nueva
              </h3>
              <p className="cfg-nota">
                Todavía no se puede hacer desde aquí: estamos terminando esta parte. Cuando esté lista, escribirás su nombre, su correo y su
                cargo, y a su correo le llegará un enlace para entrar. Mientras tanto, pídele a Mogolicous que la agregue.
              </p>
            </section>

            {wa && (
              <HojaCambio
                titulo={`WhatsApp de ${wa.nombre}`}
                ayuda="A este número le llegan los avisos de su cargo: recepción, los clientes por atender y los comprobantes; la dueña, también las ventas anuladas. Déjalo vacío para no recibir avisos."
                onCerrar={() => setWa(null)}
                onGuardar={async () => {
                  const limpio = numero.trim() || null;
                  if (limpio && limpio.replace(/\D/g, '').length < 9) return 'Escribe el número completo, por ejemplo 099 123 4567.';
                  if (limpio === wa.whatsapp) return null;
                  const ok = await guardar(
                    () => guardarUsuario(hotelId, wa.userId, { whatsapp: limpio }, { whatsapp: wa.whatsapp }),
                    limpio ? `Los avisos de ${wa.nombre} llegarán a su WhatsApp` : `${wa.nombre} ya no recibe avisos por WhatsApp`,
                  );
                  return ok ? null : 'No se pudo guardar. Revisa el número e intenta otra vez.';
                }}
              >
                <div className="campo">
                  <label htmlFor="cfg-wa">Número de WhatsApp</label>
                  <input
                    id="cfg-wa"
                    className="input"
                    type="tel"
                    inputMode="tel"
                    autoComplete="tel"
                    autoFocus
                    value={numero}
                    onChange={(e) => setNumero(e.target.value)}
                    placeholder="099 123 4567"
                  />
                </div>
              </HojaCambio>
            )}

            {u && (
              <HojaCambio
                titulo={`Cargo de ${u.nombre}`}
                ayuda="Cambia lo que esta persona puede ver y hacer."
                onCerrar={() => setU(null)}
                onGuardar={async () => {
                  if (rol === u.rol) return null;
                  const ok = await guardar(
                    () => guardarUsuario(hotelId, u.userId, { rol }, { rol: u.rol }),
                    `${u.nombre} ahora es ${ROL_PALABRA[rol].toLowerCase()}`,
                  );
                  return ok ? null : 'No se pudo guardar. Intenta otra vez.';
                }}
              >
                <Opciones nombre="Cargo" valor={rol} onCambio={setRol} opciones={ROLES} />
              </HojaCambio>
            )}
          </>
        )}
      />
    </div>
  );
}
