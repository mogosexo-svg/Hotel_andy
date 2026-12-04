-- Hotel Andy · nuevo medio de pago: tarjeta de crédito. Sola en su migración: el valor nuevo no se puede usar
-- en la misma transacción en que se agrega.
alter type medio_pago add value if not exists 'tarjeta';
