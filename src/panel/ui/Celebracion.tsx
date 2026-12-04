/** Destellos suaves que salen del check de "¡Listo!". Decorativos: el lector de pantalla no los oye. Con menos movimiento no se pintan. */
const DESTELLOS = 8;

export function Celebracion() {
  return (
    <span className="celebra" aria-hidden="true">
      {Array.from({ length: DESTELLOS }, (_, i) => (
        <span key={i} className="celebra__chispa" style={{ ['--giro' as string]: `${(360 / DESTELLOS) * i + 22}deg`, ['--i' as string]: i % 2 }} />
      ))}
    </span>
  );
}
