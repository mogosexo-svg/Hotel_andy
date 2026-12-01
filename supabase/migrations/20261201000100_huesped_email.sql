-- Correo electrónico del huésped (opcional): para enviarle la confirmación y el comprobante.
alter table public.huespedes add column email text
  constraint huespedes_email_valido check (email is null or (length(email) <= 254 and email ~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$'));
