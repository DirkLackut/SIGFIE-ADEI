# Tareas — Spec 004 Endurecimiento del acceso

Se ejecutan por bloques, igual que las anteriores: dentro de un bloque se sigue sin
parar; se para al terminar el bloque, cuando una tarea necesita la PC, cuando algo
cambia la spec o el plan, o cuando algo falla sin arreglo dentro del criterio.
Pruebas primero: se escriben, se ven fallar y después se implementa.

**Aquí** = en la nube de trabajo, con PGlite y la copia local. **PC** = en la
computadora de Dirk. **[cuenta]** = necesita la cuenta de Brevo creada.

## Bloque A — Base de datos (`015_endurecimiento_del_acceso.sql`, con pruebas en PGlite)

- [x] **T1 · Aquí** Parte 1: tablas `intento_ingreso` y `bloqueo_ingreso`, tipo de
  acción «Bloqueo», sin RLS concedida a nadie, y las funciones `estado_bloqueo`,
  `registrar_intento_fallido` y `limpiar_intentos`, con la limpieza oportunista.
  CE-1 a CE-3, CE-5 a CE-7, CE-10, CE-11. Prueba: `t30-bloqueo`.
  - Hecho cuando: cinco intentos seguidos crean el bloqueo; el sexto no toca Auth;
    a los 15 minutos del reloj inyectado se levanta solo; un ingreso bueno limpia el
    conteo; un nombre inexistente se cuenta igual y sus filas desaparecen a los 15
    minutos; el bloqueo queda en la auditoría y la contraseña probada no aparece en
    ninguna parte.

- [x] **T2 · Aquí** Parte 2: `levantar_bloqueo`, `marcar_contrasena_temporal` y
  `cuentas_bloqueadas`, las tres para Asistente y Dirección. CE-4, CE-8, CE-29,
  CE-30, CE-32, CE-33. Prueba: `t30-bloqueo`.
  - Hecho cuando: la Asistente y la Dirección pueden las tres cosas; un Profesor no
    puede ninguna y su intento queda registrado como denegación; la Dirección sigue
    sin poder crear, editar roles ni desactivar cuentas (CE-31), comprobado desde la
    base y no solo desde la interfaz.

- [x] **T3 · Aquí** Parte 3: tabla `restablecimiento` y funciones
  `pedir_restablecimiento` y `canjear_restablecimiento`. CE-19 a CE-22, CE-25, CE-26.
  Prueba: `t31-restablecimiento`.
  - Hecho cuando: una cuenta activa con correo recibe su fila; una inexistente, una
    sin correo y una inactiva devuelven exactamente lo mismo; el cuarto pedido de la
    hora no crea fila; el token vencido y el ya usado se rechazan; en la tabla solo
    está el `sha256`, nunca el token.

> Bloque A cerrado el 2026-12-02: 41 pruebas nuevas en verde (t30: 27, t31: 15, menos la
> de coherencia que cuenta en t30). Escritas primero y vistas fallar (sin la 015, las 40
> fallaban por «relation does not exist»). La centinela `t11-permisos` se actualizó con
> las tres tablas y las once funciones nuevas: sin eso, la suite avisa, que es su oficio.

## Bloque B — Dominio puro

- [x] **T4 · Aquí** `src/dominio/bloqueo.ts`: cuántos intentos quedan, cuándo se
  bloquea y hasta cuándo, con el reloj inyectado. CE-1, CE-3, CE-5.
  - Hecho cuando: los casos de borde están probados (el quinto intento justo en el
    minuto 15, el sexto dentro del bloqueo, el primero después de vencer).

- [x] **T5 · Aquí** `src/dominio/sesion-vigencia.ts`: inactividad de 30 minutos, aviso
  a los 28 y corte a las 12 horas, sobre una marca con hora de inicio y hora de última
  actividad. CE-12 a CE-14, CE-18.
  - Hecho cuando: una marca manipulada o ilegible se trata como sesión vencida; mover
    el reloj hacia atrás no alarga nada; las 12 horas ganan aunque haya actividad.

