# Plan — Spec 004 Endurecimiento del acceso

**Fecha:** 2026-12-02 · **Estado:** borrador
**Base:** siguen vigentes los planes de la 001 (arquitectura, seguridad, auditoría,
pruebas, identidad visual), de la 002 (D24 a D29) y de la 003 (D30 a D37). Aquí solo
va lo nuevo.

## 1. Qué se agrega

| Capa | Nuevo |
|---|---|
| Base | Migración `015_endurecimiento_del_acceso.sql`: tablas `intento_ingreso`, `bloqueo_ingreso` y `restablecimiento`; tipo de acción «Bloqueo» en la bitácora; las operaciones de §4 |
| Dominio | `src/dominio/bloqueo.ts` (cuándo bloquear y hasta cuándo), `src/dominio/sesion-vigencia.ts` (inactividad, aviso y 12 h, con reloj inyectado), `src/dominio/correo.ts` (texto del mensaje) |
| Servidor | `src/servidor/bloqueo.ts`, `src/servidor/marca-sesion.ts` (firmar y leer la marca), `src/servidor/correo.ts` (envío por Brevo), `src/servidor/restablecer.ts` |
| Pantallas | `/recuperar` (pedir el enlace) y `/restablecer` (fijar la contraseña), las dos públicas; aviso de inactividad en el diseño del sistema; cuentas bloqueadas y su botón en `/cuentas` |
| Pruebas | `tests/dominio/bloqueo.test.ts` y `sesion-vigencia.test.ts`; `tests/bd/t30-bloqueo.test.ts` y `t31-restablecimiento.test.ts` en PGlite; `tests/app/t32-recuperacion.test.ts` |

Ninguna dependencia nueva de npm: el envío es una llamada HTTP y la firma usa
**Web Crypto** (`crypto.subtle`), no `node:crypto`. Corregido el 2-dic: `proxy.ts` corre
en el runtime Edge por omisión, donde `node:crypto` no está completo; Web Crypto existe
en los dos runtimes y así la marca se firma y se verifica igual corra donde corra.

## 2. Decisiones

