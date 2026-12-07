# Diseño: portal y reino público de Forsaken Híbrido

**Estado:** pendiente de aprobación. No se han cambiado el portal, el servidor ni el cliente.

## Objetivo

Publicar el portal y el reino de Forsaken Híbrido para que sigan disponibles cuando el PC del usuario esté apagado. El registro del portal debe crear una cuenta jugable después de verificar el correo; el administrador debe poder cambiar el enlace de descarga cuando el cliente esté listo. También se incorporarán el bloqueo de experiencia desde la pestaña C y las correcciones de tutores L2 y del arma del NPC Demon Ranger.

## Decisiones acordadas

- Usar Oracle Cloud Free para probar el portal y el reino en una VM, sin prometer 200 jugadores ni compatibilidad hasta verificar la imagen y medir el servidor.
- Mantener el portal Node/SQLite que ya existe en `H:/FW_Hibrido/Web/portal`, si el entorno de Oracle lo permite.
- Solo permitir el alta jugable después de la verificación por correo y exigir contraseña nueva a las cuentas anteriores antes del lanzamiento público.
- Usar Gmail u Outlook como remitente. El usuario aún no eligió cuál ni proporcionó credenciales; no se guardarán en el repositorio ni en una planilla.
- Orden: seguridad y compatibilidad de Oracle; portal y registro; botón de bloqueo de experiencia; NPC y revisión final en juego.

## Estado y límites encontrados

- El portal actual escucha localmente en el puerto 4177, usa SQLite y modo de correo local. El panel ya permite administrar hasta cinco enlaces de descarga.
- El alta actual crea cuentas del portal, no del juego.
- El código de autenticación disponible no tiene una ruta de registro ni una tabla persistente de contraseñas. `gauthd` acepta IDs numéricos divisibles por 16 y genera una respuesta con el propio ID como clave. No se publicará ese comportamiento sin sustituirlo por autenticación real compatible con el cliente.
- No se encontró correspondencia de correo para las cuentas jugables existentes. La decisión de implementación propuesta es conservar sus IDs/personajes y pedir al administrador que apruebe cada vínculo inicial entre ID y correo verificado; después el jugador define su contraseña nueva. Las cuentas nuevas se crearán automáticamente al verificar el correo.
- El reino de prueba actual se ejecuta en QEMU desde I:, con acceso de juego limitado a localhost. No hay sesión OCI ni configuración local de Oracle comprobada. Tampoco hay acceso administrativo confirmado al invitado, por lo que la migración no puede empezar hasta disponer de acceso de operador a Oracle o a la VM.
- La fuente de `ReceiveExp` identifica el punto servidor común para detener XP. El `Btn_Exp` actual abre otra función y no se encontró en H:/I: el paquete completo de recursos del diálogo C; se añadirá un control separado cuando se recupere la fuente/recurso de cliente correcto.
- Hay una preparación antigua y no instalada para cuatro tutores personalizados (NPC 940100–940103, mapa s1/precinct 110) y una referencia a NPC original 36203. Se volverán a cotejar con los datos de mundo vigentes antes de editar coordenadas o equipamiento.

## Arquitecturas consideradas

1. **Oracle aloja portal y reino — seleccionada.** Reutiliza Node/SQLite y permite que el servicio de registro hable con la autenticación del juego por una interfaz privada en la misma VM. Menos migración, pero la capacidad gratuita y la arquitectura de CPU podrían no servir.
2. **Sites aloja portal y Oracle aloja reino — descartada por ahora.** Aísla la web y da una URL pública administrada, pero obliga a migrar SQLite/correo a Worker/D1 y crear una API HTTPS entre servicios. No es la ruta de menor cambio para este portal.

## Diseño propuesto

### Alojamiento y portal

