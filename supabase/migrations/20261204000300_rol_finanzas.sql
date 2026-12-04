-- Hotel Andy · rol "finanzas" (pedido del cliente, 4 dic 2026): una usuaria que solo ve el dinero
-- (gastos, cierres de caja, ingresos y ganancias) y no opera el hotel. El valor va solo en esta migración:
-- un valor nuevo de enum no se puede usar en la misma transacción que lo crea.
alter type rol_usuario add value if not exists 'finanzas';
