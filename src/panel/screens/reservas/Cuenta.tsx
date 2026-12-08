import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import "../../styles/insumos.css";
import "../../styles/reporte.css";
import "../../styles/cuenta.css";
import type { CuentaReserva } from "../../data/acciones";
import { useOperaciones, type ReservaVista } from "../../data/reservas";
import { useInsumos } from "../../data/insumos";
import { usePerfil } from "../../data/sesion";
import { dinero as dineroCorto, fechaCorta, numero } from "../../lib/format";
import { Icon } from "../../ui/Icon";
import { Boton, Skeleton } from "../../ui/kit";
import { useToast } from "../../ui/Toast";
import { BuscadorProducto, Stepper } from "../insumos/piezas";
import {
  hayPendientes,
  marcaItem,
  montoACentavos,
  pendientesDe,
  resumenCuenta,
  sePuedeQuitar,
  quitarPideMotivo,
  type ItemCuenta,
} from "./logica";

// En la cuenta todo lleva centavos, como en la factura.
const dinero = (c: number | null | undefined) => dineroCorto(c, true);

type Modo = "ver" | "cargo" | "cobrar" | { quitar: ItemCuenta };
type Medio = "efectivo" | "transferencia" | "tarjeta";
export type Datos = {
  documento: string | null;
  telefono: string | null;
  email: string | null;
};

const ATAJOS = ["Toalla extraviada", "Llave perdida", "Daño", "Excedente"];

function Marca({ i }: { i: ItemCuenta }) {
  const m = marcaItem(i);
  if (!m) return null;
  return m === "pagado" ? (
    <span className="chip e-libre">
      <Icon name="check" />
      Pagado
    </span>
  ) : (
    <span className="chip e-por_limpiar">
      <Icon name="alerta" />
      Por cobrar
    </span>
  );
}

function Factura({
  r,
  numeroCuarto,
  datos,
  cuenta,
  imprimir,
  onQuitar,
}: {
  r: ReservaVista;
  numeroCuarto: string;
  datos: Datos | null;
  cuenta: CuentaReserva;
  imprimir?: boolean;
  onQuitar?: (i: ItemCuenta) => void;
}) {
  const { hotel } = usePerfil();
  const { total, pagado, falta } = resumenCuenta(cuenta);
  return (
    <div className={`cta ${imprimir ? "cta--imp" : ""}`}>
      <header className="cta-cab">
        {imprimir && (
          <>
            <h1>Cuenta del huésped</h1>
            <p className="cta-hotel">{hotel.nombre}</p>
          </>
        )}
        <p className="cta-quien">{r.huesped ?? "Sin nombre"}</p>
        <dl className="cta-datos">
          {datos?.documento && (
            <div>
              <dt>Cédula</dt>
              <dd>{datos.documento}</dd>
            </div>
          )}
          {datos?.telefono && (
            <div>
              <dt>Teléfono</dt>
              <dd>{datos.telefono}</dd>
            </div>
          )}
          {datos?.email && (
            <div>
              <dt>Correo</dt>
              <dd>{datos.email}</dd>
            </div>
          )}
          <div>
            <dt>Habitación</dt>
            <dd>{numeroCuarto}</dd>
          </div>
          <div>
            <dt>Estadía</dt>
            <dd>
              {fechaCorta(r.entrada)} al {fechaCorta(r.salida)}
            </dd>
          </div>
          <div>
            <dt>Reserva</dt>
            <dd>{r.codigo}</dd>
          </div>
        </dl>
      </header>

      <table className="cta-tabla">
        <thead>
          <tr>
            <th scope="col">Concepto</th>
            <th scope="col" className="cta-num">
              Cant.
            </th>
            <th scope="col" className="cta-num">
              P. unit.
            </th>
            <th scope="col" className="cta-num">
              Total
            </th>
          </tr>
        </thead>
        <tbody>
          {cuenta.items.map((i, n) => (
            <tr key={i.id ?? `h${n}`}>
              <th scope="row">
                <div className="cta-concepto">
                  {i.concepto}
                  <span className="cta-marca">
                    <Marca i={i} />
                    {!imprimir && onQuitar && sePuedeQuitar(i) && (
                      <button
                        type="button"
                        className="cta-quitar"
                        onClick={() => onQuitar(i)}
                        aria-label={`Quitar ${i.concepto} de la cuenta`}
                      >
                        <Icon name="cerrar" size="sm" />
                        Quitar
                      </button>
                    )}
                  </span>
                </div>
              </th>
              <td className="cta-num">{numero(i.cantidad)}</td>
              <td className="cta-num">{dinero(i.precio_unitario)}</td>
              <td className="cta-num cta-fuerte">{dinero(i.total)}</td>
            </tr>
          ))}
        </tbody>
      </table>

      <dl className="cta-totales">
        <div>
          <dt>Subtotal</dt>
          <dd>{dinero(cuenta.subtotal)}</dd>
        </div>
        <div>
          <dt>IVA</dt>
          <dd>{dinero(cuenta.iva)}</dd>
        </div>
        <div className="cta-totales__total">
          <dt>Total</dt>
          <dd>{dinero(total)}</dd>
        </div>
        <div>
          <dt>Pagado</dt>
          <dd>{dinero(pagado)}</dd>
        </div>
      </dl>
      <p className={`cta-falta ${falta === 0 ? "cta-falta--ok" : ""}`}>
        <span>
          {falta === 0 && <Icon name="check" />}
          Falta
        </span>
        <b>{dinero(falta)}</b>
      </p>

      {imprimir && (
        <footer className="rep-pie">
          Impreso el{" "}
          {new Intl.DateTimeFormat("es-EC", {
            timeZone: "America/Guayaquil",
            dateStyle: "long",
            timeStyle: "short",
            hour12: false,
          }).format(new Date())}
        </footer>
      )}
    </div>
  );
}