- [x] **T6 · Aquí** `src/dominio/correo.ts`: asunto y texto del mensaje, con el nombre
  de usuario y el enlace. CE-27.
  - Hecho cuando: el texto no contiene ningún dato de estudiante; una prueba verifica
    que el enlace aparece una sola vez y que el mensaje dice la vigencia.

> Bloque B cerrado el 2026-12-02: 23 pruebas en `tests/dominio/acceso-004.test.ts`.
> Una prueba en t30 compara las cifras de la base con las del dominio (intentos, ventana,
> duración del bloqueo y vigencia del enlace), como t05 hace con `normalizar()`: si la
> política cambia en un lado y no en el otro, la suite lo dice.
> Suite completa: **875 pruebas en verde**, `tsc` y `eslint` limpios.

> Next 16.4.3 → **16.4.6** (2-dic, decisión de Dirk): cierra los 7 avisos moderados del
> paquete, entre ellos la fuga de cookies `httpOnly` en rutas Edge que toca a esta spec
> (R7 del plan). `npm audit --omit=dev` vuelve a 0; suite, `tsc` y build comprobados con
> la versión nueva. El arreglo estaba en la 16.4.5, no en la 16.5.0 publicada ese día.

## Bloque C — Servidor y pantallas

- [ ] **T7 · Aquí** `src/servidor/marca-sesion.ts` (firmar y leer con `SESION_SECRETO`)
  y el enganche en `proxy.ts`: renovar en cada petición, cerrar al vencer y mandar a
  `/ingresar` con el motivo. CE-12, CE-14, CE-15, CE-18.
  - Hecho cuando: la cookie es `httpOnly`, `secure` y `sameSite=lax`; una marca de
    otro secreto no vale; el cierre no borra nada a medias.

- [ ] **T8 · Aquí** Aviso de inactividad en el diseño del sistema, con «Seguir
  conectado». CE-13, CE-16, CE-17.
  - Hecho cuando: el aviso sale a los 28 minutos; si nadie responde, la sesión se
    cierra; tener la pestaña abierta no la mantiene viva; un formulario a medio llenar
    no se envía solo ni se guarda a medias.

- [ ] **T9 · Aquí** Bloqueo en el ingreso: `src/servidor/bloqueo.ts` y el enganche en
  `ingreso.ts`, antes de llamar a Auth. CE-1, CE-2, CE-9.
  - Hecho cuando: el mensaje es idéntico para una cuenta que existe y para una que no;
    con el nombre bloqueado no se llama a Auth ni una vez (comprobado con el doble de
    prueba); la pantalla no dice cuántos intentos quedan.

- [ ] **T10 · Aquí** `/cuentas`: marca de bloqueada con su hora, botón «Levantar
  bloqueo» y acceso de Dirección limitado a restablecer y levantar. CE-8, CE-29 a
  CE-31.
  - Hecho cuando: Dirección entra y ve solo esos dos botones; los demás no se dibujan
    y la base los niega igual si se piden a mano.

- [ ] **T11 · Aquí · [cuenta]** `src/servidor/correo.ts`: envío por la API de Brevo,
  con fallo registrado como «Incidente». CE-28.
  - Hecho cuando: las pruebas usan un doble y no tocan la red; un fallo de la API no
    cambia la respuesta al usuario y sí deja el registro.

- [ ] **T12 · Aquí** Pantallas `/recuperar` y `/restablecer`, con el enlace desde
  `/ingresar`. CE-19 a CE-24, CE-35, CE-36.
  - Hecho cuando: la respuesta de `/recuperar` es la misma palabra por palabra en los
    cuatro casos; fijar la contraseña limpia intentos y bloqueo; todo cabe a 360 px;
    la marca de ADEI es la de la skill `marca-adei`.

