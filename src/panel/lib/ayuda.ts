import type { FotoClave } from '../fotos';
import type { Pagina } from '../nav';
import type { IconoNombre } from '../ui/Icon';

export interface PasoAyuda {
  texto: string;
  icono: IconoNombre;
  foto?: FotoClave;
}

/** Para qué sirve cada pantalla (una frase) y cómo se usa en 2 o 3 pasos con dibujo o foto. */
export const AYUDA: Record<Pagina, { para: string; pasos: PasoAyuda[] }> = {
  inicio: {
    para: 'Aquí eliges qué quieres hacer y ves cómo está el hotel hoy.',
    pasos: [
      { texto: 'Arriba ves el día en tres frases: quién llega, quién sale y cuántas habitaciones están ocupadas.', icono: 'ocupado', foto: 'habitaciones' },
      { texto: 'Toca la foto de lo que quieres hacer: vender, reservar, cobrar o cerrar la caja.', icono: 'inicio', foto: 'vender' },
      { texto: 'Al final, "Cómo está el hotel" te muestra todos los números. Para regresar, toca "Volver al inicio" arriba.', icono: 'tendencia' },
    ],
  },
  cuartos: {
    para: 'Aquí ves quién está en cada habitación y cuáles están libres o por limpiar.',
    pasos: [
      { texto: 'Cada habitación tiene un color, un dibujo y una palabra: Libre, Ocupado, Por limpiar, Limpiando o En arreglo.', icono: 'cuartos', foto: 'habitaciones' },
      { texto: 'Toca una habitación para ver quién está, cuánto debe y qué puedes hacer.', icono: 'ocupado' },
      { texto: 'Toca "Ocupadas" para ver la lista de huéspedes con su saldo.', icono: 'dinero' },
    ],
  },
  reservas: {
    para: 'Aquí ves las reservas por día, creas una nueva y cobras lo que falta.',
    pasos: [
      { texto: 'Toca "Nueva reserva" y responde las preguntas, una por una.', icono: 'calendario', foto: 'reserva' },
      { texto: 'Toca una barra del calendario para ver la reserva, cobrar o hacer el ingreso.', icono: 'cama' },
      { texto: 'En "Por cobrar" están todos los que todavía deben algo.', icono: 'dinero', foto: 'cobrar' },
    ],
  },
  caja: {
    para: 'Aquí cuentas el dinero del turno y cierras la caja.',
    pasos: [
      { texto: 'Revisa lo que entró en efectivo, transferencia y tarjeta.', icono: 'dinero' },
      { texto: 'Cuenta los billetes de la caja y escribe cuánto hay.', icono: 'caja', foto: 'caja' },
      { texto: 'Cierra la caja y manda el resumen por WhatsApp.', icono: 'chat' },
    ],
  },
  comprobantes: {
    para: 'Aquí revisas las fotos de pagos que los huéspedes mandan por WhatsApp.',
    pasos: [
      { texto: 'Mira la foto y el monto que dice el comprobante.', icono: 'foto' },
      { texto: 'Elige a qué reserva pertenece y toca "Aceptar". Si no es válido, toca "Rechazar".', icono: 'check' },
    ],
  },
  whatsapp: {
    para: 'Aquí aparecen los clientes de WhatsApp que necesitan que les responda una persona.',
    pasos: [
      { texto: 'Los números de otro país y los clientes que piden hablar con alguien llegan aquí. También te llega un aviso al WhatsApp.', icono: 'chat' },
      { texto: 'Toca "Responder en WhatsApp", contesta desde el teléfono del hotel y luego toca "Ya lo atendí".', icono: 'check' },
      { texto: 'Si el cliente solo quería información, toca "Que responda el asistente" para que vuelva a contestar solo.', icono: 'telefono' },
    ],
  },
  admin: {
    para: 'Aquí ves el dinero del hotel: lo que entró, lo que falta cobrar y los cierres de caja.',
    pasos: [
      { texto: 'Elige el período: hoy, esta semana, este mes o unas fechas que tú escojas.', icono: 'calendario' },
      { texto: 'Toca un cierre de caja para ver su reporte completo e imprimirlo.', icono: 'factura' },
    ],
  },
  gastos: {
    para: 'Aquí ves en qué se gasta el dinero del hotel y cuánto quedó después de pagar todo.',
    pasos: [
      { texto: 'Arriba ves cuánto entró, cuánto se gastó y cuánto quedó. Elige el período con los botones.', icono: 'tendencia' },
      { texto: 'Toca una categoría para ver solo esos gastos. Si te equivocaste en uno, tócalo y anúlalo con el motivo.', icono: 'factura' },
      { texto: 'Para anotar un gasto nuevo, toca "Registrar gasto" y responde las preguntas una por una. La foto del recibo es opcional.', icono: 'foto', foto: 'cobrar' },
    ],
  },
  inventario: {
    para: 'Aquí ves lo que hay en bodega, vendes bebidas y cargas lo que compraste.',
    pasos: [
      { texto: 'La barra de cada producto te dice si alcanza o si se está acabando.', icono: 'inventario', foto: 'insumos' },
      { texto: 'Toca "Vender" para anotar una cerveza, un agua o lo que se venda.', icono: 'dinero', foto: 'vender' },
      { texto: 'Cuando llegue un pedido, ve a "Compras" y toca "Cargar compra" para sumar lo que entró.', icono: 'factura' },
    ],
  },
  limpieza: {
    para: 'Aquí ves qué habitaciones hay que limpiar, en orden.',
    pasos: [
      { texto: 'Arriba van las que tienen huésped llegando hoy: esas primero.', icono: 'por_limpiar', foto: 'limpieza' },
      { texto: 'Toca "Empezar" al entrar y "Listo" cuando quede limpia.', icono: 'limpiando' },
      { texto: 'Si algo está dañado, toca "Más opciones", luego "Reportar daño" y toma una foto.', icono: 'mantenimiento' },
    ],
  },
  config: {
    para: 'Aquí cambias precios, temporadas, reglas y quién usa el panel.',
    pasos: [
      { texto: 'Elige a la izquierda lo que quieres cambiar.', icono: 'ajustes' },
      { texto: 'Cada cambio se guarda solo y lo puedes deshacer.', icono: 'deshacer' },
    ],
  },
};