interface Props {
  r: ReservaVista;
  numeroCuarto: string;
  cuenta: CuentaReserva | null | undefined;
  inicial?: "cobrar";
  /** Después de cualquier cambio: recarga la cuenta, el calendario y Por cobrar. */
  onCambio: () => void;
  onAtras: () => void;
}

export function Cuenta({
  r,
  numeroCuarto,
  cuenta,
  inicial,
  onCambio,
  onAtras,
}: Props) {
  const ops = useOperaciones();
  const [modo, setModo] = useState<Modo>("ver");
  const [datos, setDatos] = useState<Datos | null>(null);
  const huespedId = r.huespedId;

  useEffect(() => {
    if (huespedId) void ops.huesped(huespedId).then(setDatos);
  }, [ops, huespedId]);
  const pendientes = cuenta ? pendientesDe(cuenta.items) : 0;
  const hay = cuenta ? hayPendientes(cuenta.items) : false;
  // Desde "Por cobrar" se abre directo en el cobro, en cuanto llega la cuenta.
  useEffect(() => {
    if (inicial === "cobrar" && hay) setModo("cobrar");
  }, [inicial, hay]);

  const ver = () => setModo("ver");
  const hecho = () => {
    onCambio();
    ver();
  };

  if (cuenta === undefined)
    return (
      <div className="pila" aria-busy="true" aria-label="Cargando la cuenta">
        <Skeleton h="14rem" />
      </div>
    );
  if (cuenta === null)
    return (
      <p className="rv-ayuda">
        No pudimos traer la cuenta. Cierra y vuelve a abrir.
      </p>
    );

  if (modo === "cargo")
    return <FormCargo reserva={r.id} onAtras={ver} onHecho={hecho} />;
  if (modo === "cobrar")
    return (
      <FormCobrar
        reserva={r.id}
        pendientes={pendientes}
        onAtras={ver}
        onHecho={hecho}
      />
    );
  if (typeof modo === "object")
    return <FormQuitar item={modo.quitar} onAtras={ver} onHecho={hecho} />;

  return (
    <div className="pila">
      <Factura
        r={r}
        numeroCuarto={numeroCuarto}
        datos={datos}
        cuenta={cuenta}
        onQuitar={(i) => setModo({ quitar: i })}
      />
      <div className="hoja__acciones">
        {hay && (
          <Boton huge icono="dinero" onClick={() => setModo("cobrar")}>
            Cobrar pendientes · {dinero(pendientes)}
          </Boton>
        )}
        {r.estado !== "cancelada" && (
          <Boton
            variante={hay ? "quiet" : "primary"}
            icono="mas"
            onClick={() => setModo("cargo")}
          >
            Agregar cargo
          </Boton>
        )}
        <Boton variante="quiet" icono="factura" onClick={() => window.print()}>
          Imprimir
        </Boton>
        <Boton variante="ghost" onClick={onAtras}>
          Volver
        </Boton>
      </div>
      {createPortal(
        <div className="rep-print cta-print">
          <Factura
            r={r}
            numeroCuarto={numeroCuarto}
            datos={datos}
            cuenta={cuenta}
            imprimir
          />
        </div>,
        document.body,
      )}
    </div>
  );
}

