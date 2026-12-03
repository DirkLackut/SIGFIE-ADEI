/**
 * Política del bloqueo y vigencia de la sesión (spec 004, CE-1 a CE-5, CE-12 a CE-18)
 * y el texto del correo (CE-27). Lógica pura, con el reloj inyectado.
 */
import { describe, test, expect } from "vitest";
import {
  INTENTOS_PERMITIDOS, MINUTOS_BLOQUEO, MINUTOS_VENTANA,
  alcanzaElLimite, bloqueoVigente, hastaCuandoBloquea, intentosQueCuentan, minutosRestantes,
} from "@/dominio/bloqueo";
import {
  HORAS_MAXIMAS, MENSAJE_DE_CIERRE, MINUTOS_AVISO, MINUTOS_INACTIVIDAD,
  evaluarSesion, renovar,
} from "@/dominio/sesion-vigencia";
import { MENSAJE_SOLICITUD, correoDeRestablecimiento } from "@/dominio/correo";

const AHORA = new Date("2026-12-02T15:00:00-06:00");
const haceMinutos = (n: number) => new Date(AHORA.getTime() - n * 60_000);
const enMinutos = (n: number) => new Date(AHORA.getTime() + n * 60_000);

describe("intentos dentro de la ventana (CE-1)", () => {
  test("CE-1 · se cuentan los de los últimos 15 minutos y no los anteriores", () => {
    const momentos = [haceMinutos(1), haceMinutos(14), haceMinutos(14.9), haceMinutos(16), haceMinutos(60)];
    expect(intentosQueCuentan(momentos, AHORA)).toBe(3);
  });

  test("CE-1 · un intento justo en el borde de la ventana todavía cuenta", () => {
    expect(intentosQueCuentan([haceMinutos(MINUTOS_VENTANA)], AHORA)).toBe(1);
  });

  test("CE-1 · cuatro no alcanzan el límite; cinco sí", () => {
    const cuatro = [1, 2, 3, 4].map(haceMinutos);
    expect(alcanzaElLimite(cuatro, AHORA)).toBe(false);
    expect(alcanzaElLimite([...cuatro, haceMinutos(0)], AHORA)).toBe(true);
    expect(INTENTOS_PERMITIDOS).toBe(5);
  });

  test("CE-1 · cinco intentos repartidos en más de 15 minutos no bloquean", () => {
    const viejos = [20, 18, 17, 16, 2].map(haceMinutos);
    expect(alcanzaElLimite(viejos, AHORA)).toBe(false);
  });
});

describe("duración del bloqueo (CE-3)", () => {
  test("CE-3 · un bloqueo declarado ahora vence en 15 minutos", () => {
    expect(hastaCuandoBloquea(AHORA).getTime() - AHORA.getTime()).toBe(MINUTOS_BLOQUEO * 60_000);
  });

  test("CE-3 · deja de estar vigente cuando pasa su hora, sin que nadie intervenga", () => {
    const estado = { bloqueado: true, hasta: enMinutos(15) };
    expect(bloqueoVigente(estado, AHORA)).toBe(true);
    expect(bloqueoVigente(estado, enMinutos(15))).toBe(false);
    expect(bloqueoVigente(estado, enMinutos(16))).toBe(false);
  });

  test("CE-3 · un «hasta» ya pasado no deja a nadie fuera", () => {
    expect(bloqueoVigente({ bloqueado: true, hasta: haceMinutos(1) }, AHORA)).toBe(false);
  });

  test("CE-3 · los minutos que faltan se redondean hacia arriba y nunca son negativos", () => {
    expect(minutosRestantes({ bloqueado: true, hasta: enMinutos(14.2) }, AHORA)).toBe(15);
    expect(minutosRestantes({ bloqueado: true, hasta: haceMinutos(5) }, AHORA)).toBe(0);
    expect(minutosRestantes({ bloqueado: false, hasta: null }, AHORA)).toBe(0);
  });
});

