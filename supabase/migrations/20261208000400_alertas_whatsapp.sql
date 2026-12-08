-- Tipos de alerta del WhatsApp, en su propia migración (un valor de enum no se usa en la transacción que lo crea).
alter type tipo_alerta add value if not exists 'numero_extranjero';
alter type tipo_alerta add value if not exists 'pasar_a_persona';
