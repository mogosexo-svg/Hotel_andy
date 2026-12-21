import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import './styles/tokens.css';
import './styles/base.css';
import './styles/shell.css';
import './styles/screens.css';
import './styles/inicio.css';
import { SesionProvider, useSesion, usePerfil } from './data/sesion';
import { CuartosProvider, useCuartos } from './data/cuartos';
import { ToastProvider } from './ui/Toast';
import { Aviso, Hoja, Skeleton } from './ui/kit';
import { Icon } from './ui/Icon';
import { Paleta } from './ui/Paleta';
import { Fab } from './ui/Fab';
import { accionesFab, type AccionFab } from './lib/fab';
import { pedirAccionInsumos } from './data/insumos';
import { pedirPestanaReservas } from './data/reservas';
import { Avisos, type AvisoItem } from './ui/Avisos';
import { supabase } from '../lib/supabase';
import { Login } from './screens/Login';
import { Inicio } from './screens/Inicio';
import { Mapa } from './screens/Mapa';
import { Reservas } from './screens/reservas/Reservas';
import { Limpieza } from './screens/Limpieza';
import { Inventario } from './screens/Inventario';
import { Config } from './screens/config/Config';
import { Comprobantes } from './screens/comprobantes/Comprobantes';
import { Caja } from './screens/caja/Caja';
import { Admin } from './screens/admin/Admin';
import { Gastos } from './screens/gastos/Gastos';
import { useComprobantes } from './data/comprobantes';
import { useWhatsapp } from './data/whatsapp';
import { Whatsapp } from './screens/whatsapp/Whatsapp';
import { useAlertaCaja } from './data/caja';
import { paginaDeHash, paginaInicial, paginasDe, type Pagina } from './nav';
import { opera, ROL_PALABRA } from './lib/estados';
import type { FotosPanel } from './fotos';
import { FotosProvider } from './ui/Foto';
// Al final: lo fácil (letra grande, icono + palabra) manda sobre los estilos de cada pantalla.
import './styles/facil.css';

export default function App({ fotos = {} }: { fotos?: FotosPanel }) {
  return (
    <div className="panel">
      <FotosProvider fotos={fotos}>
        <ToastProvider>
          <SesionProvider>
            <Puerta />
          </SesionProvider>
        </ToastProvider>
      </FotosProvider>
    </div>
  );
}

function Puerta() {
  const { fase, reintentar, salir } = useSesion();
  if (fase === 'cargando')
    return (
      <div className="arranque" aria-busy="true" aria-label="Cargando">
        <Skeleton h="3rem" w="12rem" />
        <Skeleton h="8rem" />
        <Skeleton h="8rem" />
      </div>
    );
  if (fase === 'fuera') return <Login />;
  if (fase === 'error')
    return (
      <Aviso
        error
        icono="alerta"
        titulo="No pudimos abrir el panel"
        texto="Parece que no hay buena señal. Intenta otra vez."
        accion={{ texto: 'Intentar otra vez', onClick: reintentar, icono: 'recargar' }}
      />
    );
  if (fase === 'sin_hotel')
    return (
      <Aviso
        icono="alerta"
        titulo="Tu usuario aún no tiene un hotel"
        texto="Pídele a la dueña que te agregue al hotel y vuelve a entrar."
        accion={{ texto: 'Salir', onClick: () => void salir(), icono: 'salir' }}
      />
    );
  return (
    <CuartosProvider>
      <Shell />
    </CuartosProvider>
  );
}

/** Alertas de stock abiertas; se vuelve a pedir con cada cambio en vivo. */
function useStockBajo(hotelId: string, tick: number, activo: boolean) {
  const [n, setN] = useState(0);
  useEffect(() => {
    if (!activo) return;
    let vivo = true;
    void supabase
      .from('alertas')
      .select('id', { count: 'exact', head: true })
      .eq('hotel_id', hotelId)
      .eq('tipo', 'stock_bajo')
      .is('resuelta_en', null)
      .then(({ count }) => vivo && setN(count ?? 0));
    return () => {
      vivo = false;
    };
  }, [hotelId, tick, activo]);
  return n;
}