| # | Decisión | Alternativa descartada | Por qué |
|---|---|---|---|
| D38 | **El conteo de intentos vive en `intento_ingreso`, con el nombre escrito en minúsculas y sin llave foránea a `usuario`**; el bloqueo ya declarado vive aparte, en `bloqueo_ingreso`, con su hora de vencimiento | Una ventana deslizante sobre los intentos, o una columna en `usuario` | CE-1 exige contar también nombres que no existen, y una llave foránea lo impediría. Separar el bloqueo de los intentos hace literal el CE-3 («15 minutos desde el bloqueo»): con una ventana deslizante el bloqueo se levantaría cuando el quinto intento saliera de la ventana, que no es lo mismo |
| D39 | **La limpieza es oportunista:** cada llamada borra los intentos de más de 15 minutos y los bloqueos vencidos | Una tarea programada | La capa gratuita de Supabase no trae tareas programadas (principio 11). Como toda consulta pasa por la función, la limpieza ocurre sola y la tabla no crece |
| D40 | **El bloqueo se consulta y se registra con la clave de servicio, antes de pedirle la contraseña a Auth** | Dejar que Auth falle y contar después | CE-2 exige no validar la contraseña mientras está bloqueado. Además, cada intento que no llega a Auth es un intento que no gasta su límite por red |
| D41 | **La inactividad y las 12 horas se calculan con una marca firmada en una cookie `httpOnly`**, que el proxy lee y renueva en cada petición | Guardar la última actividad en la base, o confiar en el reloj del navegador | Una escritura por cada clic contra la base castiga el RNF-01 y gasta cuota. La firma la hace el servidor con `SESION_SECRETO`, así que el navegador no puede estirar la sesión: reusar una marca vieja solo la cierra antes. Esto cumple CE-18 sin consultas extra |
| D42 | **El correo lo envía la app con la API de Brevo (`POST https://api.brevo.com/v3/smtp/email`), no el envío que trae Supabase Auth** | `supabase.auth.resetPasswordForEmail` con un SMTP configurado en Supabase | Las cuentas de Auth usan correos internos `u-<uuid>@sigfie.invalid` a propósito (plan 001, R3), así que Auth mandaría el enlace a una dirección inexistente. Cambiarlos por el correo real volvería adivinable el usuario de Auth y abriría la fuerza bruta directa contra su API, que es justo lo que esa decisión evitaba. Enviando nosotros, el correo real se queda en `public.usuario` y además controlamos el vencimiento, el uso único y el límite de 3 por hora |
| D43 | **El enlace lleva un token de 32 bytes al azar; en la base se guarda solo su `sha256`** | Guardar el token tal cual, o un JWT | Quien lea la tabla no puede usar los enlaces pendientes. No es un JWT porque hay que invalidarlo al usarlo (CE-22) y un JWT vale hasta que vence |
| D44 | **Las dos facultades de la Dirección son funciones nuevas `security definer`**, no políticas ampliadas sobre `usuario` | Ampliar la política de escritura de `usuario` al rol Dirección | D26: una política abierta dejaría a Dirección cambiar cualquier columna, incluidos roles y estado. Una función hace exactamente dos cosas y nada más, y deja CE-31 demostrable |
| D45 | **El remitente y la clave de Brevo son variables de entorno**, y arrancan con una cuenta de ejemplo de Dirk | Escribir el correo de ADEI en el código | Dirk confirmará el correo definitivo de la academia más adelante (2-dic). Cambiarlo será editar una variable en Vercel, sin tocar código ni volver a desplegar a mano |
| D46 | **CE-34 se mide contra PostgreSQL**, con la base local de Supabase y los 20,000 registros de la 003 | Seguir midiendo en PGlite | PGlite corre sobre WebAssembly y tarda de 2 a 3 veces más; el criterio habla del sistema, y el sistema corre sobre PostgreSQL. La medición en PGlite se conserva como señal temprana, con su propio margen |

## 3. Modelo de datos (`015_endurecimiento_del_acceso.sql`)

```
intento_ingreso
  nombre_usuario   text not null          -- en minúsculas, tal como se escribió
  momento          timestamptz not null default now()
  índice (nombre_usuario, momento)
  Sin RLS para nadie: solo la clave de servicio la toca, desde las funciones.

bloqueo_ingreso
  nombre_usuario   text primary key       -- en minúsculas
  desde            timestamptz not null default now()
  hasta            timestamptz not null
  Igual: solo la clave de servicio.

restablecimiento
  id               uuid primary key default gen_random_uuid()
  organizacion_id  uuid not null
  usuario_id       uuid not null
  token_sha256     text not null unique
  creado           timestamptz not null default now()
  vence            timestamptz not null   -- creado + 1 hora (CE-21)
  usado_en         timestamptz            -- nulo mientras no se use (CE-22)
  índice (usuario_id, creado)             -- para el límite de 3 por hora (CE-26)
```

La bitácora suma el tipo de acción **«Bloqueo»**, como la 014 sumó «Incidente».

## 4. Operaciones (`015`)

Todas `security definer` con `search_path = ''`, como las de la 014. Las tres
primeras las llama el servidor con la clave de servicio, porque el ingreso ocurre sin
sesión; las demás exigen sesión y comprueban el rol.