/* ---------- Agregar cargo ---------- */
function FormCargo({
  reserva,
  onAtras,
  onHecho,
}: {
  reserva: string;
  onAtras: () => void;
  onHecho: () => void;
}) {
  const ops = useOperaciones();
  const toast = useToast();
  const [concepto, setConcepto] = useState("");
  const [precio, setPrecio] = useState("");
  const [cantidad, setCantidad] = useState(1);
  const [inventario, setInventario] = useState(false);
  const [producto, setProducto] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);
  const centavos = montoACentavos(precio);

  async function enviar(e: { preventDefault(): void }) {
    e.preventDefault();
    const c = concepto.trim();
    if (!c) return setError("Escribe qué se está cobrando.");
    if (!centavos) return setError("Escribe el precio, por ejemplo 10 o 2,50.");
    if (!(cantidad > 0))
      return setError("La cantidad tiene que ser mayor que 0.");
    if (inventario && !producto)
      return setError("Elige el producto del inventario.");
    setError(null);
    setEnviando(true);
    const res = await ops.agregarCargo(
      reserva,
      c,
      centavos,
      cantidad,
      inventario && producto ? producto : undefined,
    );
    setEnviando(false);
    if (!res.ok) return setError(res.mensaje);
    toast.avisar(
      `Cargo agregado: ${c} ${dinero(Math.round(centavos * cantidad))}`,
    );
    onHecho();
  }

  return (
    <form className="pila" onSubmit={(e) => void enviar(e)} noValidate>
      <div className="campo">
        <label htmlFor="cg-concepto">¿Qué se cobra?</label>
        <div className="rv-atajos">
          {ATAJOS.map((a) => (
            <button
              key={a}
              type="button"
              className="filtro"
              aria-pressed={concepto === a}
              onClick={() => setConcepto(a)}
            >
              {a}
            </button>
          ))}
        </div>
        <input
          id="cg-concepto"
          className="input"
          maxLength={80}
          autoComplete="off"
          value={concepto}
          onChange={(e) => setConcepto(e.target.value)}
        />
      </div>
      <div className="campo">
        <label htmlFor="cg-precio">Precio de cada uno (dólares)</label>
        <div className="rv-dinero">
          <span aria-hidden="true">$</span>
          <input
            id="cg-precio"
            className="input"
            inputMode="decimal"
            autoComplete="off"
            value={precio}
            onChange={(e) => setPrecio(e.target.value)}
          />
        </div>
      </div>
      <div className="campo">
        <span className="campo__etiqueta">Cantidad</span>
        <Stepper
          valor={cantidad}
          onChange={setCantidad}
          etiqueta={concepto.trim() || "cargo"}
        />
      </div>
      {centavos != null && cantidad > 0 && (
        <p className="hoja__aviso">
          Se suma a la cuenta: <b>{dinero(Math.round(centavos * cantidad))}</b>
        </p>
      )}
      <label className={`opcion ${inventario ? "is-on" : ""}`}>
        <input
          type="checkbox"
          checked={inventario}
          onChange={(e) => {
            setInventario(e.target.checked);
            if (!e.target.checked) setProducto(null);
          }}
        />
        <span>Es del inventario (descontar)</span>
        {inventario && <Icon name="check" size="sm" />}
      </label>
      {inventario && <ProductoCargo valor={producto} onElegir={setProducto} />}
      {error && (
        <p className="campo__error" role="alert">
          {error}
        </p>
      )}
      <div className="hoja__acciones">
        <Boton type="submit" huge icono="mas" cargando={enviando}>
          Agregar cargo
        </Boton>
        <Boton variante="quiet" onClick={onAtras}>
          Volver
        </Boton>
      </div>
    </form>
  );
}

/** Solo se monta con la casilla marcada: así la cuenta no carga todo el inventario por gusto. */
function ProductoCargo({
  valor,
  onElegir,
}: {
  valor: string | null;
  onElegir: (id: string | null) => void;
}) {
  const { prods } = useInsumos();
  if (prods === null) return <Skeleton h="3.5rem" />;
  return (
    <BuscadorProducto
      prods={prods}
      valor={valor}
      etiqueta="Producto del inventario"
      onElegir={(p) => onElegir(p.id)}
      onLimpiar={() => onElegir(null)}
    />
  );
}