describe("vigencia de la sesión (CE-12 a CE-14)", () => {
  const marca = (inicioHaceMin: number, actividadHaceMin: number) =>
    ({ inicio: haceMinutos(inicioHaceMin), actividad: haceMinutos(actividadHaceMin) });

  test("CE-12 · con actividad reciente la sesión está viva", () => {
    const r = evaluarSesion(marca(60, 1), AHORA);
    expect(r.estado).toBe("viva");
  });

  test("CE-13 · a los 28 minutos sin actividad toca avisar", () => {
    const r = evaluarSesion(marca(60, MINUTOS_INACTIVIDAD - MINUTOS_AVISO), AHORA);
    expect(r.estado).toBe("por-vencer");
    if (r.estado === "por-vencer") expect(r.vence.getTime()).toBe(AHORA.getTime() + MINUTOS_AVISO * 60_000);
  });

  test("CE-12 · a los 30 minutos sin actividad se cierra", () => {
    expect(evaluarSesion(marca(60, MINUTOS_INACTIVIDAD), AHORA)).toEqual(
      { estado: "vencida", motivo: "inactividad" });
  });

  test("CE-14 · a las 12 horas se cierra aunque acabe de haber actividad", () => {
    expect(evaluarSesion(marca(HORAS_MAXIMAS * 60, 0), AHORA)).toEqual(
      { estado: "vencida", motivo: "maximo" });
  });

  test("CE-14 · cerca de las 12 horas también se avisa antes", () => {
    const r = evaluarSesion(marca(HORAS_MAXIMAS * 60 - 1, 0), AHORA);
    expect(r.estado).toBe("por-vencer");
  });

  test("CE-18 · una marca ausente se trata como sesión cerrada, nunca como viva", () => {
    expect(evaluarSesion(null, AHORA)).toEqual({ estado: "vencida", motivo: "inactividad" });
  });

  test("CE-18 · el plazo se mide siempre contra el reloj del servidor", () => {
    // La marca la firma el servidor, así que el navegador no puede escribir una
    // hora cualquiera. Aun así, una marca adelantada no da sesión eterna: sigue
    // valiendo 30 minutos desde ella y ni uno más.
    const marcaAdelantada = { inicio: haceMinutos(60), actividad: enMinutos(5) };
    expect(evaluarSesion(marcaAdelantada, enMinutos(34)).estado).toBe("por-vencer");
    expect(evaluarSesion(marcaAdelantada, enMinutos(35))).toEqual(
      { estado: "vencida", motivo: "inactividad" });
  });

  test("CE-14 · renovar conserva el inicio y mueve la actividad", () => {
    const original = marca(100, 50);
    const nueva = renovar(original, AHORA);
    expect(nueva.inicio).toEqual(original.inicio);
    expect(nueva.actividad).toEqual(AHORA);
  });

  test("CE-14 · renovar sin marca previa empieza una sesión nueva", () => {
    expect(renovar(null, AHORA)).toEqual({ inicio: AHORA, actividad: AHORA });
  });

  test("CE-15 · cada motivo tiene su mensaje y se distinguen", () => {
    expect(MENSAJE_DE_CIERRE.inactividad).not.toBe(MENSAJE_DE_CIERRE.maximo);
    expect(MENSAJE_DE_CIERRE.inactividad).toMatch(/30 minutos/);
    expect(MENSAJE_DE_CIERRE.maximo).toMatch(/12 horas/);
  });
});

describe("texto del correo (CE-20, CE-27)", () => {
  const enlace = "https://sigfie-adei.vercel.app/restablecer?t=abc123";
  const armado = correoDeRestablecimiento({ nombreUsuario: "aura.gomez", enlace });

  test("CE-27 · lleva el nombre de usuario, el enlace una sola vez y su vigencia", () => {
    expect(armado.texto).toContain("aura.gomez");
    expect(armado.texto.split(enlace)).toHaveLength(2);
    expect(armado.texto).toMatch(/vence en una hora/);
    expect(armado.texto).toMatch(/una sola vez/);
  });

  test("CE-27 · dice qué hacer si no lo pidió", () => {
    expect(armado.texto).toMatch(/no haga nada/i);
  });

  test("CE-27 · el asunto dice de qué se trata sin revelar nada más", () => {
    expect(armado.asunto).toBe("Restablecer su contraseña de SIGFIE-ADEI");
    expect(armado.asunto).not.toContain("aura.gomez");
  });

  test("CE-27 · no lleva ningún dato de estudiantes", () => {
    for (const palabra of ["cédula", "cedula", "nota", "calificación", "estudiante", "teléfono"]) {
      expect(armado.texto.toLowerCase()).not.toContain(palabra);
    }
  });

  test("CE-20 · el mensaje de la solicitud no dice si la cuenta existe", () => {
    expect(MENSAJE_SOLICITUD).toMatch(/^Si esa cuenta existe/);
    expect(MENSAJE_SOLICITUD).toMatch(/no deseado/);
  });
});
