/**
 * T31 — 015_endurecimiento_del_acceso.sql, parte 5: restablecimiento por correo.
 * Spec 004: CE-19 a CE-22, CE-25, CE-26.
 * Datos inventados (constitución, principio 3).
 */
import { describe, test, expect, beforeAll, beforeEach } from "vitest";
import { createHash, randomBytes } from "node:crypto";
import type { PGlite } from "@electric-sql/pglite";
import { crearBanco, comoServicio, comoUsuario } from "../apoyo/banco";
import { crearOrganizacion, crearPersona, type Persona } from "../apoyo/escenario";

let db: PGlite;
let org: string;
let conCorreo: Persona, sinCorreo: Persona, inactiva: Persona, asis: Persona;

const CORREO = "persona.de.prueba@example.invalid";
const ponerCorreo = (id: string, correo: string | null) =>
  db.query("update usuario set correo = $2 where id = $1", [id, correo]);

beforeAll(async () => {
  ({ db } = await crearBanco());
  org = await crearOrganizacion(db, "ADEI");
  asis = await crearPersona(db, org, ["asistente"]);
  conCorreo = await crearPersona(db, org, ["profesor"]);
  sinCorreo = await crearPersona(db, org, ["profesor"]);
  inactiva = await crearPersona(db, org, ["profesor"]);
  await ponerCorreo(conCorreo.id, CORREO);
  await ponerCorreo(sinCorreo.id, null);
  await ponerCorreo(inactiva.id, "inactiva@example.invalid");
  await db.query("update usuario set estado = 'inactivo' where id = $1", [inactiva.id]);
});

beforeEach(() => db.exec("delete from restablecimiento;"));

const servicio = <T,>(sql: string, p: unknown[] = []) =>
  comoServicio(db, async (tx) => (await tx.query<{ r: T }>(`select ${sql} as r`, p)).rows[0].r);

type Pedido = { enviar: boolean; correo: string | null; nombre_usuario: string | null };
const huella = (token: string) => createHash("sha256").update(token).digest("hex");
const nuevoToken = () => randomBytes(32).toString("base64url");

const pedir = (nombre: string, token = nuevoToken()) =>
  servicio<Pedido>("public.pedir_restablecimiento($1, $2)", [nombre, huella(token)]).then((r) => ({ ...r, token }));
const canjear = (token: string) =>
  servicio<{ ok: boolean; usuario_id: string | null; nombre_usuario: string | null }>(
    "public.canjear_restablecimiento($1)", [huella(token)]);
const cuantas = async () =>
  Number((await db.query<{ n: string }>("select count(*) n from restablecimiento")).rows[0].n);