/* ---------- Quitar (pide motivo, opcional) ---------- */
function FormQuitar({
  item,
  onAtras,
  onHecho,
}: {
  item: ItemCuenta;
  onAtras: () => void;
  onHecho: () => void;
}) {
  const ops = useOperaciones();
  const toast = useToast();
  const [motivo, setMotivo] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);
  const pideMotivo = quitarPideMotivo(item);

  async function quitar(e: { preventDefault(): void }) {
    e.preventDefault();
    if (!item.id) return;
    if (pideMotivo && !motivo.trim()) return setError("Escribe por qué se quita: ya estaba cobrado");
    setEnviando(true);
    const res = await ops.anularConsumo(item.id, motivo);
    setEnviando(false);
    if (!res.ok) return setError(res.mensaje);
    toast.avisar(`Quitaste ${item.concepto} de la cuenta`);
    onHecho();
  }
  return (
    <form className="pila" onSubmit={(e) => void quitar(e)} noValidate>
      <p className="hoja__aviso">
        ¿Quitar <b>{item.concepto}</b> ({dinero(item.total)}) de la cuenta? Si
        era del inventario, el producto vuelve al stock.
        {pideMotivo && (
          <>
            {" "}
            <b>Ya estaba cobrado:</b> devuelve el dinero al huésped. La dueña recibe un aviso con el motivo.
          </>
        )}
      </p>
      <div className="campo">
        <label htmlFor="qt-motivo">{pideMotivo ? "Motivo (obligatorio)" : "Motivo (si quieres anotarlo)"}</label>
        <input
          id="qt-motivo"
          className="input"
          maxLength={200}
          autoComplete="off"
          value={motivo}
          onChange={(e) => setMotivo(e.target.value)}
        />
      </div>
      {error && (
        <p className="campo__error" role="alert">
          {error}
        </p>
      )}
      <div className="hoja__acciones">
        <Boton
          type="submit"
          huge
          variante="danger"
          icono="cerrar"
          cargando={enviando}
        >
          Sí, quitar
        </Boton>
        <Boton variante="quiet" onClick={onAtras}>
          No, volver
        </Boton>
      </div>
    </form>
  );
}

/* ---------- Cobrar pendientes ---------- */
function FormCobrar({
  reserva,
  pendientes,
  onAtras,
  onHecho,
}: {
  reserva: string;
  pendientes: number;
  onAtras: () => void;
  onHecho: () => void;
}) {
  const ops = useOperaciones();
  const toast = useToast();
  const [medio, setMedio] = useState<Medio>("efectivo");
  const [error, setError] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);

  async function cobrar(e: { preventDefault(): void }) {
    e.preventDefault();
    setError(null);
    setEnviando(true);
    const res = await ops.cobrarPendientes(reserva, medio);
    setEnviando(false);
    if (!res.ok) return setError(res.mensaje);
    toast.avisar(
      `Cobraste ${dinero(res.valor)} en ${medio === "tarjeta" ? "con tarjeta" : "en " + medio}`,
    );
    onHecho();
  }
  return (
    <form className="pila" onSubmit={(e) => void cobrar(e)} noValidate>
      <p className="hoja__aviso">
        Consumos y cargos por cobrar: <b>{dinero(pendientes)}</b>. El hospedaje
        se cobra aparte con “Registrar pago”.
      </p>
      <fieldset className="opciones">
        <legend className="campo__etiqueta">¿Cómo pagó?</legend>
        {(
          [
            ["efectivo", "Efectivo"],
            ["transferencia", "Transferencia"],
            ["tarjeta", "Tarjeta"],
          ] as const
        ).map(([v, t]) => (
          <label key={v} className={`opcion ${medio === v ? "is-on" : ""}`}>
            <input
              type="radio"
              name="medio-cobro"
              checked={medio === v}
              onChange={() => setMedio(v)}
            />
            <span>{t}</span>
            {medio === v && <Icon name="check" size="sm" />}
          </label>
        ))}
      </fieldset>
      {error && (
        <p className="campo__error" role="alert">
          {error}
        </p>
      )}
      <div className="hoja__acciones">
        <Boton type="submit" huge icono="dinero" cargando={enviando}>
          Cobrar {dinero(pendientes)}
        </Boton>
        <Boton variante="quiet" onClick={onAtras}>
          Volver
        </Boton>
      </div>
    </form>
  );
}
