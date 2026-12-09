import { useState } from 'react';
import { Ayuda, Para } from '../../ui/Ayuda';
import '../../styles/config.css';
import { usePerfil } from '../../data/sesion';
import { Aviso } from '../../ui/kit';
import { Precios } from './Precios';
import { Temporadas } from './Temporadas';
import { Reglas } from './Reglas';
import { Usuarios } from './Usuarios';
import { PlanCuenta } from './PlanCuenta';
import { Nfc } from './Nfc';
import { Calendarios } from './Calendarios';

const SECCIONES = [
  { id: 'precios', texto: 'Precios' },
  { id: 'temporada', texto: 'Temporada alta' },
  { id: 'reglas', texto: 'Reglas del hotel' },
  { id: 'usuarios', texto: 'Usuarios' },
  { id: 'plan', texto: 'Plan y cuenta' },
  { id: 'calendarios', texto: 'Calendarios' },
  { id: 'nfc', texto: 'Placas NFC' },
] as const;
type Seccion = (typeof SECCIONES)[number]['id'];

/** Configuración: solo la dueña. La base también lo exige (RLS). */
export function Config() {
  const { rol } = usePerfil();
  const [sec, setSec] = useState<Seccion>('precios');
  if (rol !== 'duena') return <Aviso icono="llave" titulo="Esta parte es solo para la dueña" />;

  return (
    <section className="pantalla">
      <header className="pantalla__cab">
        <div>
          <h1>Ajustes del hotel</h1>
          <Para pagina="config" />
          <p className="pantalla__sub">Cada cambio se guarda al momento y puedes deshacerlo.</p>
        </div>
        <Ayuda pagina="config" titulo="Ajustes" />
      </header>

      <div className="cfg">
        <nav className="cfg-menu" aria-label="Secciones de ajustes">
          <ul>
            {SECCIONES.map((s) => (
              <li key={s.id}>
                <button
                  type="button"
                  className="cfg-menu__item"
                  aria-current={sec === s.id ? 'page' : undefined}
                  onClick={() => setSec(s.id)}
                >
                  {s.texto}
                </button>
              </li>
            ))}
          </ul>
        </nav>
        <div className="cfg-cuerpo" key={sec}>
          {sec === 'precios' && <Precios irA={setSec} />}
          {sec === 'temporada' && <Temporadas />}
          {sec === 'reglas' && <Reglas />}
          {sec === 'usuarios' && <Usuarios />}
          {sec === 'plan' && <PlanCuenta />}
          {sec === 'calendarios' && <Calendarios />}
          {sec === 'nfc' && <Nfc />}
        </div>
      </div>
    </section>
  );
}
