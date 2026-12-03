-- =============================================================================
-- 015 · Endurecimiento del acceso
-- Spec 004: CE-1 a CE-11, CE-19 a CE-26, CE-29 a CE-33 · RF-14, RF-15 ·
-- RN-15, RN-17 · Plan §3 y §4 (D38 a D46)
--
-- Tres defensas de la puerta de entrada que la spec 001 difirió:
--   1. El bloqueo tras 5 intentos fallidos (partes 1 a 3).
--   2. Las dos facultades de la Dirección (parte 4).
--   3. El restablecimiento por correo (parte 5).
--
-- Las funciones del ingreso ocurren SIN sesión, así que las llama el servidor con
-- la clave de servicio, igual que registrar_ingreso_denegado (004). Las demás
-- exigen sesión y comprueban el rol. Nada se concede por omisión: las migraciones
-- 001 y 008 revocan EXECUTE a todo el mundo y aquí se concede una por una.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Bitácora: tipo de acción «Bloqueo» (CE-6, CE-32). Lo registran las funciones
-- de esta migración: el bloqueo automático, sin sesión, y el levantamiento, a
-- nombre de quien lo hizo.
-- -----------------------------------------------------------------------------
alter table public.auditoria drop constraint auditoria_tipo_accion_check;
alter table public.auditoria add constraint auditoria_tipo_accion_check check (tipo_accion in
  ('Consulta', 'Creación', 'Modificación', 'Eliminación', 'Acceso', 'Denegación', 'Incidente', 'Bloqueo'));

-- -----------------------------------------------------------------------------
-- 2. Tablas del bloqueo (D38).
--
-- `intento_ingreso` no tiene llave foránea a `usuario` a propósito: CE-1 exige
-- contar también los nombres que nadie usa, para que el bloqueo no revele cuáles
-- existen. Guarda lo mínimo —el nombre escrito y el momento— y sus filas se
-- descartan a los 15 minutos (CE-10, CE-11).
--
-- El bloqueo ya declarado vive aparte, con su hora de vencimiento, para que
-- «15 minutos desde el bloqueo» (CE-3) se cumpla literal y no dependa de cuándo
-- salgan los intentos de una ventana deslizante.
--
-- Ninguna de las dos se toca por la API: RLS sin políticas y permisos revocados.
-- Solo las funciones de abajo, que corren como su dueño, las leen y las escriben.
-- -----------------------------------------------------------------------------
create table public.intento_ingreso (
  nombre_usuario   text not null check (length(nombre_usuario) <= 120),
  momento          timestamptz not null default now()
);
create index intento_ingreso_busqueda on public.intento_ingreso (nombre_usuario, momento);
alter table public.intento_ingreso enable row level security;
revoke all on public.intento_ingreso from anon, authenticated, service_role;

create table public.bloqueo_ingreso (
  nombre_usuario   text primary key check (length(nombre_usuario) <= 120),
  desde            timestamptz not null default now(),
  hasta            timestamptz not null
);
alter table public.bloqueo_ingreso enable row level security;
revoke all on public.bloqueo_ingreso from anon, authenticated, service_role;

-- La política: 5 intentos dentro de 15 minutos, y 15 minutos de bloqueo
-- (001·P7, sobre OWASP Authentication Cheat Sheet y NIST SP 800-63B).
create function interno.intentos_permitidos() returns int
language sql immutable as $$ select 5 $$;
create function interno.ventana_intentos() returns interval
language sql immutable as $$ select interval '15 minutes' $$;
create function interno.duracion_bloqueo() returns interval
language sql immutable as $$ select interval '15 minutes' $$;

-- Limpieza oportunista (D39): la capa gratuita no tiene tareas programadas, así
-- que cada llamada barre lo vencido. Como toda consulta pasa por aquí, las dos
-- tablas se mantienen pequeñas solas.
create function interno.limpiar_acceso() returns void
language sql volatile
set search_path = ''
as $$
  with viejos as (
    delete from public.intento_ingreso
    where momento < now() - interno.ventana_intentos()
  )
  delete from public.bloqueo_ingreso where hasta <= now();
