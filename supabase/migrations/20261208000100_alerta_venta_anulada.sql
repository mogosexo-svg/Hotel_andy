-- Tipo de alerta nuevo en su propia migración: un valor de enum no se puede usar en la misma transacción en que se crea.
alter type tipo_alerta add value if not exists 'venta_anulada';
