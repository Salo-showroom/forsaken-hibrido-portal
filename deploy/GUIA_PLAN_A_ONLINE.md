# Guía de Puesta en Línea — Portal Forsaken Híbrido (Plan A en tu PC)

Esta guía conecta tu portal (`H:\FW_Hibrido\Web\portal`) a Internet de forma **100 % gratuita** desde tu PC usando **Cloudflare Tunnel (HTTPS)**, respaldo automático en **Google Drive**, **votaciones diarias verificadas con Hojas de Alma**, **recargas QR con voucher al correo (máx. 1 hora)** y tu usuario administrador **`NaomySalazar`**.

---

## Paso 1: Crear / inicializar tu cuenta de Administrador (`NaomySalazar`)
Por seguridad, tu contraseña **nunca** se guarda en código ni en `.env`. Créala directamente en la base local `data/portal.sqlite` (se almacena con hash `scrypt` + salt):

```powershell
cd H:\FW_Hibrido\Web\portal
node scripts/init-admin.mjs --username NaomySalazar --email TU_CORREO@gmail.com --password "TU_CLAVE_SEGURA"
```
*(Recomendación: cambia la clave antes de abrir al público si la compartiste en algún chat. También puedes cambiarla en cualquier momento dentro de `#admin → Contenido → Cambiar contraseña de administrador`.)*

---

## Paso 2: Activar el respaldo automático de Correos y Recargas en Google Drive
1. Crea en tu Google Drive una Hoja de Cálculo privada llamada **`ForsakenHibrido_Cuentas_y_Recargas`**.
2. Abre **Extensiones → Apps Script**.
3. Pega el contenido completo de `deploy/google-drive-apps-script.gs`.
4. Cambia `WEBHOOK_SECRET` por una clave larga propia (ej. 32 caracteres aleatorios).
5. Pulsa **Implementar → Nueva implementación → Aplicación web**:
   - **Ejecutar como:** Yo
   - **Quién tiene acceso:** Cualquier usuario *(solo las peticiones con tu `WEBHOOK_SECRET` pueden escribir)*.
6. Copia la URL resultante en `.env` como `DRIVE_WEBHOOK_URL=...` y la clave como `DRIVE_WEBHOOK_SECRET=...`.

Cada cuenta nueva verificada, cambio de correo y solicitud/aprobación de recarga QR quedará respaldada en las pestañas **`Cuentas`** y **`Recargas`** de tu Drive (con reintento automático si se cae Internet).

---

## Paso 3: Configurar envío de correos y vouchers (SMTP)
1. Copia `.env.example` como `.env`.
2. Configura `MAIL_MODE=smtp` y los datos de tu remitente (por ejemplo Gmail con **Contraseña de Aplicación** en `smtp.gmail.com`, puerto `587`, `SMTP_SECURE=false`).
3. Coloca tu correo personal en `ADMIN_NOTIFY_EMAIL=tu_correo@gmail.com` para recibir al instante cada **voucher QR adjunto** con el aviso de plazo máximo de **1 hora**.

---

## Paso 4: Publicar el portal en HTTPS gratuito con Cloudflare Tunnel
1. Instala `cloudflared` (gratuito):
   ```powershell
   winget install --id Cloudflare.cloudflared
   ```
2. **Para pruebas rápidas (URL temporal):** ejecuta `deploy\INICIAR_TUNEL_WEB.cmd`.
3. **Para producción fija (necesaria para postbacks de votación):**
   - Crea un **Named Tunnel** gratuito en **Cloudflare Zero Trust → Networks → Tunnels** apuntando tu dominio/subdominio `https://tu-dominio.com` a `http://127.0.0.1:4177`.
   - En `.env` activa:
     ```env
     NODE_ENV=production
     PUBLIC_URL=https://tu-dominio.com
     TRUST_LOOPBACK_PROXY=true
     ALLOW_PORTAL_ONLY_REG=true
     CF_TUNNEL_TOKEN=tu_token_del_tunel
     ```
   - Ejecuta `deploy\INICIAR_TUNEL_WEB.cmd`. No necesitas abrir puertos web en tu router.

---

## Paso 5: Configurar QR, Videos, Noticias y Sitios de Votación (estilo Forsaken Aria)
1. Inicia sesión en `#admin` con usuario **`NaomySalazar`**.
2. **Recargas QR y Vouchers:** sube tu imagen QR oficial, ajusta tus paquetes de Hojas de Alma e instrucciones. Cuando llegue un voucher, lo verás tanto en tu correo como en `#admin` con alerta a los 45 min del plazo de 1 hora; podrás verificar/ajustar las Hojas y pulsar **Aprobar y entregar Hojas**.
3. **Votaciones:** entra a la pestaña **Votaciones**, coloca el enlace real de tu servidor en **GTop100**, **TopG**, **XtremeTop100**, **Arena-Top100** y **MMOTop**, y copia la **Postback URL** exacta de cada uno en el panel de ese sitio de votación.
4. **Videos y Noticias:** añade enlaces de YouTube, Twitch o MP4 y portadas para tus noticias.

---

## Paso 6: Conexión con el servidor de juego (Fase 2 tras reporte de Codex)
Mientras esperas el reporte `REPORTE_SERVIDOR_ONLINE.md` de Codex, todas las Hojas de Alma ganadas por votos o recargas aprobadas se acumulan en **`Hojas pendientes`** de cada usuario. Cuando conectes MariaDB (`FW_GAME_DB_CONFIG` + `FW_REWARD_ENABLED=true`), pulsa **`Sincronizar Hojas pendientes al reino`** en `#admin → Votaciones` para acreditar todo automáticamente.
