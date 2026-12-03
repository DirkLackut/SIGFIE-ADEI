/**
 * T30 — 015_endurecimiento_del_acceso.sql, partes 1 y 2: bloqueo por intentos.
 * Spec 004: CE-1 a CE-11, CE-29 a CE-33.
 * Datos inventados (constitución, principio 3).
 *
 * El paso del tiempo se simula envejeciendo las filas, que es lo mismo que haría
 * el reloj: las funciones usan now() y no reciben la hora por parámetro.
 */
import { describe, test, expect, beforeAll, beforeEach } from "vitest";
import type { PGlite } from "@electric-sql/pglite";
import { crearBanco, comoServicio, comoUsuario } from "../apoyo/banco";
import { crearOrganizacion, crearPersona, type Persona } from "../apoyo/escenario";
import { INTENTOS_PERMITIDOS, MINUTOS_BLOQUEO, MINUTOS_VENTANA } from "@/dominio/bloqueo";
import { HORAS_VIGENCIA_ENLACE } from "@/dominio/correo";

let db: PGlite;
let org: string;
let asis: Persona, direc: Persona, profe: Persona, victima: Persona;

beforeAll(async () => {
  ({ db } = await crearBanco());
  org = await crearOrganizacion(db, "ADEI");
  asis = await crearPersona(db, org, ["asistente"]);
  direc = await crearPersona(db, org, ["direccion"]);
  profe = await crearPersona(db, org, ["profesor"]);
  victima = await crearPersona(db, org, ["asistente"]);
});

beforeEach(async () => {
  await db.exec("delete from intento_ingreso; delete from bloqueo_ingreso;");
});

/** Llama una función del servidor (sin sesión), como lo hace la Server Action. */
const servicio = <T,>(sql: string, p: unknown[] = []) =>
  comoServicio(db, async (tx) => (await tx.query<{ r: T }>(`select ${sql} as r`, p)).rows[0].r);

/** Llama una función con la sesión de alguien. */
const como = <T,>(quien: Persona, sql: string, p: unknown[] = []) =>
  comoUsuario(db, quien, async (tx) => (await tx.query<{ r: T }>(`select ${sql} as r`, p)).rows[0].r);

type Estado = { bloqueado: boolean; hasta: string | null };
const estado = (nombre: string) => servicio<Estado>("public.estado_bloqueo($1)", [nombre]);
const fallar = (nombre: string) => servicio<Estado>("public.registrar_intento_fallido($1)", [nombre]);
const fallarVeces = async (nombre: string, n: number) => {
  let ultimo: Estado = { bloqueado: false, hasta: null };
  for (let i = 0; i < n; i++) ultimo = await fallar(nombre);
  return ultimo;
};
const envejecerIntentos = (min: number) =>
  db.query(`update intento_ingreso set momento = momento - interval '${min} minutes'`);
const envejecerBloqueo = (min: number) =>
  db.query(`update bloqueo_ingreso set desde = desde - interval '${min} minutes', hasta = hasta - interval '${min} minutes'`);
const cuantosIntentos = async () =>
  Number((await db.query<{ n: string }>("select count(*) n from intento_ingreso")).rows[0].n);
/** La auditoría es inalterable y se acumula entre pruebas: se filtra por el nombre afectado. */
const auditoria = async (tipo: string, registro: string) =>
  (await db.query<{ registro_afectado: string; detalle: string; usuario_id: string | null }>(
    "select registro_afectado, detalle, usuario_id from auditoria where tipo_accion = $1 and registro_afectado = $2 order by id",
    [tipo, registro])).rows;

