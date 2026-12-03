# Spec 004 — Endurecimiento del acceso

**Estado:** borrador (2026-12-02) · clarificación pendiente
**Fecha:** 2026-12-02
**Requisitos del SRS que cubre:** RF-14, RF-15 · RN-15, RN-17 ·
RNF-01, RNF-04, RNF-05, RNF-06, RNF-07, RNF-10 ·
Criterios diferidos de la spec 001 (tasks.md, bloque 4: T27, T28 y T29)

## Contexto y objetivo

El curso cerró el 7 de noviembre y el sistema queda para que ADEI lo use de verdad, con
nombres, cédulas y notas de personas reales, varias de ellas menores de edad. Las tres
defensas que faltan son todas de la puerta de entrada, y las tres se difirieron de la
spec 001 para no romper el principio 12 de la constitución:

1. **Nadie debe poder adivinar una contraseña a fuerza de intentos.** Hoy el ingreso
   acepta intentos sin límite: solo lo frena el límite por red de Supabase.
2. **Una sesión olvidada no debe quedar abierta.** La Asistente atiende en un
   mostrador y las computadoras de las sucursales se comparten.
3. **Recuperar el acceso no debe depender de que otra persona esté disponible.** El
   2 de diciembre la única Asistente perdió su contraseña y nadie en el sistema podía
   restablecérsela: hubo que correr un script con las claves del proyecto. Eso es un
   parche, no una solución.

La spec cierra además el único criterio de la 003 que quedó con margen dudoso
(003·CE-20, rendimiento del filtrado) midiéndolo donde corresponde.

Orden: 001 Base y registro → 002 Captura académica → 003 Consulta y reportes →
**004 Endurecimiento del acceso**.

## Actores

- **Cualquier usuario**: queda sujeto al bloqueo por intentos y al cierre de sesión;
  si tiene correo registrado, recupera su acceso por sí mismo.
- **Asistente de Dirección**: levanta bloqueos y restablece contraseñas, como hasta ahora.
- **Dirección** (Director y Sub-directora): gana dos facultades nuevas y solo dos,
  restablecer una contraseña y levantar un bloqueo, para que la Asistente nunca
  quede sin quien la auxilie. Todo lo demás de cuentas le sigue negado.
- **Administrador técnico**: no gana nada en esta spec.

## Casos de uso del SRS involucrados

CU-01 Iniciar sesión · CU-03 Gestionar cuentas de usuario (restablecer y levantar
bloqueo) · CU-04 Consultar bitácora (los eventos nuevos)

## Historias de usuario

- HU-01: Como asistente de dirección, quiero que el sistema me pida usuario y contraseña, para que solo el personal autorizado vea la información de los estudiantes *(aquí: la parte que resiste los intentos repetidos)*.
- HU-13: Como usuario del sistema, quiero recuperar mi acceso por mi cuenta cuando olvido la contraseña, para no depender de que otra persona esté disponible.
- HU-14: Como asistente de dirección, quiero que una sesión olvidada se cierre sola, para que nadie use mi cuenta desde una computadora que dejé abierta.
- HU-15: Como dirección, quiero poder devolverle el acceso a la asistente si ella lo pierde, para que la academia no se quede sin quien administre el sistema.

## Criterios de aceptación (EARS)

Cada criterio declara el requisito, la regla o el criterio del SRS que lo origina.
Los que vienen de la spec 001 citan su número allá («001·CE-63»); el texto es el
mismo salvo donde se indica. «La Asistente» es quien tiene el rol Asistente de
Dirección; «Dirección», quien tiene ese rol; los permisos se suman (RN-17).

### A. Bloqueo por intentos fallidos (CU-01, RF-14, 001·P7)

