-- Monitoreo (RNF-08): /health pregunta aquí si la base responde y si las tareas automáticas van bien.
-- Solo números, nada de datos del hotel. UptimeRobot busca "ok":true; las alertas llegan a nosotros, no al hotel.
create function public.salud(p_hotel text default 'hotel-andy') returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_hotel uuid;
  v_cron_fallos int := 0;
  v_calendarios int := 0;
  v_avisos int := 0;
begin
  select id into v_hotel from public.hoteles where slug = p_hotel;
  if v_hotel is null then return jsonb_build_object('ok', false, 'motivo', 'sin_hotel'); end if;

  -- Tareas de pg_cron que fallaron en las últimas 24 h (si pg_cron está instalado).
  if to_regclass('cron.job_run_details') is not null then
    execute $q$select count(*)::int from cron.job_run_details where status = 'failed' and start_time > now() - interval '24 hours'$q$
      into v_cron_fallos;
  end if;

  -- n8n: calendarios con enlace sin leerse en 1 hora (corre cada 15 min).
  select count(*)::int into v_calendarios from public.calendarios_ical
  where hotel_id = v_hotel and activo and url_importar is not null
    and coalesce(ultima_sincronizacion, '-infinity') < now() - interval '1 hour';

  -- n8n: avisos que debían salir por WhatsApp y llevan más de 15 min esperando (corre cada minuto).
  select count(*)::int into v_avisos from public.avisos_pendientes(v_hotel, 100) a
  where cardinality(a.destinos) > 0
    and (select creada_en from public.alertas where id = a.alerta_id) < now() - interval '15 minutes';

  return jsonb_build_object('ok', v_cron_fallos = 0 and v_calendarios = 0 and v_avisos = 0,
    'cron_fallos_24h', v_cron_fallos, 'calendarios_atrasados', v_calendarios, 'avisos_atrasados', v_avisos);
end $$;

revoke execute on function public.salud(text) from public;
grant execute on function public.salud(text) to anon, authenticated, service_role;
