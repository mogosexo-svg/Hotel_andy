import { dinero } from '../../lib/format';
import { trozosDona, type CategoriaConParte } from './logica';

const COLORES = ['#1a6fb0', '#5db8ee', '#0a1b2e', '#7f93a6', '#b8dbf4', '#3d5a78', '#c3ced8'];
const R = 56;
const LARGO = 2 * Math.PI * R;

/** La parte de cada categoría en una dona. La leyenda dice nombre, porcentaje y monto: el color nunca va solo. */
export function DonaGastos({ cats, total }: { cats: CategoriaConParte[]; total: number }) {
  const trozos = trozosDona(cats);
  let acum = 0;
  return (
    <figure className="card gas-dona">
      <svg viewBox="0 0 160 160" role="img" aria-label="Parte de cada categoría en el total de gastos">
        {/* El aro entra girando un cuarto de vuelta y cada trozo aparece en orden (solo transform y opacity). */}
        <g className="gas-dona__aro">
          <g transform="rotate(-90 80 80)" fill="none" strokeWidth="26">
            {trozos.map((t, i) => {
              const largo = (t.total / total) * LARGO;
              const el = (
                <circle key={t.clave} className="gas-dona__trozo" style={{ ['--i' as string]: i }} cx="80" cy="80" r={R} stroke={COLORES[i % COLORES.length]} strokeDasharray={`${Math.max(0, largo - 2)} ${LARGO}`} strokeDashoffset={-acum} />
              );
              acum += largo;
              return el;
            })}
          </g>
        </g>
        <text x="80" y="76" textAnchor="middle" className="gas-dona__t1">
          Total
        </text>
        <text x="80" y="98" textAnchor="middle" className="gas-dona__t2">
          {dinero(total)}
        </text>
      </svg>
      <ul className="gas-dona__ley">
        {trozos.map((t, i) => (
          <li key={t.clave}>
            <i style={{ background: COLORES[i % COLORES.length] }} aria-hidden="true" />
            <span>{t.etiqueta}</span>
            <b>{String(t.pct).replace('.', ',')} %</b>
          </li>
        ))}
      </ul>
      {/* La tabla va dentro de un div: una tabla no se encoge a 1 px y estiraba la página con un scroll vacío. */}
      <div className="sr-only">
        <table>
          <caption>Gastos por categoría</caption>
          <thead>
            <tr>
              <th>Categoría</th>
              <th>Total</th>
              <th>Parte</th>
            </tr>
          </thead>
          <tbody>
            {trozos.map((t) => (
              <tr key={t.clave}>
                <td>{t.etiqueta}</td>
                <td>{dinero(t.total, true)}</td>
                <td>{String(t.pct).replace('.', ',')} %</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </figure>
  );
}