- **CE-1** · *001·CE-63* — SI se registran 5 intentos de ingreso fallidos con un mismo nombre de usuario dentro de un lapso de 15 minutos, ENTONCES EL SISTEMA bloqueará el ingreso con ese nombre de usuario durante 15 minutos, exista o no la cuenta.
- **CE-2** · *001·CE-64* — MIENTRAS un nombre de usuario esté bloqueado, EL SISTEMA no validará la contraseña y mostrará el mismo mensaje exista o no la cuenta.
- **CE-3** · *001·CE-65* — CUANDO transcurren 15 minutos desde el bloqueo, EL SISTEMA lo levantará sin intervención de nadie.
- **CE-4** · *001·CE-66, A1* — CUANDO la Asistente o la Dirección levanta el bloqueo de una cuenta antes de tiempo, EL SISTEMA permitirá ingresar de inmediato.
- **CE-5** · *001·CE-67* — CUANDO un usuario ingresa con éxito, EL SISTEMA reiniciará su conteo de intentos fallidos.
- **CE-6** · *001·CE-68, RF-15* — CUANDO un nombre de usuario se bloquea o se desbloquea, EL SISTEMA lo registrará en la auditoría.
- **CE-7** · *001·CE-69* — EL SISTEMA contará los intentos sobre el nombre de usuario en minúsculas, de modo que escribirlo con otras mayúsculas no reinicie el conteo.
- **CE-8** · *CU-03* — EL SISTEMA mostrará en la pantalla de Cuentas qué cuentas están bloqueadas y hasta qué hora, y permitirá levantar el bloqueo desde ahí.
- **CE-9** · *001·CE-3* — EL SISTEMA no revelará en la pantalla de ingreso cuántos intentos quedan, ni si el nombre de usuario existe, ni si la cuenta está bloqueada.
- **CE-10** · *RNF-10* — EL SISTEMA guardará de cada intento fallido solo el nombre de usuario escrito y el momento; nunca la contraseña probada.
- **CE-11** · *A2* — SI el nombre de usuario escrito no corresponde a ninguna cuenta, ENTONCES EL SISTEMA contará el intento igual, y descartará esos conteos a los 15 minutos sin dejar registro permanente.

### B. Cierre de sesión por inactividad y duración máxima (001·A1)

- **CE-12** · *001·CE-88* — SI pasan 30 minutos sin actividad en una sesión, ENTONCES EL SISTEMA la cerrará.
- **CE-13** · *001·CE-89* — CUANDO faltan 2 minutos para el cierre por inactividad, EL SISTEMA avisará al usuario y le permitirá seguir conectado.
- **CE-14** · *001·CE-90* — SI una sesión cumple 12 horas, ENTONCES EL SISTEMA la cerrará aunque haya actividad.
- **CE-15** · *A3* — CUANDO una sesión se cierra por inactividad o por las 12 horas, EL SISTEMA lo dirá en la pantalla de ingreso, distinguiendo el motivo de un cierre voluntario.
- **CE-16** · *A3* — EL SISTEMA no mantendrá viva una sesión por el solo hecho de tener una pestaña abierta: el aviso de los 2 minutos exigirá una acción de la persona.
- **CE-17** · *A4* — SI la sesión venció mientras había un formulario a medio llenar, ENTONCES EL SISTEMA no guardará nada a medias y pedirá ingresar de nuevo.
- **CE-18** · *RNF-05* — EL SISTEMA decidirá el cierre en el servidor, de modo que cambiar la hora del navegador no alargue la sesión.

### C. Restablecimiento por correo (001·P2, 001·A5)