$$;

-- El nombre se compara siempre en minúsculas y sin espacios (CE-7), igual que
-- en el ingreso y en la unicidad de las cuentas (001·CE-69).
create function interno.nombre_de_ingreso(p_nombre text) returns text
language sql immutable
as $$ select left(lower(btrim(coalesce(p_nombre, ''))), 120) $$;

-- -----------------------------------------------------------------------------
-- 3. Operaciones del ingreso (CE-1 a CE-7, CE-10, CE-11). Sin sesión: las llama
-- el servidor con la clave de servicio, antes de pedirle nada a Auth (D40).
-- -----------------------------------------------------------------------------
create function public.estado_bloqueo(p_nombre text) returns jsonb
language plpgsql volatile security definer
set search_path = ''
as $$
declare v_hasta timestamptz;
begin
  perform interno.limpiar_acceso();
  select b.hasta into v_hasta from public.bloqueo_ingreso b
  where b.nombre_usuario = interno.nombre_de_ingreso(p_nombre);
  -- La misma forma de respuesta exista o no la cuenta (CE-2).
  return jsonb_build_object('bloqueado', v_hasta is not null, 'hasta', v_hasta);
end $$;
grant execute on function public.estado_bloqueo(text) to service_role;

create function public.registrar_intento_fallido(p_nombre text) returns jsonb
language plpgsql volatile security definer
set search_path = ''
as $$
declare
  v_nombre  text := interno.nombre_de_ingreso(p_nombre);
  v_hasta   timestamptz;
  v_cuantos int;
  v_usuario uuid;
  v_org     uuid;
begin
  perform interno.limpiar_acceso();

  -- Ya bloqueado: no se vuelve a contar ni se alarga el castigo. Quien insiste
  -- durante el bloqueo no logra que dure más (001, caso límite del bloqueo).
  select b.hasta into v_hasta from public.bloqueo_ingreso b where b.nombre_usuario = v_nombre;
  if v_hasta is not null then
    return jsonb_build_object('bloqueado', true, 'hasta', v_hasta);
  end if;

  insert into public.intento_ingreso (nombre_usuario) values (v_nombre);
  select count(*) into v_cuantos from public.intento_ingreso where nombre_usuario = v_nombre;
  if v_cuantos < interno.intentos_permitidos() then
    return jsonb_build_object('bloqueado', false, 'hasta', null);
  end if;

  v_hasta := now() + interno.duracion_bloqueo();
  insert into public.bloqueo_ingreso (nombre_usuario, hasta) values (v_nombre, v_hasta);
  delete from public.intento_ingreso where nombre_usuario = v_nombre;   -- ya no hacen falta

  -- CE-6. Si el nombre corresponde a una cuenta, el registro queda con ella; si
  -- no, queda sin cuenta y sin organización, como el ingreso denegado (004).
  select u.id, u.organizacion_id into v_usuario, v_org
  from public.usuario u where u.nombre_usuario = v_nombre;
  insert into public.auditoria (organizacion_id, usuario_id, tipo_accion, entidad, registro_afectado, detalle)
  values (v_org, v_usuario, 'Bloqueo', 'ingreso', v_nombre,
          'Bloqueo automático por ' || interno.intentos_permitidos() || ' intentos fallidos');

  return jsonb_build_object('bloqueado', true, 'hasta', v_hasta);
end $$;
grant execute on function public.registrar_intento_fallido(text) to service_role;

-- CE-5 al ingresar bien y CE-24 al fijar la contraseña desde el enlace.
create function public.limpiar_intentos(p_nombre text) returns void
language plpgsql volatile security definer
set search_path = ''
as $$
declare v_nombre text := interno.nombre_de_ingreso(p_nombre);
begin
  delete from public.intento_ingreso where nombre_usuario = v_nombre;
  delete from public.bloqueo_ingreso where nombre_usuario = v_nombre;
  perform interno.limpiar_acceso();
end $$;
grant execute on function public.limpiar_intentos(text) to service_role;

