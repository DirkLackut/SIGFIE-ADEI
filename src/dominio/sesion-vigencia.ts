/**
 * Vigencia de la sesión (spec 004, CE-12 a CE-18).
 *
 * El servidor guarda dos horas en una marca firmada: cuándo empezó la sesión y
 * cuándo fue la última actividad. Esta lógica decide, sin tocar la base y sin
 * creerle al reloj del navegador (CE-18), si la sesión sigue viva, si toca
 * avisar o si hay que cerrarla.
 */

/** Sin actividad durante este tiempo, la sesión se cierra (CE-12). */
export const MINUTOS_INACTIVIDAD = 30;
/** Cuánto antes del cierre se avisa (CE-13). */
export const MINUTOS_AVISO = 2;
/** Duración máxima, haya o no actividad (CE-14). */
export const HORAS_MAXIMAS = 12;

const MINUTO = 60_000;

export interface MarcaDeSesion {
  /** Cuándo empezó la sesión. */
  inicio: Date;
  /** Última actividad de la persona. */
  actividad: Date;
}

export type MotivoDeCierre = "inactividad" | "maximo";

export type Vigencia =
  | { estado: "viva"; vence: Date }
  | { estado: "por-vencer"; vence: Date }
  | { estado: "vencida"; motivo: MotivoDeCierre };

/**
 * Evalúa la marca. Una marca ausente o ilegible se trata como sesión vencida por
 * inactividad: ante la duda se cierra, nunca se deja abierta (CE-18).
 */
export function evaluarSesion(marca: MarcaDeSesion | null, ahora: Date): Vigencia {
  if (!marca) return { estado: "vencida", motivo: "inactividad" };

  const limiteMaximo = marca.inicio.getTime() + HORAS_MAXIMAS * 60 * MINUTO;
  if (ahora.getTime() >= limiteMaximo) return { estado: "vencida", motivo: "maximo" };

  const limiteInactividad = marca.actividad.getTime() + MINUTOS_INACTIVIDAD * MINUTO;
  if (ahora.getTime() >= limiteInactividad) return { estado: "vencida", motivo: "inactividad" };

  // El cierre llega por lo que ocurra primero.
  const vence = new Date(Math.min(limiteInactividad, limiteMaximo));
  const avisarDesde = vence.getTime() - MINUTOS_AVISO * MINUTO;
  return ahora.getTime() >= avisarDesde ? { estado: "por-vencer", vence } : { estado: "viva", vence };
}

/** La marca que se guarda al renovar: el inicio no cambia, la actividad sí (CE-14). */
export function renovar(marca: MarcaDeSesion | null, ahora: Date): MarcaDeSesion {
  return { inicio: marca?.inicio ?? ahora, actividad: ahora };
}

/** Lo que se le dice a la persona en la pantalla de ingreso (CE-15). */
export const MENSAJE_DE_CIERRE: Record<MotivoDeCierre, string> = {
  inactividad: "Su sesión se cerró por 30 minutos sin actividad. Vuelva a ingresar.",
  maximo: "Su sesión alcanzó las 12 horas y se cerró. Vuelva a ingresar.",
};