- **CE-19** · *001·CE-10* — DONDE el usuario tenga un correo registrado, EL SISTEMA le permitirá solicitar por sí mismo un enlace de restablecimiento enviado a ese correo.
- **CE-20** · *001·CE-11* — SI se solicita un restablecimiento para un usuario inexistente o sin correo registrado, ENTONCES EL SISTEMA responderá con el mismo mensaje que en el caso exitoso.
- **CE-21** · *001·CE-71* — EL SISTEMA dará al enlace de restablecimiento una validez de 1 hora.
- **CE-22** · *001·CE-72* — CUANDO un enlace de restablecimiento se usa, EL SISTEMA lo invalidará para cualquier uso posterior.
- **CE-23** · *001·CE-5* — CUANDO el usuario fija su contraseña desde el enlace, EL SISTEMA exigirá al menos 8 caracteres, las mismas reglas del cambio desde el sistema.
- **CE-24** · *A5* — CUANDO el usuario fija su contraseña desde el enlace, EL SISTEMA reiniciará su conteo de intentos y levantará el bloqueo que tuviera.
- **CE-25** · *RF-15* — EL SISTEMA registrará en la auditoría la solicitud del enlace y el cambio de contraseña, sin guardar el enlace ni la contraseña.
- **CE-26** · *A6* — SI una misma cuenta solicita más de 3 enlaces dentro de una hora, ENTONCES EL SISTEMA no enviará más correos y responderá con el mismo mensaje de siempre.
- **CE-27** · *A7* — EL SISTEMA enviará el correo en español, con el nombre de la academia como remitente visible, y sin incluir en él ningún dato del estudiante.
- **CE-28** · *A7* — SI el envío del correo falla, ENTONCES EL SISTEMA responderá el mismo mensaje de siempre y dejará el fallo registrado para que la Dirección lo vea en la bitácora.

### D. Recuperación del acceso sin correo (CU-03, RN-17, A8)

- **CE-29** · *A8* — EL SISTEMA permitirá a la Dirección restablecer la contraseña de cualquier cuenta de su organización y entregarle una contraseña temporal, con las mismas condiciones del restablecimiento que hace la Asistente (001·CE-8).
- **CE-30** · *A8* — EL SISTEMA permitirá a la Dirección levantar el bloqueo de una cuenta de su organización.
- **CE-31** · *001·CE-61* — SI un usuario cuyos roles son solo Dirección intenta crear una cuenta, cambiar sus roles, desactivarla o modificar cualquier otro dato suyo, ENTONCES EL SISTEMA lo rechazará: las dos facultades anteriores son las únicas que gana.
- **CE-32** · *RF-15* — CUANDO la Dirección restablece una contraseña o levanta un bloqueo, EL SISTEMA lo registrará en la auditoría con su nombre y el de la cuenta afectada.
- **CE-33** · *001·CE-62* — EL SISTEMA aplicará las dos facultades sobre los datos mismos, de modo que se cumplan también cuando la petición no pasa por la interfaz.

### E. Rendimiento pendiente de la spec 003

- **CE-34** · *003·CE-20, RNF-01, RNF-07* — MIENTRAS haya hasta 20,000 inscripciones y 20,000 estudiantes registrados, EL SISTEMA responderá el filtrado por estado académico en menos de 2 segundos, medido contra PostgreSQL.

### F. Para todas las pantallas de esta spec

- **CE-35** · *RNF-06* — EL SISTEMA permitirá operar la solicitud del enlace y el cambio de contraseña en una pantalla de 360 px de ancho sin desplazamiento horizontal.
- **CE-36** · *RNF-04* — EL SISTEMA usará la identidad visual de ADEI en las pantallas y en el correo, sin inventar colores ni tipografías.

## Requisitos no funcionales aplicables

| RNF | Dónde aplica | Qué exige aquí |
|---|---|---|
| RNF-01 | Ingreso y filtrado | El bloqueo no debe agregar un retraso perceptible al ingreso; CE-34 |
| RNF-04 | Pantallas y correo | Identidad visual de ADEI |
| RNF-05 | Las dos facultades de Dirección | Se cumplen sobre los datos, no solo en la interfaz |
| RNF-06 | Solicitud y cambio de contraseña | Operables a 360 px |
| RNF-07 | CE-34 | 20,000 estudiantes sin degradar RNF-01 |
| RNF-10 | Auditoría y correo | Ley 787: queda registro de cada cambio de acceso y el correo no lleva datos de estudiantes |

## Restricciones para el plan

- **K1** — Costo cero sin excepciones (constitución, principios 7 y 11). El servicio de
  correo debe tener una capa gratuita permanente apta para uso real. ADEI no tiene
  dominio propio (Dirk, 2-dic), así que el remitente será un correo de la academia
  verificado ante el proveedor.
