# Forsaken Híbrido · Portal

Abre H:/FW_Hibrido/Web/ABRIR_WEB.cmd.
Administra desde H:/FW_Hibrido/Web/ADMINISTRAR_WEB.cmd.
La web local usa http://127.0.0.1:4177.

En el primer acceso a Administración, elige tu correo y contraseña de administrador. El formulario inicial funciona desde localhost y se cierra después del primer administrador. Después entra con ese correo y contraseña. El lanzador usa el puerto 4177.

## Administración

Puedes editar nombre, título y descripción en español e inglés; publicar noticias con categoría y fecha; administrar hasta cinco enlaces de descarga y acceso a Discord; revisar cuentas y su verificación; consultar la bandeja de verificaciones locales.

La copia local permite verificar una cuenta del portal y guardar builds. Al conectar el servicio de cuentas del reino, el correo verificado permite crear un usuario jugable con contraseña propia. Para recuperar personajes previos, el jugador marca que ya tiene una cuenta, verifica el correo y el administrador aprueba el vínculo en **Cuentas**. El jugador pide el enlace para definir su nueva contraseña desde **Mi cuenta**.

## Verificación de correo

El modo inicial local guarda correos de prueba en data/mail. Solo el administrador puede abrirlos desde la web. Permite comprobar el registro y la verificación sin enviar correos externos.

Para enviar al destinatario:
1. Copia .env.example como .env.
2. Cambia MAIL_MODE=smtp.
3. Completa SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASSWORD y SMTP_FROM con los datos del remitente.
4. Configura PUBLIC_URL con la dirección que abrirán los jugadores.
5. Reinicia el proceso Node del portal.

Se comprobó la entrega con un SMTP local controlado. La entrega externa requiere configurar tu remitente y probar con una dirección real.

## Talentos

45 paneles y 4.353 entradas extraídas del cliente de pruebas, con sus posiciones, iconos y flechas. Incluye las variantes por profesión y raza que tienen panel propio en el cliente.

El cálculo corresponde al nivel 90 y 71 puntos base. Respeta máximos, niveles, predecesores y sumas de puntos. Pulsa un icono para ver su detalle y usa + y − para asignar. Doble clic añade; clic derecho retira. El servidor también valida las builds al guardarlas. Las runas y puntos adicionales requieren ampliar el modelo.

Compartir build copia una URL que puede abrirse sin cuenta. Guardar build requiere una cuenta verificada. El cambio de idioma traduce la interfaz. Los nombres y efectos importados conservan su idioma de origen. Algunos talentos nativos conservan nombres originales o descripciones limitadas.

Para actualizar la extracción ejecuta python scripts/export-talents.py y npm run build. El script lee H: e I:. Las fuentes y hashes están en data/talent-sources.json.

## Descargas

Introduce en Administración un enlace HTTPS al instalador o archivo completo que decidas distribuir. El campo está vacío hasta que el cliente tenga una URL real.

## Alojamiento

El código y SQLite funcionan en tu equipo sin una licencia de administración de pago. Node.js 24 está instalado. Los datos se guardan en data/portal.sqlite. El equipo debe permanecer encendido para servir la web.

El servicio de pruebas escucha en localhost. Para publicar en Oracle Cloud se necesita una instancia aprobada, una dirección HTTPS y un remitente SMTP. El servidor del reino es x86 de 32 bits. La VM local usa 6 GiB y el proceso del juego supera 2,8 GiB de memoria residente. La opción AMD gratuita de 1 GB queda por debajo del consumo medido. Antes de alojar el reino en una instancia ARM hay que probar emulación en una copia y medir la capacidad.

Para publicar, configura NODE_ENV=production, MAIL_MODE=smtp y PUBLIC_URL con HTTPS. Crea primero al administrador desde localhost y sirve mediante un proxy HTTPS. Mantén .env, data y respaldos fuera del directorio público. La aplicación sirve dist/ y sus endpoints API. Si usas TRUST_LOOPBACK_PROXY=true, el proxy local debe sobrescribir X-Forwarded-For con la IP de la conexión.

Para habilitar cuentas en una copia de despliegue del reino, crea la tabla de deploy/realm-accounts.sql en la misma base que users y adduser. Instala PHP CLI con mysqli y asigna a la cuenta de servicio acceso SELECT a ID/name, UPDATE a passwd/passwd2, EXECUTE a adduser y SELECT/INSERT/UPDATE a fw_portal_identity. Guarda deploy/realm-accounts.ini.example completado en una ruta privada y configura esa ruta como FW_GAME_DB_CONFIG. El conector usa el socket local de MariaDB. Si Oracle separa la VM del reino de la web, instala el conector junto a la base y valida el transporte privado antes de usar ese diseño.

Antes de abrir el reino, respalda las cuentas y desactiva los verificadores de contraseña anteriores en la copia de publicación. Comprueba con el cliente que admite la contraseña nueva y rechaza las anteriores y los intentos incorrectos. Haz la prueba con un alta nueva y con una cuenta existente vinculada a sus personajes.

## Datos y copias

Con el portal apagado, copia la carpeta data o utiliza el respaldo de SQLite. Si hay archivos -wal o -shm, conserva el conjunto. Protege los respaldos como datos personales. No publiques data/mail ni .env.

## Desarrollo

npm install
npm run build
npm test
npm start

Para pruebas completas, usa la compilación de producción con npm run build y npm start. npm run dev sirve la interfaz de Vite en 5177, pero la política de origen de la API espera PUBLIC_URL; si pruebas formularios, usa 4177.

Las cinco pruebas cubren verificación, sesiones, permisos, contenido, origen, builds y SMTP controlado. Los usuarios y bases de prueba se aíslan en data/test-runs y se eliminan al finalizar.

Se instaló @8bitcn/button con shadcn y se ajustó su importación cn para reutilizar src/lib/utils.ts.

La ilustración se generó para el portal. Su copia de trabajo y todos los archivos del proyecto están en H:. El generador conserva además su original automático en la carpeta de imágenes generadas de Codex en C:.

## Referencias

REA observó el foro público de FW Free. Su identidad de evidencia se conserva en ../referencias/FW-Free-REA.json.

- FW Free y su organización de noticias y guías: https://forum.fw-free.com/
- Diseño histórico de Aria, publicado por su autor: https://www.behance.net/gallery/20466731/Aria-Forsaken-World-Game-Website
- FWCalc aparece enlazado en el foro de FW Free como calculadora de talentos y builds compartidas.

No se confirmó una web actual de Aria ni una dirección inequívoca de FW World. FWCalc no cargó en las consultas. La calculadora se recreó con los datos del híbrido.

## Plan A: Publicación en PC, Google Drive, Votaciones, Recargas QR y Videos
- Guía completa paso a paso: `deploy/GUIA_PLAN_A_ONLINE.md`.
- Inicializar o rotar administrador (`NaomySalazar`): `node scripts/init-admin.mjs --username NaomySalazar --email <correo> --password "<clave>"`.
- Respaldo automático en Google Drive: pegar `deploy/google-drive-apps-script.gs` en Google Sheets y configurar `DRIVE_WEBHOOK_URL` / `DRIVE_WEBHOOK_SECRET` en `.env`.
- Publicar por HTTPS gratuito con Cloudflare Tunnel: `deploy/INICIAR_TUNEL_WEB.cmd`.
