/**
 * Texto del correo de restablecimiento (spec 004, CE-27).
 *
 * En español y sin ningún dato de estudiantes: el mensaje sale de los servidores
 * de un tercero y la Ley 787 no permite pasearle datos personales sin necesidad
 * (RNF-10). Lo único que identifica es el nombre de usuario de quien lo pidió.
 */
export const ACADEMIA = "Academia de Enseñanza en Inglés ADEI";
/** Vigencia del enlace, en horas (CE-21). La base aplica la misma. */
export const HORAS_VIGENCIA_ENLACE = 1;

export interface CorreoArmado {
  asunto: string;
  texto: string;
}

export function correoDeRestablecimiento(datos: { nombreUsuario: string; enlace: string }): CorreoArmado {
  const { nombreUsuario, enlace } = datos;
  return {
    asunto: "Restablecer su contraseña de SIGFIE-ADEI",
    texto: [
      `Alguien pidió restablecer la contraseña de la cuenta «${nombreUsuario}» en el sistema de la ${ACADEMIA}.`,
      "",
      "Para elegir una contraseña nueva, abra este enlace:",
      enlace,
      "",
      `El enlace vence en ${HORAS_VIGENCIA_ENLACE === 1 ? "una hora" : `${HORAS_VIGENCIA_ENLACE} horas`} y sirve una sola vez.`,
      "Si usted no lo pidió, no haga nada: su contraseña sigue igual.",
      "",
      ACADEMIA,
    ].join("\n"),
  };
}

/** Lo que se responde siempre, haya o no cuenta y haya o no correo (CE-20). */
export const MENSAJE_SOLICITUD =
  "Si esa cuenta existe y tiene un correo registrado, le enviamos un enlace. " +
  "Revise su bandeja de entrada y la carpeta de correo no deseado; el enlace vence en una hora.";