- **K2** — El cierre por inactividad y la duración máxima de sesión que trae Supabase
  son del plan Pro (plan 001, §1). Se implementan por cuenta propia.
- **K3** — El hook de verificación de contraseña de Supabase es de Team y Enterprise
  (plan 001, §1). El bloqueo se implementa en el servidor de la app.
- **K4** — El bloqueo cuenta por nombre de usuario, no por dirección de red: las tres
  sucursales pueden salir a Internet por la misma dirección y bloquearse entre sí.

## Casos límite

- Alguien escribe mal a propósito el usuario de la Asistente para dejarla fuera: el bloqueo dura 15 minutos y se levanta solo (CE-3); además la Dirección puede levantarlo antes (CE-4).
- Dos pestañas abiertas de la misma sesión: el aviso aparece en la que está a la vista; si la persona sigue conectada en una, la sesión sigue viva para las dos.
- Reloj del navegador cambiado a mano: no alarga la sesión, porque el cierre lo decide el servidor (CE-18).
- Enlace de restablecimiento abierto en otro navegador o en el teléfono: funciona, porque no depende de la sesión; sigue siendo de un solo uso.
- Correo registrado que ya no existe o rebota: el usuario ve el mismo mensaje de siempre; el rebote se ve en el panel del proveedor, no en el sistema.
- Se agota la cuota del proveedor de correo: CE-28, mismo mensaje y registro del fallo.
- La Dirección restablece su propia contraseña: permitido; es una cuenta de su organización.
- Un usuario pide el enlace y, antes de usarlo, la Asistente le entrega una temporal: vale la última que se haya fijado; el enlace sigue siendo de un solo uso y caduca a la hora.
- Cuenta inactiva que pide el enlace: mismo mensaje, sin enviar nada (001·CE-4 ya niega su ingreso).
- Sesión que cumple 12 horas mientras se descarga el respaldo (003): la descarga ya iniciada termina; la siguiente petición pide ingresar.

## Fuera de alcance

| Qué | Por qué |
|---|---|
| Segundo factor de autenticación (2FA) | El personal de ADEI son tres o cuatro personas con teléfonos propios y sin correo institucional; el costo de uso supera el beneficio frente al bloqueo y la auditoría |
| Bloqueo por dirección de red o por país | K4: las sucursales pueden compartir dirección de salida y se bloquearían entre sí |
| CAPTCHA en el ingreso | Añade un servicio de terceros y estorba a quien usa el sistema todos los días; el bloqueo de CE-1 cubre el mismo riesgo |
| Caducidad periódica obligatoria de contraseñas | NIST SP 800-63B la desaconseja: lleva a contraseñas más débiles y anotadas |
| Comparar la contraseña contra listas de contraseñas filtradas | Requiere un servicio externo; se puede retomar si aparece uno gratuito y confiable |
| Avisar por correo de un ingreso desde un equipo nuevo | Necesita identificar equipos y gasta cuota de correo; la bitácora ya deja el rastro |
| Expulsar a la fuerza una sesión abierta en otro equipo | Supabase no lo permite en la capa gratuita; desactivar la cuenta sí corta el acceso (001·CE-7) |

## Datos de prueba

Todos sintéticos (constitución, principio 3). Para el bloqueo y la sesión, un reloj
inyectado, como en la spec 001 (plan 001, §7). Para el correo, una bandeja de prueba
del proveedor; nunca un correo real de nadie de ADEI. Para CE-34 se reutiliza el
conjunto de 20,000 estudiantes de la spec 003.

## Criterios de finalización

- Los 36 CE con test automático en verde, o con renglón firmado en la lista de comprobación manual si son de interfaz.
- Tabla de trazabilidad CE → RF/RN/A completa, sin huecos.
- `npm run test` y `npx tsc --noEmit` sin errores.
- Pruebas de seguridad del bloque (Newman) en verde contra la copia local, con la sección de bloqueo que la spec 001 declaró fuera de alcance.
- `docs/seguridad/resultados.md` con la sección de esta spec.
- Lista de comprobación manual completa en producción.

