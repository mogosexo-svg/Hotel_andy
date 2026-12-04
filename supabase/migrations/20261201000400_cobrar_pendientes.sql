-- Hotel Andy · cobrar lo cargado al cuarto sin hacer check-out (p. ej. un cargo a una reserva ya finalizada).
-- Entra a caja como venta (por pagado_en), con su concepto e IVA de consumos, igual que lo cobrado en check_out.

-- Una sola lógica de cobro para check_out y cobrar_pendientes. p_ids null = todo lo pendiente.
create function privado.cobrar_consumos(p_reserva uuid, p_medio public.medio_pago, p_ids uuid[] default null,
  out cobrado_centavos int, out n int)
language sql security definer set search_path = '' as $$
  with c as (
    update public.consumos set medio = p_medio, pagado_en = now()
    where reserva_id = p_reserva and medio is null and anulado_en is null and (p_ids is null or id = any (p_ids))
    returning total_centavos)
  select coalesce(sum(total_centavos), 0)::int, count(*)::int from c
$$;

create or replace function public.check_out(p_reserva uuid, p_medio_consumos medio_pago default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  r public.reservas := privado.reserva_para(p_reserva, '{duena,recepcion}');
  v_cuenta jsonb := public.cuenta_reserva(p_reserva);
begin
  if r.estado <> 'en_curso' then raise exception 'Esta reserva no está en curso'; end if;
  if p_medio_consumos is not null then perform privado.cobrar_consumos(r.id, p_medio_consumos); end if;
  update public.reservas set estado = 'finalizada', check_out_en = now(), check_out_por = auth.uid() where id = r.id;
  update public.habitaciones set estado = 'por_limpiar' where id = r.habitacion_id;
  insert into public.alertas (hotel_id, tipo, habitacion_id, reserva_id, mensaje)
  select r.hotel_id, 'por_limpiar', h.id, r.id, format('Cuarto %s desocupado, a limpiar', h.numero)
  from public.habitaciones h where h.id = r.habitacion_id;
  return v_cuenta;
end $$;

-- Cobra los consumos y cargos al cuarto sin pagar (todos o los de p_consumos) en cualquier estado menos cancelada.
create function public.cobrar_pendientes(p_reserva uuid, p_medio medio_pago, p_consumos uuid[] default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  r public.reservas := privado.reserva_para(p_reserva, '{duena,recepcion}');
  v record;
begin
  if r.estado = 'cancelada' then raise exception 'La reserva % está cancelada', r.codigo; end if;
  if p_medio is null then raise exception 'La forma de pago es efectivo o transferencia'; end if;
  select * into v from privado.cobrar_consumos(r.id, p_medio, p_consumos);
  if v.n = 0 then raise exception 'No hay nada pendiente de cobrar'; end if;
  -- Todo o nada: si pidieron algo que ya se cobró o no es de esta reserva, no se cobra a medias.
  if p_consumos is not null and v.n <> (select count(distinct x) from unnest(p_consumos) x) then
    raise exception 'Alguno de esos consumos ya se cobró o no es de esta reserva';
  end if;
  return jsonb_build_object('cobrado_centavos', v.cobrado_centavos, 'n', v.n);
end $$;

revoke execute on all functions in schema privado from public;
grant execute on function privado.rol_en(uuid), privado.nuevo_codigo() to authenticated, service_role;
revoke execute on function public.cobrar_pendientes(uuid, medio_pago, uuid[]) from public, anon, authenticated;
grant execute on function public.cobrar_pendientes(uuid, medio_pago, uuid[]) to authenticated, service_role;