-- -----------------------------------------------------------------------------
-- 4. Las dos facultades de la Dirección (CE-4, CE-8, CE-29 a CE-33, D44).
--
-- Son funciones, no una política más amplia sobre `usuario`: así la Dirección
-- puede exactamente dos cosas —devolver el acceso y quitar una espera— y
-- ninguna otra. Crear cuentas, cambiar roles y desactivar siguen siendo de la
-- Asistente (001·CE-61), y eso se puede demostrar desde la base.
-- -----------------------------------------------------------------------------
create function interno.exigir_asistente_o_direccion() returns void
language plpgsql stable
set search_path = ''
as $$
begin
  if not (public.acceso_habilitado()
          and (public.tiene_rol('asistente') or public.tiene_rol('direccion'))) then
    raise exception 'Solo la Asistente de Dirección o la Dirección pueden hacer esta operación.'
      using errcode = 'insufficient_privilege';
  end if;
end $$;

create function public.levantar_bloqueo(p_usuario uuid) returns void
language plpgsql volatile security definer
set search_path = ''
as $$
declare v_nombre text;
begin
  perform interno.exigir_asistente_o_direccion();
  select u.nombre_usuario into v_nombre
  from public.usuario u
  where u.id = p_usuario and u.organizacion_id = public.mi_organizacion();
  if v_nombre is null then
    raise exception 'La cuenta no existe.' using errcode = 'PT404';     -- lo ajeno responde «no existe»
  end if;

  delete from public.bloqueo_ingreso where nombre_usuario = v_nombre;
  delete from public.intento_ingreso where nombre_usuario = v_nombre;
  insert into public.auditoria (organizacion_id, usuario_id, tipo_accion, entidad, registro_afectado, detalle)
  values (public.mi_organizacion(), auth.uid(), 'Bloqueo', 'ingreso', v_nombre,
          'Bloqueo levantado antes de tiempo');                          -- CE-32
end $$;
grant execute on function public.levantar_bloqueo(uuid) to authenticated;

-- Lo que hasta ahora hacía la aplicación con un update por RLS. Pasa a función
-- para admitir a la Dirección sin abrirle la tabla (CE-29). El trigger de
-- auditoría de `usuario` registra el cambio como siempre.
create function public.marcar_contrasena_temporal(p_usuario uuid) returns void
language plpgsql volatile security definer
set search_path = ''
as $$
begin
  perform interno.exigir_asistente_o_direccion();
  update public.usuario
     set debe_cambiar_contrasena = true, contrasena_temporal_emitida = now()
   where id = p_usuario and organizacion_id = public.mi_organizacion();
  if not found then
    raise exception 'La cuenta no existe.' using errcode = 'PT404';
  end if;
end $$;
grant execute on function public.marcar_contrasena_temporal(uuid) to authenticated;

-- CE-8: qué cuentas de la organización están bloqueadas y hasta cuándo.
create function public.cuentas_bloqueadas() returns jsonb
language plpgsql volatile security definer
set search_path = ''
as $$
begin
  perform interno.exigir_asistente_o_direccion();
  perform interno.limpiar_acceso();
  return coalesce((
    select jsonb_agg(jsonb_build_object(
             'usuario_id', u.id, 'nombre_usuario', u.nombre_usuario, 'hasta', b.hasta)
           order by b.hasta)
    from public.bloqueo_ingreso b
    join public.usuario u on u.nombre_usuario = b.nombre_usuario
    where u.organizacion_id = public.mi_organizacion()), '[]'::jsonb);
end $$;
grant execute on function public.cuentas_bloqueadas() to authenticated;