| Función | Quién | Qué hace |
|---|---|---|
| `estado_bloqueo(p_nombre)` | servicio | Borra lo vencido y devuelve `{bloqueado, hasta}` |
| `registrar_intento_fallido(p_nombre)` | servicio | Borra lo viejo, inserta el intento y, si hay 5 en 15 minutos, crea el bloqueo, vacía los intentos de ese nombre y registra «Bloqueo» en la auditoría (CE-6) |
| `limpiar_intentos(p_nombre)` | servicio | Borra intentos y bloqueo de ese nombre: se llama al ingresar bien (CE-5) y al fijar contraseña desde el enlace (CE-24) |
| `levantar_bloqueo(p_usuario)` | asistente o dirección | Borra el bloqueo del nombre de esa cuenta y registra quién lo hizo (CE-4, CE-30, CE-32) |
| `marcar_contrasena_temporal(p_usuario)` | asistente o dirección | Lo que hoy hace un `update` por RLS; pasa a función para admitir a Dirección sin abrirle la tabla (CE-29, D44) |
| `cuentas_bloqueadas()` | asistente o dirección | Lista qué cuentas están bloqueadas y hasta cuándo, para `/cuentas` (CE-8) |
| `pedir_restablecimiento(p_nombre, p_token_sha256)` | servicio | Busca la cuenta activa con correo; si pasó el límite de 3 en una hora, no hace nada; si no, inserta la fila y devuelve el correo. **Devuelve lo mismo en todos los casos de fracaso** (CE-20, CE-26) |
| `canjear_restablecimiento(p_token_sha256)` | servicio | Valida vigencia y que no se haya usado, lo marca usado y devuelve el `usuario_id` (CE-22) |

`pedir_restablecimiento` es la única que devuelve un correo, y solo al servidor.
Ninguna de estas funciones se le concede a `authenticated` salvo las cuatro que
exigen rol.

## 5. Pantallas y componentes

- **`/recuperar`** (pública). Un campo: nombre de usuario. Siempre responde lo mismo:
  «Si esa cuenta existe y tiene un correo registrado, le enviamos un enlace. Revise su
  bandeja; el enlace vence en una hora» (CE-20).
- **`/restablecer?t=<token>`** (pública). Pide la contraseña nueva dos veces, con el
  mínimo de 8 caracteres (CE-23). Al guardar: canjea el token, cambia la clave en Auth
  con la clave de servicio, limpia intentos y bloqueo (CE-24) y registra el cambio.
- **`/ingresar`** suma el enlace «¿Olvidó su contraseña?» hacia `/recuperar` y el
  mensaje del motivo del cierre cuando viene de una sesión vencida (CE-15).
- **Aviso de inactividad**: componente en el diseño del sistema. El servidor le pasa el
  instante de vencimiento; a los 28 minutos muestra el aviso con «Seguir conectado»,
  que hace una petición al servidor y renueva la marca. Si nadie responde, el proxy
  cierra la sesión en la siguiente petición y la página se recarga sola al vencer
  (CE-12, CE-13, CE-16).
- **`/cuentas`** muestra una marca en las cuentas bloqueadas con su hora de
  vencimiento y el botón «Levantar bloqueo» (CE-8). Dirección entra a esta pantalla y
  ve solo los botones de restablecer y levantar; los de crear, editar y desactivar no
  se le dibujan, y la base los niega igual (CE-31).

## 6. El correo

**Proveedor: Brevo**, plan gratuito permanente de 300 correos al día, sin tarjeta y sin
dominio propio, con el remitente verificado por un enlace de confirmación (K1).

Envío: `POST https://api.brevo.com/v3/smtp/email`, con los encabezados `api-key`,
`content-type: application/json` y `accept: application/json`, y el cuerpo con
`sender`, `to`, `subject` y `textContent`.

Variables nuevas, en `.env.local` y en Vercel; **ninguna pasa por el chat**:

```
BREVO_API_KEY=            # clave de la cuenta de Brevo
CORREO_REMITENTE=         # dirección verificada en Brevo
CORREO_REMITENTE_NOMBRE=  # "Academia ADEI" o el nombre que se verifique
SESION_SECRETO=           # 32 bytes al azar, para firmar la marca de sesión
```

Mientras ADEI no confirme su dirección definitiva, el remitente es una cuenta de
ejemplo de Dirk (D45). En `.env.example` queda anotado que es provisional.

Texto del mensaje, en español y sin ningún dato de estudiantes (CE-27):