describe("registrar_intento_fallido y estado_bloqueo (CE-1 a CE-3, CE-7)", () => {
  test("CE-1 · cuatro intentos no bloquean; el quinto sí, por 15 minutos", async () => {
    const cuarto = await fallarVeces(victima.nombreUsuario, 4);
    expect(cuarto.bloqueado).toBe(false);
    expect((await estado(victima.nombreUsuario)).bloqueado).toBe(false);

    const quinto = await fallar(victima.nombreUsuario);
    expect(quinto.bloqueado).toBe(true);
    const hasta = new Date(quinto.hasta!).getTime() - Date.now();
    expect(hasta).toBeGreaterThan(14 * 60_000);
    expect(hasta).toBeLessThanOrEqual(15 * 60_000 + 2_000);
  });

  test("CE-1 · un nombre de usuario que no existe se cuenta y se bloquea igual", async () => {
    const r = await fallarVeces("no.existe.nadie", 5);
    expect(r.bloqueado).toBe(true);
    expect((await estado("no.existe.nadie")).bloqueado).toBe(true);
  });

  test("CE-1 · los intentos de hace más de 15 minutos no cuentan", async () => {
    await fallarVeces(victima.nombreUsuario, 4);
    await envejecerIntentos(16);
    const r = await fallar(victima.nombreUsuario);
    expect(r.bloqueado).toBe(false);
  });

  test("CE-3 · al vencer el bloqueo se levanta solo, sin que nadie intervenga", async () => {
    await fallarVeces(victima.nombreUsuario, 5);
    await envejecerBloqueo(16);
    expect((await estado(victima.nombreUsuario)).bloqueado).toBe(false);
    expect(await db.query("select 1 from bloqueo_ingreso")).toHaveProperty("rows", []);
  });

  test("CE-7 · las mayúsculas y los espacios no reinician el conteo", async () => {
    const n = victima.nombreUsuario;
    await fallar(n.toUpperCase());
    await fallar(`  ${n}  `);
    await fallar(n);
    await fallar(n.toUpperCase());
    const r = await fallar(` ${n.toUpperCase()} `);
    expect(r.bloqueado).toBe(true);
    expect((await estado(n)).bloqueado).toBe(true);
  });

  test("CE-2 · estado_bloqueo responde igual para una cuenta que existe y para una que no", async () => {
    await fallarVeces(victima.nombreUsuario, 5);
    await fallarVeces("otro.inventado", 5);
    const a = await estado(victima.nombreUsuario);
    const b = await estado("otro.inventado");
    expect(Object.keys(a).sort()).toEqual(Object.keys(b).sort());
    expect([a.bloqueado, b.bloqueado]).toEqual([true, true]);
  });
});

describe("limpieza oportunista y datos mínimos (CE-10, CE-11, D39)", () => {
  test("CE-11 · los intentos viejos desaparecen solos en la siguiente llamada", async () => {
    await fallarVeces("alguien.que.no.existe", 3);
    expect(await cuantosIntentos()).toBe(3);
    await envejecerIntentos(16);
    await estado("cualquier.otro");
    expect(await cuantosIntentos()).toBe(0);
  });

  test("CE-10 · de cada intento solo se guarda el nombre escrito y el momento", async () => {
    const columnas = (await db.query<{ column_name: string }>(
      "select column_name from information_schema.columns where table_name = 'intento_ingreso' order by 1")).rows
      .map((c) => c.column_name);
    expect(columnas).toEqual(["momento", "nombre_usuario"]);
  });
});

describe("limpiar_intentos (CE-5, CE-24)", () => {
  test("CE-5 · un ingreso correcto borra el conteo y el bloqueo", async () => {
    await fallarVeces(victima.nombreUsuario, 5);
    await servicio("public.limpiar_intentos($1)", [victima.nombreUsuario]);
    expect((await estado(victima.nombreUsuario)).bloqueado).toBe(false);
    expect(await cuantosIntentos()).toBe(0);
  });
});

