/**
 * Política del bloqueo por intentos fallidos (spec 004, CE-1 a CE-5).
 *
 * Las mismas cifras que aplica la migración 015. La verdad vive en la base,
 * porque el bloqueo debe cumplirse aunque la petición no pase por la aplicación
 * (001·CE-62); aquí están para que el servidor y las pantallas digan lo mismo
 * que hace la base, y una prueba compara ambos lados (t30).
 *
 * Base: OWASP Authentication Cheat Sheet y NIST SP 800-63B (001·P7).
 */

/** Intentos fallidos que se toleran antes de bloquear. */
export const INTENTOS_PERMITIDOS = 5;
/** Lapso dentro del cual se cuentan esos intentos. */
export const MINUTOS_VENTANA = 15;
/** Cuánto dura el bloqueo una vez declarado. */
export const MINUTOS_BLOQUEO = 15;

export interface EstadoBloqueo {
  bloqueado: boolean;
  /** Hora en que se levanta solo. Nula si no está bloqueado. */
  hasta: Date | null;
}

const MINUTO = 60_000;

/**
 * Cuántos de esos intentos cuentan todavía. Los anteriores a la ventana ya no.
 * La base hace lo mismo al contar y al limpiar (D39).
 */
export function intentosQueCuentan(momentos: Date[], ahora: Date): number {
  const desde = ahora.getTime() - MINUTOS_VENTANA * MINUTO;
  return momentos.filter((m) => m.getTime() >= desde).length;
}

/** Si con este intento se llega al límite, hay que bloquear. */
export function alcanzaElLimite(momentos: Date[], ahora: Date): boolean {
  return intentosQueCuentan(momentos, ahora) >= INTENTOS_PERMITIDOS;
}

/** Hasta cuándo dura un bloqueo declarado ahora. */
export function hastaCuandoBloquea(ahora: Date): Date {
  return new Date(ahora.getTime() + MINUTOS_BLOQUEO * MINUTO);
}

/**
 * Si el bloqueo sigue vigente. Se vuelve a comprobar contra el reloj porque
 * entre la respuesta de la base y el momento de usarla pasa tiempo, y porque un
 * «hasta» ya pasado no debe dejar a nadie fuera (CE-3).
 */
export function bloqueoVigente(estado: EstadoBloqueo, ahora: Date): boolean {
  return estado.bloqueado && estado.hasta !== null && estado.hasta.getTime() > ahora.getTime();
}

/** Minutos que faltan para que se levante, redondeados hacia arriba. Nunca negativo. */
export function minutosRestantes(estado: EstadoBloqueo, ahora: Date): number {
  if (!bloqueoVigente(estado, ahora)) return 0;
  return Math.ceil((estado.hasta!.getTime() - ahora.getTime()) / MINUTO);
}