- Preparar una VM nueva en Oracle; no modificar el QCOW2 activo de I:. Mantener el original de pruebas y sus respaldos en H:/I:.
- Servir el portal Node detrás de HTTPS en la VM. Publicar una URL gratuita basada en subdominio, si el proveedor disponible permite mantenerla estable.
- Mantener el panel actual de enlaces de descarga. El cliente se sube después y su enlace se actualiza desde Administración.
- Crear el primer administrador desde un canal restringido antes de abrir el registro. Guardar SQLite, respaldos y secretos fuera de `dist/`.

### Cuentas jugables y correo

- La web guarda el alta pendiente y envía verificación. Solo tras validar el token crea/activa la cuenta del reino.
- El reino asigna un ID numérico válido y muestra al jugador sus datos de acceso. La contraseña se valida en el servidor usando el mecanismo compatible con el cliente; no se guarda en texto plano ni se registra en logs.
- Sustituir el comportamiento actual de autenticación por un almacén persistente de verificadores de contraseña y un servicio de registro interno. El puerto de administración/registro no se expondrá a Internet; el portal y la autenticación usarán un canal local autenticado.
- Para cuentas existentes, el administrador aprueba la vinculación ID–correo verificado y el jugador establece la nueva contraseña. No se cambia el ID ni se migran personajes.
- Configurar Gmail u Outlook mediante secretos del entorno de producción, fuera del repositorio. La cuenta/remitente concreta se elegirá al configurar Oracle.

### Bloqueo de experiencia

- Añadir un control independiente en la pestaña C; no reutilizar `Btn_Exp`.
- El servidor guarda el estado de congelación y el plazo de 60 minutos con el personaje. Aplica el bloqueo en `IncExp`, que también recibe las recompensas de misiones. El ascenso automático de Ertheia por Rezo se comprueba aparte porque escribe la experiencia directamente. El cliente solicita el cambio y muestra el estado, nivel y XP que confirma el servidor al responder y al iniciar sesión.
- Al activarlo, se pausa la XP de personaje; SP y demás recompensas siguen su flujo actual.
- El cambio de estado tiene un enfriamiento servidor de 60 minutos, que persiste al reconectar para impedir que se reinicie con relog.

### NPC

- Corregir la altura de los tutores de profesiones L2 en el mapa vigente usando la elevación del terreno; comprobar todos los sexos/razas de los tutores modificados.
- Equipar al NPC Demon Ranger con arco visible y utilizable para Ranger.
- Guardar copias de cada archivo original en H:/I: y preparar la instalación fuera del juego antes de reemplazar los recursos activos.

## Criterios de entrega

- Portal público carga por HTTPS desde una conexión externa y Administración conserva enlaces de descarga modificables.
- Una cuenta no verificada no puede entrar al juego; una verificada sí puede iniciar sesión con el cliente; el restablecimiento conserva IDs y personajes existentes.
- El botón C refleja el estado real del servidor; al congelar, la XP no sube; no se puede volver a cambiar hasta pasados 60 minutos, incluso tras reconectar.
- Los tutores modificados apoyan los pies en el suelo del mapa y el NPC Demon Ranger presenta el arco.
- La VM de Oracle inicia los servicios necesarios y el reino acepta conexiones externas solo en los puertos de juego requeridos.

No se prometerá una capacidad de 200 jugadores sin una medición de carga real; el plan gratuito puede tener límites de CPU, RAM, arquitectura y red.

## Riesgos y reversión

- Si Oracle Free no ofrece una VM x86 compatible o suficiente, no se migrará a ARM a ciegas. Se detiene la publicación del reino y se conserva el servidor de pruebas en I: hasta acordar otra opción.
- La autenticación requiere identificar el protocolo exacto de contraseña del cliente y preparar una recuperación para las cuentas actuales. Si no se puede conservar acceso con seguridad, no se abre el registro público.
- Las credenciales de Oracle y del correo se configuran directamente en la consola/entorno seguro; nunca se pedirán en el chat.
- Cada instalación tendrá respaldo en H:/I: y reversión al componente anterior. No se sobrescribe el disco activo de pruebas durante la migración.
