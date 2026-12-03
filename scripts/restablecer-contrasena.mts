/**
 * Restablece la contraseña de UNA cuenta y le entrega una temporal (CE-8).
 *
 * Normalmente esto lo hace la Asistente desde la pantalla Cuentas. Este script
 * existe solo para el caso en que nadie pueda entrar como Asistente (el huevo y
 * la gallina), igual que `crear-primera-asistente.mts`.
 *
 * Hace exactamente lo mismo que la pantalla: marca la cuenta como «debe cambiar
 * la contraseña», pone la fecha de emisión y cambia la clave en Supabase Auth.
 * No toca ninguna otra tabla; el cambio queda en la auditoría por el disparador
 * de `public.usuario` (migración 004).
 *
 * Uso (en tu PC):
 *   npm run restablecer -- aura.gomez
 *
 * Lee de .env.local: NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY y
 * SUPABASE_DB_URL. Muestra la contraseña temporal UNA vez en la terminal: al
 * ingresar con ella, el sistema pide elegir una propia (CE-9). Vence a las 72 h.
 */
import pg from "pg";
import { createClient } from "@supabase/supabase-js";
import { generarContrasenaTemporal } from "../src/dominio/contrasena.ts";

const nombre = (process.argv[2] ?? "").trim().toLowerCase();
if (!/^\S{4,30}$/.test(nombre)) {
  console.error("Indique el nombre de usuario:  npm run restablecer -- aura.gomez");
  process.exit(2);
}
const { NEXT_PUBLIC_SUPABASE_URL: url, SUPABASE_SERVICE_ROLE_KEY: clave, SUPABASE_DB_URL: bd } = process.env;
if (!url || !clave || !bd || bd.includes("[YOUR-PASSWORD]")) {
  console.error("Faltan NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY o SUPABASE_DB_URL en .env.local.");
  process.exit(2);
}

const admin = createClient(url, clave, { auth: { persistSession: false, autoRefreshToken: false } });
const u = new URL(bd); u.searchParams.delete("sslmode");
const local = ["127.0.0.1", "localhost"].includes(u.hostname);
const db = new pg.Client({ connectionString: u.toString(), ssl: local ? false : { rejectUnauthorized: false } });
await db.connect();

try {
  // `rol` es un tipo enum: se pide como texto, porque el controlador no convierte
  // a arreglo de JavaScript las listas de tipos propios de Postgres.
  const cuenta = (await db.query<{ id: string; estado: string; roles: string | null }>(
    `select u.id, u.estado, string_agg(r.rol::text, ', ' order by r.rol::text) as roles
       from public.usuario u
       left join public.usuario_rol r on r.usuario_id = u.id
      where u.nombre_usuario = $1
      group by u.id, u.estado`, [nombre])).rows[0];
  if (!cuenta) throw new Error(`No existe la cuenta «${nombre}».`);
  if (cuenta.estado !== "activo") {
    throw new Error(`La cuenta «${nombre}» está ${cuenta.estado}: reactívela antes de restablecer la contraseña.`);
  }

  const temporal = generarContrasenaTemporal();
  await db.query("begin");
  const marcada = await db.query(
    `update public.usuario
        set debe_cambiar_contrasena = true, contrasena_temporal_emitida = now()
      where id = $1 returning id`, [cuenta.id]);
  if (!marcada.rowCount) throw new Error("No se pudo marcar la contraseña como temporal.");

  const { error } = await admin.auth.admin.updateUserById(cuenta.id, { password: temporal });
  if (error) { await db.query("rollback"); throw new Error(`Supabase Auth no cambió la contraseña: ${error.message}`); }
  await db.query("commit");

  // La temporal se muestra de una vez: si algo fallara después del cambio,
  // la cuenta quedaría con una contraseña que nadie conoce.
  console.log(`\nContraseña temporal: ${temporal}`);
  console.log(`Cuenta: ${nombre} (${cuenta.roles ?? "sin rol"})`);
  console.log("Anótela ahora: no se vuelve a mostrar. Vence en 72 horas.");
  console.log("Al ingresar, el sistema le pedirá elegir una contraseña propia.\n");
} catch (e) {
  try { await db.query("rollback"); } catch { /* ya estaba fuera de transacción */ }
  console.error(`\nNo se restableció la contraseña: ${(e as Error).message}\n`);
  process.exitCode = 1;
} finally {
  await db.end();
}
