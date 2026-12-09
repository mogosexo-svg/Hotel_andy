import { useState } from 'react';
import { usePerfil } from '../../data/sesion';
import { cargarCalendarios, cargarHotel, guardarEnlaceCalendario, useCarga, type CalendarioCanal, type CuartoCalendarios } from '../../data/config';
import { hace } from '../../lib/format';
import { Boton } from '../../ui/kit';
import { Icon } from '../../ui/Icon';
import { useToast } from '../../ui/Toast';
import { Estados, HojaCambio, Intro, useGuardar } from './ui';
import { validarEnlaceCanal } from './logica';

const NOMBRE = { booking: 'Booking', airbnb: 'Airbnb' } as const;

/** Estado de un calendario en palabras de la dueña. */
function estadoDe(c: CalendarioCanal): { texto: string; clase: string; icono: 'libre' | 'alerta' | 'reloj' | 'mantenimiento' } {
  if (!c.url_importar) return { texto: 'Sin conectar', clase: 'is-inactivo', icono: 'mantenimiento' };
  if (c.ultimo_error) return { texto: 'No se pudo leer', clase: 'is-error', icono: 'alerta' };
  if (!c.ultima_sincronizacion) return { texto: 'Esperando la primera lectura', clase: 'is-espera', icono: 'reloj' };
  return { texto: `Al día · ${hace(c.ultima_sincronizacion)}`, clase: 'is-activo', icono: 'libre' };
}

/** Ajustes › Calendarios: une cada cuarto con Booking y Airbnb para que nadie reserve dos veces el mismo día (RF-50). */
export function Calendarios() {
  const { hotelId } = usePerfil();
  const toast = useToast();
  const { datos, error, recargar, reintentar } = useCarga(
    async () => ({ cuartos: await cargarCalendarios(hotelId), dominio: (await cargarHotel(hotelId)).dominio }),
    [hotelId],
  );
  const guardar = useGuardar(recargar);
  const [edit, setEdit] = useState<{ cuarto: CuartoCalendarios; cal: CalendarioCanal } | null>(null);
  const [url, setUrl] = useState('');

  async function copiar(texto: string, canal: string) {
    try {
      await navigator.clipboard.writeText(texto);
      toast.avisar(`Enlace copiado. Pégalo en ${canal}, en la sección de calendario.`);
    } catch {
      toast.error('No se pudo copiar. Mantén presionado el enlace para copiarlo.');
    }
  }

  return (
    <div className="cfg-seccion">
      <Intro
        titulo="Calendarios de Booking y Airbnb"
        texto="Así nadie reserva el mismo cuarto dos veces. Cada cuarto tiene un enlace del hotel que pegas en Booking o Airbnb, y un enlace de Booking o Airbnb que pegas aquí. Se revisan solos cada 15 minutos."
      />
      <Estados
        datos={datos}
        error={error}
        onReintentar={reintentar}
        hijos={({ cuartos, dominio }) => (
          <>
            <ol className="cfg-pasos-cal">
              <li>En Booking o Airbnb, abre el calendario del cuarto y busca «Sincronizar calendarios» o «Exportar calendario».</li>
              <li>Copia aquí el enlace del hotel con «Copiar enlace del hotel» y pégalo allá como calendario para importar.</li>
              <li>Copia el enlace que te da Booking o Airbnb y pégalo aquí con «Pegar enlace».</li>
            </ol>
            <ul className="cfg-calendarios">
              {cuartos.map((cu) => (
                <li key={cu.habitacion_id} className="card cfg-cal">
                  <h3 className="cfg-cal__titulo">
                    Cuarto {cu.numero}
                    {cu.tipo && <span> · {cu.tipo}</span>}
                  </h3>
                  {cu.canales.map((c) => {
                    const e = estadoDe(c);
                    const enlace = dominio ? `https://${dominio}/ical/${c.token_exportar}.ics` : null;
                    return (
                      <div key={c.id} className="cfg-cal__canal">
                        <div className="cfg-cal__cab">
                          <strong>{NOMBRE[c.canal]}</strong>
                          <span className={`cfg-estado ${e.clase}`}>
                            <Icon name={e.icono} size="sm" />
                            {e.texto}
                          </span>
                        </div>
                        {c.ultimo_error && <p className="cfg-cal__error">{c.ultimo_error}. Revisa que el enlace siga siendo el que da {NOMBRE[c.canal]}.</p>}
                        <div className="cfg-cal__acc">
                          {enlace && (
                            <Boton variante="ghost" icono="copiar" aria-label={`Copiar enlace del hotel para ${NOMBRE[c.canal]}, cuarto ${cu.numero}`} onClick={() => void copiar(enlace, NOMBRE[c.canal])}>
                              Copiar enlace del hotel
                            </Boton>
                          )}
                          <Boton
                            variante="quiet"
                            aria-label={`${c.url_importar ? 'Cambiar' : 'Pegar'} enlace de ${NOMBRE[c.canal]}, cuarto ${cu.numero}`}
                            onClick={() => {
                              setUrl(c.url_importar ?? '');
                              setEdit({ cuarto: cu, cal: c });
                            }}
                          >
                            {c.url_importar ? 'Cambiar enlace' : 'Pegar enlace'}
                          </Boton>
                        </div>
                      </div>
                    );
                  })}
                </li>
              ))}
            </ul>

            {edit && (
              <HojaCambio
                titulo={`${NOMBRE[edit.cal.canal]} · cuarto ${edit.cuarto.numero}`}
                ayuda={`Pega el enlace para exportar el calendario que te da ${NOMBRE[edit.cal.canal]}. Déjalo vacío para desconectar.`}
                onCerrar={() => setEdit(null)}
                onGuardar={async () => {
                  const previo = edit.cal.url_importar;
                  const nombre = NOMBRE[edit.cal.canal];
                  if (!url.trim()) {
                    if (!previo) return null;
                    const ok = await guardar(() => guardarEnlaceCalendario(edit.cal.id, null, previo), `Desconectaste ${nombre} del cuarto ${edit.cuarto.numero}`);
                    return ok ? null : 'No se pudo guardar. Intenta otra vez.';
                  }
                  const v = validarEnlaceCanal(url, edit.cal.canal);
                  if (!v.ok) return v.error;
                  if (v.valor === previo) return null;
                  const ok = await guardar(
                    () => guardarEnlaceCalendario(edit.cal.id, v.valor, previo),
                    `Conectaste ${nombre} con el cuarto ${edit.cuarto.numero}. En 15 minutos aparecen sus reservas.`,
                  );
                  return ok ? null : 'No se pudo guardar. Intenta otra vez.';
                }}
              >
                <div className="campo">
                  <label htmlFor="cal-url">Enlace de {NOMBRE[edit.cal.canal]}</label>
                  <input
                    id="cal-url"
                    className="input"
                    type="url"
                    inputMode="url"
                    autoComplete="off"
                    autoFocus
                    placeholder={edit.cal.canal === 'booking' ? 'https://ical.booking.com/v1/export?t=…' : 'https://www.airbnb.com/calendar/ical/….ics'}
                    value={url}
                    onChange={(ev) => setUrl(ev.target.value)}
                  />
                </div>
              </HojaCambio>
            )}
          </>
        )}
      />
    </div>
  );
}