describe("pedir_restablecimiento (CE-19, CE-20, CE-26)", () => {
  test("CE-19 · una cuenta activa con correo recibe su enlace", async () => {
    const r = await pedir(conCorreo.nombreUsuario);
    expect(r.enviar).toBe(true);
    expect(r.correo).toBe(CORREO);
    expect(r.nombre_usuario).toBe(conCorreo.nombreUsuario);
    expect(await cuantas()).toBe(1);
  });

  test("CE-21 · el enlace vence en una hora", async () => {
    await pedir(conCorreo.nombreUsuario);
    const f = (await db.query<{ minutos: number }>(
      "select extract(epoch from (vence - creado)) / 60 minutos from restablecimiento")).rows[0];
    expect(Number(f.minutos)).toBeCloseTo(60, 0);
  });

  test("CE-20 · sin correo, inactiva o inexistente: la misma respuesta y ninguna fila", async () => {
    const casos = [sinCorreo.nombreUsuario, inactiva.nombreUsuario, "no.existe.esta.cuenta", "   "];
    const esperado = { enviar: false, correo: null, nombre_usuario: null };
    for (const caso of casos) {
      const r = await pedir(caso);
      expect({ enviar: r.enviar, correo: r.correo, nombre_usuario: r.nombre_usuario }).toEqual(esperado);
    }
    expect(await cuantas()).toBe(0);
  });

  test("CE-20 · la respuesta tiene la misma forma exista o no la cuenta", async () => {
    const a = await pedir(conCorreo.nombreUsuario);
    const b = await pedir("otra.que.no.existe");
    const claves = (o: object) => Object.keys(o).filter((k) => k !== "token").sort();
    expect(claves(a)).toEqual(claves(b));
  });

  test("CE-7 · el nombre se toma sin distinguir mayúsculas ni espacios", async () => {
    const r = await pedir(`  ${conCorreo.nombreUsuario.toUpperCase()}  `);
    expect(r.enviar).toBe(true);
  });

  test("CE-26 · del cuarto pedido en una hora no sale correo", async () => {
    for (let i = 0; i < 3; i++) expect((await pedir(conCorreo.nombreUsuario)).enviar).toBe(true);
    const cuarto = await pedir(conCorreo.nombreUsuario);
    expect(cuarto.enviar).toBe(false);
    expect(cuarto.correo).toBeNull();
    expect(await cuantas()).toBe(3);
  });

  test("CE-26 · pasada la hora se puede volver a pedir", async () => {
    for (let i = 0; i < 3; i++) await pedir(conCorreo.nombreUsuario);
    await db.query("update restablecimiento set creado = creado - interval '61 minutes'");
    expect((await pedir(conCorreo.nombreUsuario)).enviar).toBe(true);
  });

  test("CE-25 · en la tabla solo queda la huella del token, nunca el token", async () => {
    const r = await pedir(conCorreo.nombreUsuario);
    const fila = (await db.query<Record<string, unknown>>("select * from restablecimiento")).rows[0];
    const texto = JSON.stringify(fila);
    expect(texto).not.toContain(r.token);
    expect(texto).toContain(huella(r.token));
    expect(Object.keys(fila).sort()).toEqual(
      ["creado", "id", "organizacion_id", "token_sha256", "usado_en", "usuario_id", "vence"]);
  });
});

describe("canjear_restablecimiento (CE-22)", () => {
  test("CE-22 · un enlace vigente vale una vez y devuelve a quién pertenece", async () => {
    const { token } = await pedir(conCorreo.nombreUsuario);
    const r = await canjear(token);
    expect(r.ok).toBe(true);
    expect(r.usuario_id).toBe(conCorreo.id);
    expect(r.nombre_usuario).toBe(conCorreo.nombreUsuario);
  });

  test("CE-22 · la segunda vez ya no sirve", async () => {
    const { token } = await pedir(conCorreo.nombreUsuario);
    await canjear(token);
    const segunda = await canjear(token);
    expect(segunda.ok).toBe(false);
    expect(segunda.usuario_id).toBeNull();
  });

  test("CE-21 · un enlace de más de una hora no sirve", async () => {
    const { token } = await pedir(conCorreo.nombreUsuario);
    await db.query("update restablecimiento set vence = now() - interval '1 minute'");
    expect((await canjear(token)).ok).toBe(false);
  });

  test("CE-22 · un token inventado no sirve y responde igual que uno vencido", async () => {
    const r = await canjear(nuevoToken());
    expect(r).toEqual({ ok: false, usuario_id: null, nombre_usuario: null });
  });

  test("CE-22 · si la cuenta se desactivó mientras tanto, el enlace no sirve", async () => {
    const { token } = await pedir(conCorreo.nombreUsuario);
    await db.query("update usuario set estado = 'inactivo' where id = $1", [conCorreo.id]);
    expect((await canjear(token)).ok).toBe(false);
    await db.query("update usuario set estado = 'activo' where id = $1", [conCorreo.id]);
  });
});

describe("nadie llega a esto desde la API (R5)", () => {
  test("R5 · las dos funciones son solo para el servidor", async () => {
    const como = (sql: string, p: unknown[]) =>
      comoUsuario(db, asis, (tx) => tx.query(`select ${sql}`, p));
    await expect(como("public.pedir_restablecimiento($1, $2)", ["x", "y"])).rejects.toThrow();
    await expect(como("public.canjear_restablecimiento($1)", ["y"])).rejects.toThrow();
  });

  test("R5 · la tabla no se lee por la API", async () => {
    await expect(comoUsuario(db, asis, (tx) => tx.query("select * from restablecimiento"))).rejects.toThrow();
  });
});
