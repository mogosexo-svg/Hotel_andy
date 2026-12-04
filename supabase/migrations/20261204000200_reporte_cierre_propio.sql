-- Hotel Andy · recepción imprime el reporte del cierre que acaba de hacer (así trabajan hoy en papel).
-- Excepción estrecha a 20261204000100_solo_duena.sql: solo su propio cierre y de las últimas 12 horas.
-- Los cierres ajenos, los viejos y el SELECT de cierres_caja siguen siendo solo de la dueña.
create or replace function public.reporte_cierre(p_cierre uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare c public.cierres_caja;
begin
  select * into c from public.cierres_caja where id = p_cierre;
  if not found then raise exception 'No encontramos ese cierre'; end if;
  if not (c.cerrado_por = auth.uid() and c.cerrado_en > now() - interval '12 hours'
          and coalesce(privado.rol_en(c.hotel_id) = 'recepcion', false)) then
    perform privado.exigir_rol(c.hotel_id, '{duena}');
  end if;
  return privado.reporte_periodo(c.hotel_id, c.desde, c.hasta, c.turno)
    || jsonb_build_object('cierre_id', c.id, 'fecha', c.fecha, 'turno', c.turno);
end $$;
