-- Hotel Andy · resumen de habitaciones ocupadas para administración (sin revisar piso por piso).
-- Una fila por habitación con reserva en curso o con llegada confirmada para hoy; si tiene las dos
-- (sale uno y llega otro), manda la que está en curso. Saldo con la fórmula de cuenta_reserva (privado.saldos_reserva).
create function public.habitaciones_ocupadas(p_hotel uuid)
returns table (habitacion_id uuid, numero text, piso int, tipo text, reserva_id uuid, codigo text, huesped text,
  telefono text, personas int, entrada date, salida date, check_in_en timestamptz, total_centavos int,
  pagado_centavos int, saldo_centavos int, estado public.estado_reserva)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform privado.exigir_rol(p_hotel, '{duena,recepcion}');
  return query
    select x.* from (
      select distinct on (h.id) h.id, h.numero, h.piso, t.nombre, r.id, r.codigo, g.nombre, g.telefono, r.personas,
        r.entrada, r.salida, r.check_in_en, r.total_centavos,
        coalesce((select sum(p.monto_centavos) from public.pagos p where p.reserva_id = r.id), 0)::int,
        s.saldo_centavos, r.estado
      from public.reservas r
      join public.habitaciones h on h.id = r.habitacion_id
      join public.tipos_habitacion t on t.id = h.tipo_id
      left join public.huespedes g on g.id = r.huesped_id
      join privado.saldos_reserva(p_hotel) s on s.reserva_id = r.id
      where r.hotel_id = p_hotel
        and (r.estado = 'en_curso' or (r.estado = 'confirmada' and r.entrada = privado.hoy()))
      order by h.id, r.estado = 'en_curso' desc, r.entrada) x
    order by x.piso, x.numero;
end $$;

revoke execute on function public.habitaciones_ocupadas(uuid) from public, anon, authenticated;
grant execute on function public.habitaciones_ocupadas(uuid) to authenticated, service_role;