> **Asunto:** Restablecer su contraseña de SIGFIE-ADEI
>
> Alguien pidió restablecer la contraseña de la cuenta **<usuario>** en el sistema de
> la Academia de Enseñanza en Inglés ADEI.
>
> Para elegir una contraseña nueva, abra este enlace: <enlace>
>
> El enlace vence en una hora y sirve una sola vez. Si usted no lo pidió, no haga nada:
> su contraseña sigue igual.

Si la llamada a Brevo falla, la respuesta al usuario no cambia y el fallo se registra
en la auditoría como «Incidente», para que la Dirección lo vea en la bitácora (CE-28).

## 7. Riesgos

| # | Riesgo | Efecto | Qué se hace |
|---|---|---|---|
| R1 | Alguien bloquea a propósito el usuario de la Asistente | 15 minutos sin poder entrar | Dura poco y se levanta solo; la Dirección puede levantarlo antes (CE-4). No se puede bloquear de forma permanente |
| R2 | La cuota diaria de Brevo se agota o la cuenta se suspende | Nadie recibe enlaces | El restablecimiento en persona sigue existiendo, y ahora también por Dirección. El fallo queda en la bitácora (CE-28) |
| R3 | El correo cae en la carpeta de no deseados | El usuario cree que no llegó | El remitente va verificado y el texto es sobrio. La pantalla avisa que puede tardar y que revise esa carpeta |
| R4 | `SESION_SECRETO` se pierde o cambia | Todas las marcas dejan de validar | Una marca inválida se trata como sesión vencida: la persona vuelve a ingresar. No se pierde ningún dato |
| R5 | Las funciones con clave de servicio quedan expuestas | Alguien consulta bloqueos ajenos | Ninguna se concede a `authenticated`; solo las llama el servidor. La prueba de Newman lo comprueba desde fuera |
| R6 | CE-34 sigue sin cumplirse en PostgreSQL | Un criterio heredado se queda abierto | Si al medir pasa de 2 s, el plan de la tarea es un índice sobre lo que ordena el estado académico; si aun así no baja, se documenta el número real y se decide con Dirk |
| R7 | Next 16.4.3 tenía 7 avisos moderados (2-dic); el que tocaba a esta spec es la exposición de cookies `httpOnly` por un encabezado interno en rutas del runtime Edge, que es donde corre `proxy.ts` y donde irá la marca de sesión | La marca firmada podría filtrarse en una respuesta | **Resuelto el 2-dic:** se sube a **16.4.6**. El arreglo estaba en la 16.4.5 (3-nov), dentro de la misma línea; la 16.5.0 que proponía `npm audit` se publicó ese mismo día y no hacía falta. Comprobado con la versión nueva: `npm audit --omit=dev` en 0, 875 pruebas, `tsc` y build limpios |

## 8. Pruebas

- **Dominio puro, con reloj inyectado:** `bloqueo.ts` (cuándo se llega a 5, cuándo
  vence, qué pasa al sexto intento) y `sesion-vigencia.ts` (30 minutos, el aviso a los
  28, las 12 horas, la marca manipulada).
- **PGlite (`tests/bd/`):** las ocho funciones de §4, incluidas la limpieza
  oportunista, el límite de 3 por hora, el token usado dos veces, el token vencido y
  que Dirección pueda las dos cosas y ninguna más.
- **Aplicación (`tests/app/`):** el ingreso bloqueado no llama a Auth; la respuesta de
  `/recuperar` es idéntica en los cuatro casos (existe, no existe, sin correo, pasado
  el límite); el envío fallido no cambia la respuesta.
- **Newman, contra la copia local con datos sintéticos:** las funciones de servicio no
  se pueden llamar con la clave anónima; Dirección no puede crear ni desactivar
  cuentas por la API.
- **CE-34:** con la base local de Supabase y los 20,000 registros de la 003 (D46).
- **Manual en producción:** los 20 renglones de la spec.