## Lista de comprobación manual

| # | Qué se hace | Qué debe pasar | CE | ✓ |
|---|---|---|---|---|
| 1 | Fallar 5 veces el ingreso con un usuario que existe | Al sexto intento, mensaje de bloqueo; la contraseña correcta tampoco entra | CE-1, CE-2 | ☐ |
| 2 | Fallar 5 veces con un usuario que no existe | El mismo mensaje que en el renglón 1, palabra por palabra | CE-2, CE-9 | ☐ |
| 3 | Esperar 15 minutos y volver a intentar | Entra con la contraseña correcta | CE-3 | ☐ |
| 4 | Bloquear una cuenta y levantarla desde Cuentas como Asistente | Entra de inmediato | CE-4, CE-8 | ☐ |
| 5 | Lo mismo, pero como Dirección | Entra de inmediato; la Dirección no ve botones de crear ni desactivar | CE-4, CE-30, CE-31 | ☐ |
| 6 | Fallar 3 veces y luego entrar bien | El conteo vuelve a cero: 4 fallos después no bloquean | CE-5 | ☐ |
| 7 | Revisar la bitácora como Dirección | Están el bloqueo, el desbloqueo y quién lo hizo; no hay contraseñas | CE-6, CE-10, CE-32 | ☐ |
| 8 | Dejar la sesión quieta 28 minutos | Aparece el aviso de los 2 minutos | CE-13 | ☐ |
| 9 | No tocar nada tras el aviso | La sesión se cierra y la pantalla de ingreso dice el motivo | CE-12, CE-15 | ☐ |
| 10 | Pulsar «Seguir conectado» en el aviso | La sesión continúa y el contador vuelve a empezar | CE-13, CE-16 | ☐ |
| 11 | Abrir un formulario, dejar vencer la sesión y enviarlo | Pide ingresar de nuevo y no guarda nada | CE-17 | ☐ |
| 12 | Atrasar el reloj del equipo y esperar el cierre | Se cierra igual, a los 30 minutos reales | CE-18 | ☐ |
| 13 | Pedir el enlace con una cuenta que tiene correo | Llega el correo en español, con el remitente de ADEI, y deja fijar la contraseña | CE-19, CE-27 | ☐ |
| 14 | Pedir el enlace con un usuario inexistente y con uno sin correo | El mismo mensaje que en el renglón 13 | CE-20 | ☐ |
| 15 | Usar dos veces el mismo enlace | La segunda vez lo rechaza | CE-22 | ☐ |
| 16 | Abrir un enlace de más de una hora | Lo rechaza y ofrece pedir otro | CE-21 | ☐ |
| 17 | Fijar desde el enlace una contraseña de 6 caracteres | La rechaza y explica el mínimo | CE-23 | ☐ |
| 18 | Bloquear la cuenta y luego recuperarla por correo | Entra de inmediato con la contraseña nueva | CE-24 | ☐ |
| 19 | Pedir 4 enlaces seguidos para la misma cuenta | Llegan 3; el cuarto responde igual pero no llega | CE-26 | ☐ |
| 20 | Abrir la solicitud y el cambio en un teléfono de 360 px | Todo cabe, sin desplazamiento horizontal | CE-35, CE-36 | ☐ |

## Impacto en el documento del curso

El curso cerró el 7 de noviembre y el documento ya fue calificado; estos cambios se
anotan para que el documento siga describiendo el sistema real, no para una entrega.

- **CU-03 y RN-17:** la Dirección gana dos facultades, restablecer contraseña y levantar
  bloqueo, y solo esas. El resto de la gestión de cuentas sigue siendo exclusivo de la
  Asistente (CE-31). Afecta la matriz de permisos y el CU-03 del SRS.
- **CU-01:** el flujo de ingreso suma el bloqueo por intentos y el cierre de sesión.
- **HU nuevas:** HU-13, HU-14 y HU-15.
- **Arquitectura y despliegue:** aparece un proveedor de correo externo como componente,
  con su justificación de costo cero.
