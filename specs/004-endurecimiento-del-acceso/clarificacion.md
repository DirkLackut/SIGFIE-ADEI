# Clarificación — Spec 004 Endurecimiento del acceso

**Fecha:** 2026-12-02
**Método:** revisión de la spec como si fuera ajena, buscando lo que se puede leer de
dos maneras. Cada punto se resuelve y la resolución entra a la spec como criterio.
Siguiendo la decisión de Dirk del 1 de noviembre, **no se le pregunta nada más a la
cliente**: lo que falta se resuelve por lógica y queda escrito aquí con su razón. Lo
que sí decidió Dirk el 2 de diciembre se cita como tal.

## 1. Ambigüedades

### A1 · ¿Quién puede levantar un bloqueo antes de tiempo?

La spec 001 decía «la Asistente» (001·CE-66), porque entonces era la única que
administraba cuentas. Si la bloqueada es ella misma, no queda nadie.

**Resuelto:** la Asistente y la Dirección. Dirk decidió el 2 de diciembre que la
Dirección pueda restablecer contraseñas y levantar bloqueos, y sería incoherente que
pudiera lo más (entregar una contraseña) y no lo menos (quitar una espera de 15
minutos). → CE-4, CE-30.

### A2 · ¿Se cuentan los intentos con un usuario que no existe, y dónde se guardan?

001·CE-63 dice «exista o no la cuenta», pero no dice dónde se lleva ese conteo: la
tabla `usuario` no tiene fila para un nombre inventado.

**Resuelto:** el conteo vive en una tabla propia de intentos, con el nombre escrito en
minúsculas como llave, sin llave foránea a `usuario`. Así un nombre inventado se cuenta
igual y el atacante no distingue un caso del otro. Esas filas se descartan a los 15
minutos: guardar para siempre cada cadena que alguien escribió en el formulario sería
acumular datos sin para qué, contra el principio de datos mínimos de la Ley 787. Lo que
sí queda permanente es el hecho del bloqueo, en la auditoría (CE-6). → CE-11, CE-10.

### A3 · Cuando la sesión se cierra sola, ¿qué ve la persona?

001·CE-88 y CE-90 dicen que la sesión se cierra, no qué se le muestra. Si aparece la
pantalla de ingreso sin explicación, la persona cree que el sistema falló.

**Resuelto:** la pantalla de ingreso dice el motivo, y distingue inactividad de las 12
horas de un cierre que la persona pidió. El aviso previo de 2 minutos (001·CE-89) exige
pulsar «Seguir conectado»: si bastara con tener la pestaña abierta, la sesión no se
cerraría nunca y el criterio no serviría de nada en el mostrador, que es justo donde
importa. → CE-15, CE-16.

### A4 · ¿Qué pasa con un formulario a medio llenar cuando vence la sesión?

La spec 001 lo pone como caso límite («el sistema pide ingresar de nuevo y no aplica la
acción a medias») pero no lo volvió criterio.

**Resuelto:** se vuelve criterio aquí, porque el cierre por inactividad lo hace
frecuente. No se guarda nada a medias y se pide ingresar de nuevo; el sistema no
promete conservar lo escrito, para no prometer algo que la base no garantiza. → CE-17.

### A5 · ¿Recuperar la contraseña por correo levanta el bloqueo por intentos?

Si alguien falla 5 veces y luego recupera su cuenta por correo, el bloqueo sigue
corriendo sobre su nombre de usuario y no podría entrar con la contraseña recién
puesta.

**Resuelto:** sí lo levanta. Quien abrió un enlace enviado a su propio correo ya
demostró ser quien dice; mantener el bloqueo solo castigaría a la víctima del caso que
el bloqueo quiere evitar. → CE-24.

### A6 · ¿Cuántas veces se puede pedir el enlace?

Sin límite, cualquiera puede llenar de correos la bandeja de un usuario y agotar la
cuota gratuita del proveedor, que es lo único que sostiene el costo cero.