describe("auditoría del bloqueo (CE-6)", () => {
  test("CE-6 · el bloqueo queda registrado, con la cuenta y la organización si existe", async () => {
    const quien = await crearPersona(db, org, ["profesor"]);
    await fallarVeces(quien.nombreUsuario, 5);
    const filas = await auditoria("Bloqueo", quien.nombreUsuario);
    expect(filas).toHaveLength(1);
    expect(filas[0].usuario_id).toBe(quien.id);
  });

  test("CE-6, CE-10 · el bloqueo de un nombre inexistente también se registra, sin cuenta", async () => {
    await fallarVeces("fantasma.sin.cuenta", 5);
    const filas = await auditoria("Bloqueo", "fantasma.sin.cuenta");
    expect(filas).toHaveLength(1);
    expect(filas[0].usuario_id).toBeNull();
  });

  test("CE-6 · insistir durante el bloqueo no lo alarga ni lo registra de nuevo", async () => {
    const quien = await crearPersona(db, org, ["profesor"]);
    const primero = await fallarVeces(quien.nombreUsuario, 5);
    const despues = await fallarVeces(quien.nombreUsuario, 3);
    expect(despues.hasta).toBe(primero.hasta);
    expect(await auditoria("Bloqueo", quien.nombreUsuario)).toHaveLength(1);
  });

  test("CE-10 · las tablas del bloqueo no pueden guardar una contraseña: no tienen dónde", async () => {
    // Las tres funciones del ingreso reciben un solo argumento, el nombre escrito.
    const firmas = (await db.query<{ nombre: string; args: string }>(
      `select p.proname nombre, pg_get_function_arguments(p.oid) args
         from pg_proc p join pg_namespace n on n.oid = p.pronamespace
        where n.nspname = 'public'
          and p.proname in ('estado_bloqueo', 'registrar_intento_fallido', 'limpiar_intentos')
        order by 1`)).rows;
    expect(firmas).toHaveLength(3);
    for (const f of firmas) expect(f.args).toBe("p_nombre text");

    const columnas = (await db.query<{ column_name: string }>(
      `select column_name from information_schema.columns
        where table_name in ('intento_ingreso', 'bloqueo_ingreso')`)).rows.map((c) => c.column_name);
    expect(columnas.join(" ")).not.toMatch(/contrasena|password|clave|hash/i);
  });
});

describe("levantar_bloqueo (CE-4, CE-30, CE-32)", () => {
  test("CE-4 · la Asistente levanta el bloqueo y se puede entrar de inmediato", async () => {
    await fallarVeces(victima.nombreUsuario, 5);
    await como(asis, "public.levantar_bloqueo($1)", [victima.id]);
    expect((await estado(victima.nombreUsuario)).bloqueado).toBe(false);
  });

  test("CE-30 · la Dirección también puede levantarlo", async () => {
    await fallarVeces(victima.nombreUsuario, 5);
    await como(direc, "public.levantar_bloqueo($1)", [victima.id]);
    expect((await estado(victima.nombreUsuario)).bloqueado).toBe(false);
  });

  test("CE-32 · queda en la auditoría quién lo levantó y a quién", async () => {
    const quien = await crearPersona(db, org, ["profesor"]);
    await fallarVeces(quien.nombreUsuario, 5);
    await como(direc, "public.levantar_bloqueo($1)", [quien.id]);
    const filas = await auditoria("Bloqueo", quien.nombreUsuario);
    expect(filas).toHaveLength(2);
    expect(filas[1].usuario_id).toBe(direc.id);
    expect(filas[1].detalle).toMatch(/levantado/i);
  });

  test("CE-33 · un Profesor no puede levantarlo", async () => {
    await fallarVeces(victima.nombreUsuario, 5);
    await expect(como(profe, "public.levantar_bloqueo($1)", [victima.id])).rejects.toThrow();
    expect((await estado(victima.nombreUsuario)).bloqueado).toBe(true);
  });

  test("CE-33 · una cuenta de otra organización responde «no existe»", async () => {
    const otra = await crearOrganizacion(db, "OTRA");
    const ajena = await crearPersona(db, otra, ["asistente"]);
    await fallarVeces(ajena.nombreUsuario, 5);
    await expect(como(asis, "public.levantar_bloqueo($1)", [ajena.id])).rejects.toThrow(/no existe/i);
  });
});