-- -----------------------------------------------------------------------------
-- 5. Restablecimiento por correo (CE-19 a CE-22, CE-25, CE-26, D42, D43).
--
-- No se usa el envío que trae Supabase Auth: las cuentas de Auth tienen correos
-- internos `u-<uuid>@sigfie.invalid` a propósito (plan 001, R3), así que el
-- enlace iría a una dirección que no existe, y ponerles el correo real volvería
-- adivinable el usuario de Auth. El correo real se queda aquí y lo envía la
-- aplicación con la API de Brevo.
--
-- De cada enlace se guarda solo el sha256 (D43): quien llegara a leer la tabla
-- no podría usar los enlaces pendientes. El token viaja únicamente en el correo.
-- -----------------------------------------------------------------------------
create table public.restablecimiento (
  id               uuid primary key default gen_random_uuid(),
  organizacion_id  uuid not null references public.organizacion(id),
  usuario_id       uuid not null,
  token_sha256     text not null unique check (token_sha256 ~ '^[0-9a-f]{64}$'),
  creado           timestamptz not null default now(),
  vence            timestamptz not null,
  usado_en         timestamptz,
  foreign key (organizacion_id, usuario_id) references public.usuario (organizacion_id, id) on delete cascade
);
create index restablecimiento_por_usuario on public.restablecimiento (usuario_id, creado desc);
alter table public.restablecimiento enable row level security;
revoke all on public.restablecimiento from anon, authenticated, service_role;

create function interno.vigencia_enlace() returns interval
language sql immutable as $$ select interval '1 hour' $$;          -- CE-21
create function interno.enlaces_por_hora() returns int
language sql immutable as $$ select 3 $$;                          -- CE-26

-- Devuelve siempre la misma forma: el servidor responde lo mismo al usuario sea
-- cual sea el caso (CE-20). Solo cuando `enviar` es cierto hay correo al que
-- escribir, y eso no sale nunca de la aplicación.
create function public.pedir_restablecimiento(p_nombre text, p_token_sha256 text) returns jsonb
language plpgsql volatile security definer
set search_path = ''
as $$
declare
  v_nombre  text := interno.nombre_de_ingreso(p_nombre);
  v_usuario uuid;
  v_org     uuid;
  v_correo  text;
  v_pedidos int;
  v_nada    jsonb := jsonb_build_object('enviar', false, 'correo', null, 'nombre_usuario', null);
begin
  select u.id, u.organizacion_id, u.correo into v_usuario, v_org, v_correo
  from public.usuario u
  where u.nombre_usuario = v_nombre and u.estado = 'activo';        -- inactiva: nada (001·CE-4)
  if v_usuario is null or v_correo is null then
    return v_nada;                                                   -- no existe o no tiene correo
  end if;

  select count(*) into v_pedidos
  from public.restablecimiento r
  where r.usuario_id = v_usuario and r.creado > now() - interval '1 hour';
  if v_pedidos >= interno.enlaces_por_hora() then
    return v_nada;                                                   -- CE-26
  end if;

  insert into public.restablecimiento (organizacion_id, usuario_id, token_sha256, vence)
  values (v_org, v_usuario, p_token_sha256, now() + interno.vigencia_enlace());

  return jsonb_build_object('enviar', true, 'correo', v_correo, 'nombre_usuario', v_nombre);
end $$;
grant execute on function public.pedir_restablecimiento(text, text) to service_role;

-- Un solo uso (CE-22): se marca usado dentro de la misma consulta que lo busca,
-- así dos canjes a la vez no pueden pasar los dos.
create function public.canjear_restablecimiento(p_token_sha256 text) returns jsonb
language plpgsql volatile security definer
set search_path = ''
as $$
declare v_usuario uuid; v_nombre text;
begin
  with vigente as (
    update public.restablecimiento r
       set usado_en = now()
     where r.token_sha256 = p_token_sha256
       and r.usado_en is null
       and r.vence > now()
    returning r.usuario_id
  )
  select u.id, u.nombre_usuario into v_usuario, v_nombre
  from vigente v join public.usuario u on u.id = v.usuario_id
  where u.estado = 'activo';                                         -- desactivada mientras tanto: no sirve

  if v_usuario is null then
    return jsonb_build_object('ok', false, 'usuario_id', null, 'nombre_usuario', null);
  end if;
  return jsonb_build_object('ok', true, 'usuario_id', v_usuario, 'nombre_usuario', v_nombre);
end $$;
grant execute on function public.canjear_restablecimiento(text) to service_role;