**Resuelto:** 3 por hora y por cuenta. Con 300 correos diarios de la capa gratuita y un
personal de tres o cuatro personas, el margen sobra. Al cuarto intento la respuesta es
la misma de siempre, para no revelar que la cuenta existe. → CE-26.

### A7 · ¿Qué dice el correo y desde qué dirección sale?

001·CE-10 no describe el mensaje. Un correo de recuperación mal hecho es el que más se
parece a uno fraudulento.

**Resuelto:** en español, con el nombre de la academia como remitente visible, el
enlace, su vigencia de una hora y la indicación de ignorarlo si no lo pidió. Sin ningún
dato de estudiantes: el correo sale de los servidores de un tercero y la Ley 787 no
permite pasearle datos personales sin necesidad. ADEI no tiene dominio propio (Dirk,
2-dic), así que el remitente es un correo de la academia verificado ante el proveedor;
el plan elige cuál. Si el envío falla, la respuesta al usuario no cambia y el fallo
queda registrado, porque callarlo dejaría a la Asistente esperando un correo que nunca
salió. → CE-27, CE-28.

### A8 · ¿Quién devuelve el acceso a la Asistente si pierde contraseña y correo?

Es el agujero que se destapó el 2 de diciembre: la única Asistente perdió su
contraseña, solo una Asistente puede restablecer contraseñas, y hubo que correr un
script con las claves del proyecto.

**Resuelto (Dirk, 2-dic):** la Dirección puede restablecer la contraseña de cualquier
cuenta de su organización y levantar bloqueos. Nada más: no crea cuentas, no cambia
roles y no desactiva a nadie, así que la separación de funciones de 001·CE-61 se
mantiene en todo lo demás. Se eligió sobre las otras dos salidas posibles: una segunda
Asistente obliga a ADEI a sostener una cuenta administrativa de más, y dejar el script
como único camino pone la recuperación fuera del sistema, en manos de quien tenga las
claves del proyecto, que no es nadie de la academia. El script se conserva como último
recurso documentado. → CE-29 a CE-33.

## 2. Contradicciones

### C1 · «Mismo mensaje siempre» contra «avisar el motivo del cierre»

CE-9 exige que el ingreso no revele nada, y CE-15 que diga por qué se cerró la sesión.

**No se contradicen:** CE-9 habla de quien intenta entrar sin haber estado dentro, y
CE-15 de quien ya tenía una sesión válida en ese navegador. El motivo del cierre no
dice nada sobre si una cuenta existe.

### C2 · El bloqueo frente a la disponibilidad del sistema

El principio 6 de la constitución pide que el sistema no se quede a medias, y un
bloqueo deja a alguien fuera a propósito.

**No se contradicen:** el bloqueo dura 15 minutos, se levanta solo y la Dirección y la
Asistente pueden levantarlo antes. Nadie puede dejar a otro fuera de forma permanente,
que era el riesgo anotado en la spec 001.

## 3. Casos límite

Los once casos límite de la spec salen de esta revisión. Los tres que más pesaron:

- **El reloj del navegador.** Si el cierre lo decidiera el navegador, bastaría atrasar
  la hora del equipo para tener una sesión eterna. Lo decide el servidor (CE-18).
- **Dos pestañas.** Es lo normal en el mostrador. El aviso sale en la pestaña a la
  vista y seguir conectado en una vale para la sesión entera, que es una sola.
- **La cuota del proveedor agotada.** No puede volverse un mensaje distinto, porque
  revelaría qué cuentas existen; se registra para que se vea en la bitácora (CE-28).

## 4. Lo que queda para el plan

- **K1:** elegir proveedor de correo con capa gratuita permanente, sin dominio propio.
- **K2 y K3:** el bloqueo y el cierre de sesión se implementan por cuenta propia,
  porque Supabase los ofrece solo en planes pagos.
- Dónde se calcula el cierre de sesión sin pedirle a la base una consulta por cada
  clic, y cómo se mide CE-34 contra PostgreSQL y no contra PGlite.