function Shell() {
  const perfil = usePerfil();
  const { salir } = useSesion();
  const { cuartos, abrirCuarto, tick } = useCuartos();
  const paginas = useMemo(() => paginasDe(perfil.rol), [perfil.rol]);
  const [pagina, setPagina] = useState<Pagina>(() => paginaDeHash(window.location.hash, perfil.rol));
  const [paleta, setPaleta] = useState(false);
  const [masAbierto, setMasAbierto] = useState(false);
  // Sube para volver a montar la pantalla cuando el "+" pide algo a la pantalla en la que ya estás.
  const [remonta, setRemonta] = useState(0);
  // Dirección de la transición entre pantallas: hacia adelante entra desde la derecha, hacia atrás desde la izquierda.
  const [dx, setDx] = useState(0);
  const pagActual = useRef(pagina);
  const mover = useCallback(
    (nueva: Pagina) => {
      const orden = paginas.map((p) => p.id);
      setDx(Math.sign(orden.indexOf(nueva) - orden.indexOf(pagActual.current)) * 28);
      pagActual.current = nueva;
      setPagina(nueva);
    },
    [paginas],
  );

  // "Cómo está el hotel" es una vista de Inicio (no una sección del menú): entra por la derecha y "Volver al inicio" la cierra.
  const [detalle, setDetalle] = useState(false);
  const verDetalle = useCallback((v: boolean) => {
    setDx(v ? 28 : -28);
    setDetalle(v);
    window.scrollTo({ top: 0 });
  }, []);

  const ir = useCallback(
    (p: Pagina) => {
      if (window.location.hash !== `#/${p}`) window.history.pushState(null, '', `#/${p}`);
      mover(p);
      if (detalle) setDx(-28);
      setDetalle(false);
      setMasAbierto(false);
      window.scrollTo({ top: 0 });
    },
    [mover, detalle],
  );

  const elegirFab = useCallback(
    (id: AccionFab) => {
      const destino = accionesFab(perfil.rol, paginas.map((p) => p.id)).find((a) => a.id === id)?.pagina;
      if (!destino) return;
      if (id === 'venta') pedirAccionInsumos('venta');
      else if (id === 'reserva') pedirPestanaReservas('nueva');
      else if (id === 'pago') pedirPestanaReservas('cobrar');
      else if (id === 'checkin') pedirPestanaReservas('llegadas');
      abrirCuarto(null);
      if (pagActual.current === destino) setRemonta((n) => n + 1);
      ir(destino);
    },
    [perfil.rol, paginas, abrirCuarto, ir],
  );

  // Una dirección que este rol no puede abrir (por ejemplo #/admin en recepción) se corrige en la barra.
  useEffect(() => {
    const h = window.location.hash;
    if (h && h !== `#/${pagina}`) window.history.replaceState(null, '', `#/${pagina}`);
  }, [pagina]);

  useEffect(() => {
    const onHash = () => {
      const p = paginaDeHash(window.location.hash, perfil.rol);
      // A mano en la barra: si esa dirección no le toca a este rol, se corrige aunque ya esté en esa pantalla.
      if (window.location.hash !== `#/${p}`) window.history.replaceState(null, '', `#/${p}`);
      mover(p);
    };
    window.addEventListener('popstate', onHash);
    return () => window.removeEventListener('popstate', onHash);
  }, [perfil.rol, mover]);

  useEffect(() => {
    if (perfil.rol === 'limpieza') return;
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setPaleta((v) => !v);
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [perfil.rol]);

  const gestiona = opera(perfil.rol);
  const inicio = paginaInicial(perfil.rol);
  const porLimpiar = cuartos.filter((c) => c.estado === 'por_limpiar').length;
  const stockBajo = useStockBajo(perfil.hotelId, tick, gestiona);
  const comprobantes = useComprobantes(gestiona);
  const porRevisar = comprobantes.lista.length;
  const alertasCaja = useAlertaCaja(gestiona);
  const whatsapp = useWhatsapp(gestiona);
  const porAtender = whatsapp.total;
  const turnoCaja = alertasCaja.some((a) => a.caja_turno === 'noche') ? 'noche' : alertasCaja.length ? 'tarde' : null;
  const avisos: AvisoItem[] = [
    { id: 'limpiar', n: porLimpiar, texto: porLimpiar === 1 ? 'habitación por limpiar' : 'habitaciones por limpiar', icono: 'por_limpiar', ir: () => ir('limpieza') },
    ...(gestiona
      ? [
          { id: 'comprobantes', n: porRevisar, texto: porRevisar === 1 ? 'comprobante por revisar' : 'comprobantes por revisar', icono: 'factura' as const, ir: () => ir('comprobantes') },
          { id: 'whatsapp', n: porAtender, texto: porAtender === 1 ? 'aviso de WhatsApp por atender' : 'avisos de WhatsApp por atender', icono: 'chat' as const, ir: () => ir('whatsapp') },
          { id: 'caja', n: alertasCaja.length, texto: turnoCaja === 'noche' ? 'cierre de caja pendiente (la noche)' : 'cierre de caja pendiente', icono: 'caja' as const, ir: () => ir('caja') },
          { id: 'stock', n: stockBajo, texto: stockBajo === 1 ? 'insumo se está acabando' : 'insumos se están acabando', icono: 'inventario' as const, ir: () => ir('inventario') },
        ]
      : []),
  ];
  const solo = paginas.length === 1;
  // "Volver al inicio" lleva a la primera pantalla de cada rol (finanzas: Administración).
  const volver = perfil.rol === 'finanzas' ? pagina !== inicio : paginas.some((p) => p.id === 'inicio') && (pagina !== 'inicio' || detalle);
  // En móvil caben 5 pestañas con toques de 48 px: con más, 4 principales + "Más".
  const principales = paginas.length > 5 ? 4 : paginas.length;
  const extras = paginas.slice(principales);
  const avisosDe: Partial<Record<Pagina, number>> = { limpieza: porLimpiar, comprobantes: porRevisar, whatsapp: porAtender, caja: alertasCaja.length };
  const masAvisos = extras.reduce((n, p) => n + (avisosDe[p.id] ?? 0), 0);
  const extraActiva = extras.some((p) => p.id === pagina);
  const iniciales = perfil.nombre
    .split(/\s+/)
    .filter((x) => /^\p{L}/u.test(x))
    .slice(0, 2)
    .map((x) => x[0])
    .join('')
    .toUpperCase();

  return (
    <div className={`shell ${solo ? 'shell--solo' : ''}`}>
      {!solo && (
        <nav className="riel" aria-label="Secciones" style={{ ['--n-d' as string]: paginas.length }}>
          <a
            href={`#/${paginas[0].id}`}
            className="riel__marca"
            aria-label="Hotel Andy, ir al inicio"
            onClick={(e) => {
              e.preventDefault();
              ir(paginas[0].id);
            }}
          >
            <span className="logo">
              <Icon name="onda" />
            </span>
            <span className="marca">Hotel Andy</span>
          </a>
          <ul
            style={{
              ['--n' as string]: principales + (extras.length ? 1 : 0),
              ['--i-m' as string]: extraActiva ? principales : Math.max(0, paginas.findIndex((p) => p.id === pagina)),
              ['--i-d' as string]: Math.max(0, paginas.findIndex((p) => p.id === pagina)),
            }}
          >
            {paginas.map((p, i) => (
              <li key={p.id} className={i >= principales ? 'riel__extra' : undefined}>
                <a
                  href={`#/${p.id}`}
                  className="riel__item"
                  aria-current={pagina === p.id ? 'page' : undefined}
                  onClick={(e) => {
                    e.preventDefault();
                    ir(p.id);
                  }}
                >
                  <span className="riel__ico">
                    <Icon name={p.icono} />
                    {p.id === 'limpieza' && porLimpiar > 0 && (
                      <span className="riel__punto" aria-label={`${porLimpiar} por limpiar`}>
                        {porLimpiar}
                      </span>
                    )}
                    {p.id === 'caja' && alertasCaja.length > 0 && (
                      <span className="riel__punto" aria-label="Toca cerrar la caja">
                        {alertasCaja.length}
                      </span>
                    )}
                    {p.id === 'comprobantes' && porRevisar > 0 && (
                      <span className="riel__punto" aria-label={`${porRevisar} por revisar`}>
                        {porRevisar}
                      </span>
                    )}
                    {p.id === 'whatsapp' && porAtender > 0 && (
                      <span className="riel__punto" aria-label={`${porAtender} por atender`}>
                        {porAtender}
                      </span>
                    )}
                  </span>
                  <span>{p.texto}</span>
                </a>
              </li>
            ))}
            {extras.length > 0 && (
              <li className="riel__mas">
                <button
                  type="button"
                  className="riel__item"
                  aria-current={extraActiva ? 'page' : undefined}
                  aria-haspopup="dialog"
                  onClick={() => setMasAbierto(true)}
                >
                  <span className="riel__ico">
                    <Icon name="mas" />
                    {masAvisos > 0 && (
                      <span className="riel__punto" aria-label={`${masAvisos} avisos en las demás secciones`}>
                        {masAvisos}
                      </span>
                    )}
                  </span>
                  <span>Más</span>
                </button>
              </li>
            )}
          </ul>
          <button type="button" className="riel__salir" onClick={() => void salir()}>
            <Icon name="salir" />
            <span>Salir</span>
          </button>
        </nav>
      )}

      <div className="shell__cuerpo">
        <header className="barra-sup">
          <p className={`barra-sup__marca ${solo ? 'is-fija' : ''}`}>
            <span className="logo">
              <Icon name="onda" />
            </span>
            <span className="marca">Hotel Andy</span>
          </p>
          {volver && (
            <a
              href={`#/${inicio}`}
              className="volver-inicio"
              onClick={(e) => {
                e.preventDefault();
                ir(inicio);
              }}
            >
              <Icon name="inicio" />
              Volver al inicio
            </a>
          )}
          {(gestiona || perfil.rol === 'finanzas') && (
            <button type="button" className="buscador" onClick={() => setPaleta(true)} aria-label={gestiona ? 'Buscar una habitación o ir a una sección' : 'Ir a una sección'}>
              <Icon name="buscar" size="sm" />
              <span className="buscador__corto">Buscar</span>
              <span className="buscador__txt">{gestiona ? 'Buscar una habitación o una sección' : 'Ir a una sección'}</span>
              <kbd>Ctrl K</kbd>
            </button>
          )}
          <div className="barra-sup__der">
            {gestiona && <Avisos avisos={avisos} />}
            <div className="yo">
              <span className="yo__ini" aria-hidden="true">
                {iniciales}
              </span>
              <span className="yo__txt">
                <strong>{perfil.nombre}</strong>
                <span>{ROL_PALABRA[perfil.rol]}</span>
              </span>
            </div>
            <button type="button" className={`icono-btn barra-sup__salir ${solo ? 'is-fija' : ''}`} onClick={() => void salir()} aria-label="Salir">
              <Icon name="salir" />
              <span className="barra-sup__salir-txt">Salir</span>
            </button>
          </div>
        </header>

      <main className="contenido" id="contenido" style={{ ['--dx' as string]: `${dx}px` }}>
        {pagina === 'inicio' && <Inicio key={remonta} ir={ir} porRevisar={porRevisar} cierre={turnoCaja} detalle={detalle} onDetalle={verDetalle} />}
        {pagina === 'cuartos' && <Mapa key={remonta} />}
        {pagina === 'reservas' && <Reservas key={remonta} />}
        {pagina === 'comprobantes' && <Comprobantes datos={comprobantes} />}
        {pagina === 'whatsapp' && <Whatsapp datos={whatsapp} />}
        {pagina === 'caja' && <Caja ir={ir} />}
        {pagina === 'admin' && <Admin ir={ir} />}
        {pagina === 'gastos' && <Gastos />}
        {pagina === 'limpieza' && <Limpieza />}
        {pagina === 'inventario' && <Inventario key={remonta} />}
        {pagina === 'config' && <Config />}
      </main>
      <Fab acciones={accionesFab(perfil.rol, paginas.map((p) => p.id))} onElegir={elegirFab} />
      </div>

      {masAbierto && (
        <Hoja titulo="Más" onCerrar={() => setMasAbierto(false)}>
          <ul className="mas-lista">
            {extras.map((p) => (
              <li key={p.id}>
                <a
                  href={`#/${p.id}`}
                  className="mas-lista__item"
                  aria-current={pagina === p.id ? 'page' : undefined}
                  onClick={(e) => {
                    e.preventDefault();
                    ir(p.id);
                  }}
                >
                  <Icon name={p.icono} />
                  {p.texto}
                </a>
              </li>
            ))}
          </ul>
        </Hoja>
      )}

      {paleta && (
        <Paleta
          paginas={paginas}
          soloNavegar={!gestiona}
          onIr={(p) => {
            ir(p);
            if (p !== 'cuartos') abrirCuarto(null);
          }}
          onCerrar={() => setPaleta(false)}
        />
      )}
    </div>
  );
}
