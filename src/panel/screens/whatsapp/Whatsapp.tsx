import { useState, useRef } from 'react';
import '../../styles/whatsapp.css';
import { Ayuda, Para } from '../../ui/Ayuda';
import { atenderConversacion, enlaceWhatsapp, marcarVista, type PorAtender, type useWhatsapp } from '../../data/whatsapp';
import { hace } from '../../lib/format';
import { Aviso, Boton, ErrorCarga, Skeleton } from '../../ui/kit';
import { Icon } from '../../ui/Icon';
import { useToast } from '../../ui/Toast';
import { useFlip } from '../../ui/flip';

type Datos = ReturnType<typeof useWhatsapp>;

/** Clientes de WhatsApp que esperan a una persona y, para la dueña, las ventas cobradas que se anularon. */
export function Whatsapp({ datos }: { datos: Datos }) {
  const { porAtender, anuladas, cargando, error, recargar, refrescar } = datos;
  const toast = useToast();
  const [ocupado, setOcupado] = useState<string | null>(null);

  async function atender(c: PorAtender, devolver: boolean) {
    setOcupado(c.alertaId);
    const r = await atenderConversacion(c.conversacionId, devolver);
    setOcupado(null);
    if (!r.ok) return toast.avisar(r.mensaje);
    toast.avisar(devolver ? 'Listo: el asistente vuelve a responder a este cliente' : 'Marcado como atendido');
    void refrescar();
  }
  async function visto(id: string) {
    setOcupado(id);
    const r = await marcarVista(id);
    setOcupado(null);
    if (!r.ok) return toast.avisar(r.mensaje);
    void refrescar();
  }

  const vacio = porAtender.length === 0 && anuladas.length === 0;
  // Atendido: la tarjeta se va con un fundido y las demás suben (FLIP).
  const atenderRef = useRef<HTMLUListElement>(null);
  useFlip(atenderRef, porAtender);
  return (
    <section className="pantalla pantalla--wa">
      <header className="pantalla__cab">
        <div>
          <h1>WhatsApp</h1>
          <Para pagina="whatsapp" />
          <p className="pantalla__sub">
            {porAtender.length === 0
              ? 'Nadie espera a una persona'
              : porAtender.length === 1
                ? '1 cliente espera que le respondas'
                : `${porAtender.length} clientes esperan que les respondas`}
          </p>
        </div>
        <Ayuda pagina="whatsapp" titulo="WhatsApp" />
      </header>

      {error && vacio ? (
        <ErrorCarga onReintentar={recargar} />
      ) : cargando ? (
        <div className="wa-lista" aria-busy="true" aria-label="Cargando">
          <Skeleton h="9rem" r="22px" />
          <Skeleton h="9rem" r="22px" />
        </div>
      ) : vacio ? (
        <Aviso foto="terraza" icono="libre" titulo="Todo atendido" texto="El asistente responde solo. Si un cliente pide a una persona o escribe desde otro país, aparece aquí al instante." />
      ) : (
        <>
          {porAtender.length > 0 && (
            <ul className="wa-lista" aria-label="Clientes por atender" ref={atenderRef}>
              {porAtender.map((c) => (
                <li key={c.alertaId} data-flip={c.alertaId} className="card wa-card">
                  <div className="wa-card__cab">
                    <span className="wa-card__tel">
                      <Icon name="telefono" /> {c.telefono}
                    </span>
                    {c.extranjero && <span className="wa-tag">Otro país</span>}
                    <span className="wa-card__hora">{hace(c.creadaEn)}</span>
                  </div>
                  <p className="wa-card__msg">{c.mensaje}</p>
                  <div className="wa-card__acciones">
                    <a className="btn btn--primary btn--huge" href={enlaceWhatsapp(c.telefono)} target="_blank" rel="noopener noreferrer">
                      <Icon name="chat" /> Responder en WhatsApp
                    </a>
                    <Boton variante="quiet" disabled={ocupado === c.alertaId} onClick={() => void atender(c, false)}>
                      Ya lo atendí
                    </Boton>
                    {!c.extranjero && (
                      <Boton variante="ghost" disabled={ocupado === c.alertaId} onClick={() => void atender(c, true)}>
                        Que responda el asistente
                      </Boton>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          )}

          {anuladas.length > 0 && (
            <section className="wa-anuladas" aria-labelledby="wa-anuladas">
              <h2 id="wa-anuladas" className="wa-anuladas__titulo">
                <Icon name="alerta" /> Ventas cobradas que se anularon
              </h2>
              <ul className="wa-lista">
                {anuladas.map((a) => (
                  <li key={a.alertaId} className="card wa-card wa-card--anulada">
                    <p className="wa-card__msg">{a.mensaje}</p>
                    <div className="wa-card__acciones">
                      <span className="wa-card__hora">{hace(a.creadaEn)}</span>
                      <Boton variante="quiet" disabled={ocupado === a.alertaId} onClick={() => void visto(a.alertaId)}>
                        Entendido
                      </Boton>
                    </div>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </>
      )}
    </section>
  );
}