describe("marcar_contrasena_temporal (CE-29, CE-31)", () => {
  const marcar = (quien: Persona, objetivo: Persona) =>
    como(quien, "public.marcar_contrasena_temporal($1)", [objetivo.id]);
  const cuenta = async (id: string) =>
    (await db.query<{ debe_cambiar_contrasena: boolean; contrasena_temporal_emitida: string | null }>(
      "select debe_cambiar_contrasena, contrasena_temporal_emitida from usuario where id = $1", [id])).rows[0];

  test("CE-29 · la Dirección puede marcar una contraseña como temporal", async () => {
    await marcar(direc, profe);
    const c = await cuenta(profe.id);
    expect(c.debe_cambiar_contrasena).toBe(true);
    expect(c.contrasena_temporal_emitida).not.toBeNull();
  });

  test("CE-29 · la Asistente sigue pudiendo", async () => {
    await marcar(asis, profe);
    expect((await cuenta(profe.id)).debe_cambiar_contrasena).toBe(true);
  });

  test("CE-31 · un Profesor no puede", async () => {
    await expect(marcar(profe, victima)).rejects.toThrow();
  });

  test("CE-31 · la Dirección no puede desactivar una cuenta ni cambiarle los roles", async () => {
    const antes = async () =>
      (await db.query<{ estado: string }>("select estado from usuario where id = $1", [profe.id])).rows[0].estado;
    const estadoPrevio = await antes();

    // Por la API, un update directo no alcanza ninguna fila: RLS no se lo permite.
    const r = await comoUsuario(db, direc, (tx) =>
      tx.query("update usuario set estado = 'inactivo' where id = $1", [profe.id]));
    expect(r.affectedRows ?? 0).toBe(0);
    expect(await antes()).toBe(estadoPrevio);

    // Y la operación que sí existe para eso es solo de la Asistente.
    await expect(como(direc, "public.asignar_roles($1, $2, $3)",
      [profe.id, "{asistente}", null])).rejects.toThrow(/Asistente/i);
  });
});

describe("cuentas_bloqueadas (CE-8)", () => {
  test("CE-8 · lista las cuentas bloqueadas de la organización con su hora", async () => {
    await fallarVeces(victima.nombreUsuario, 5);
    await fallarVeces("inventado.no.existe", 5);
    const r = await como<{ nombre_usuario: string; hasta: string }[]>(asis, "public.cuentas_bloqueadas()");
    expect(r).toHaveLength(1);
    expect(r[0].nombre_usuario).toBe(victima.nombreUsuario);
    expect(new Date(r[0].hasta).getTime()).toBeGreaterThan(Date.now());
  });

  test("CE-8 · la Dirección también la ve; el Profesor no", async () => {
    await fallarVeces(victima.nombreUsuario, 5);
    expect(await como<unknown[]>(direc, "public.cuentas_bloqueadas()")).toHaveLength(1);
    await expect(como(profe, "public.cuentas_bloqueadas()")).rejects.toThrow();
  });
});

describe("nadie llega a estas funciones desde la API (CE-9, R5)", () => {
  test("CE-9 · las tres funciones del ingreso son solo para el servidor", async () => {
    for (const llamada of [
      "public.estado_bloqueo('x')",
      "public.registrar_intento_fallido('x')",
      "public.limpiar_intentos('x')",
    ]) {
      await expect(como(asis, llamada)).rejects.toThrow();
    }
  });

  test("R5 · las tablas del bloqueo no se leen por la API", async () => {
    await expect(comoUsuario(db, asis, (tx) => tx.query("select * from intento_ingreso"))).rejects.toThrow();
    await expect(comoUsuario(db, asis, (tx) => tx.query("select * from bloqueo_ingreso"))).rejects.toThrow();
  });
});

describe("la política de la base es la misma que la del dominio", () => {
  // Si la base y la aplicación contaran distinto, la pantalla diría una cosa y el
  // sistema haría otra. Igual que normalizar() en t05.
  test("CE-1, CE-3 · los intentos, la ventana y la duración coinciden", async () => {
    const r = await db.query<{ intentos: number; ventana: number; bloqueo: number; enlace: number }>(
      `select interno.intentos_permitidos() intentos,
              extract(epoch from interno.ventana_intentos()) / 60 ventana,
              extract(epoch from interno.duracion_bloqueo()) / 60 bloqueo,
              extract(epoch from interno.vigencia_enlace()) / 3600 enlace`);
    const f = r.rows[0];
    expect(Number(f.intentos)).toBe(INTENTOS_PERMITIDOS);
    expect(Number(f.ventana)).toBe(MINUTOS_VENTANA);
    expect(Number(f.bloqueo)).toBe(MINUTOS_BLOQUEO);
    expect(Number(f.enlace)).toBe(HORAS_VIGENCIA_ENLACE);
  });
});