- [ ] **T12b · PC** Revisión automática en cada PR (`.github/workflows/`): `npm test`,
  `npx tsc --noEmit` y `npm audit --omit=dev`. Decidido con Dirk el 2-dic: SIGFIE no la
  tenía, a diferencia de TEPEXA, y las pruebas dependían de que alguien se acordara.
  - Hecho cuando: un PR de prueba muestra la comprobación corriendo y bloquea si falla.
    Los archivos bajo `.github/` los crea Claude Code en la PC, no se copian desde la nube.

## Bloque D — Verificación y entrega

- [ ] **T13 · PC · [cuenta]** Cuenta de Brevo: remitente verificado, clave API, y las
  cuatro variables en `.env.local` y en Vercel. **Ninguna pasa por el chat.**
  - Hecho cuando: un envío de prueba a la dirección de Dirk llega con el remitente
    correcto; `.env.example` dice que el remitente es provisional (D45).

- [ ] **T14 · PC** Medir CE-34 contra PostgreSQL con los 20,000 registros de la 003
  (D46). Si pasa de 2 s, probar el índice del plan y volver a medir.
  - Hecho cuando: hay un número escrito de PostgreSQL real; si no baja de 2 s, queda
    anotado con su causa para decidirlo con Dirk.

- [ ] **T15 · Aquí** Pruebas de seguridad del bloque con Newman, contra la copia local:
  las funciones de servicio no responden con la clave anónima; Dirección no crea ni
  desactiva cuentas por la API; el ingreso bloqueado no distingue cuentas.
  - Hecho cuando: el informe queda en `docs/seguridad/resultados.md`, sección de la 004.

- [ ] **T16 · PC** Entrega: rama, `npx supabase db push --linked`, `npm run tipos`,
  `npm run verificar:supabase` y PR.
  - Hecho cuando: el PR está fusionado y la app desplegada responde.

- [ ] **T17 · PC · [demo]** Lista de comprobación manual en producción (20 renglones).
  - Hecho cuando: los 20 renglones están firmados y las evidencias quedan en
    `evidencias\\spec-004\\pruebas-manuales\\` con su `INDICE.md`.

- [ ] **T18 · Aquí** Cierre: marcar la lista, actualizar `docs/estado-y-decisiones.md`,
  anotar en `docs/HANDOFF`-equivalente lo que cambió para la Dirección y agregar al
  manual de usuario el procedimiento de recuperación y el del script como último
  recurso.
  - Hecho cuando: una persona que no estuvo en estas sesiones sabe qué hacer si la
    Asistente pierde el acceso.

## Pendientes heredados que se cierran aquí

- [ ] **T19 · PC** 001·T26: lista de comprobación manual de la spec 001 (14 renglones).
- [ ] **T20 · Aquí** 001·T32: guía de uso en el README.
- [ ] **T21 · PC** Subir `scripts/restablecer-contrasena.mts` y su línea en
  `package.json`, que quedaron sin versionar el 18 de noviembre, y documentarlo como
  último recurso (va con T18).

## Trazabilidad: criterios por tarea

| CE | Tareas |
|---|---|
| CE-1 a CE-3 | T1, T4, T9 |
| CE-4 | T2, T10 |
| CE-5 a CE-7 | T1, T4 |
| CE-8 | T2, T10 |
| CE-9 | T9 |
| CE-10, CE-11 | T1 |
| CE-12 a CE-14 | T5, T7, T8 |
| CE-15 | T7 |
| CE-16, CE-17 | T8 |
| CE-18 | T5, T7 |
| CE-19 a CE-22 | T3, T12 |
| CE-23, CE-24 | T12 |
| CE-25, CE-26 | T3 |
| CE-27 | T6 |
| CE-28 | T11 |
| CE-29 a CE-31 | T2, T10 |
| CE-32, CE-33 | T2 |
| CE-34 | T14 |
| CE-35, CE-36 | T12 |
