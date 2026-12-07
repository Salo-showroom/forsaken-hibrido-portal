# Guía Completa: Publicar en GitHub + Google Drive + Sitios de Votación

Esta guía te da los enlaces oficiales y pasos exactos para poner **Forsaken World Híbrido** en línea con:
1. Tu página publicada en **GitHub Pages** (dominio gratuito `https://TU-USUARIO.github.io/TU-REPO/`) y cómo enlazar el **backend vivo** (cuentas, login, votaciones, recargas QR y emblemas de gremio) con **Cloudflare Tunnel (HTTPS gratuito)**.
2. **Google Drive** (hoja de cálculo + Apps Script) para respaldo automático de cuentas y recargas QR.
3. **Cuentas en sitios de votación** (GTop100, TopG, XtremeTop100, Arena-Top100 y MMOTop) para entregar Hojas de Alma automáticamente.

---

## 1. Publicar tu página en GitHub (GitHub Pages)

> **Importante (arquitectura):**
> - **GitHub Pages** aloja gratis la web estática (portada, wiki, calculadora de talentos, descargas, noticias) bajo `https://TU-USUARIO.github.io/TU-REPO/` (o tu dominio propio).
> - Las funciones **dinámicas** (registro de cuentas en el juego, inicio de sesión, emblemas de gremio, recargas QR y postbacks de votación) requieren que tu servidor Node.js (`server.mjs`) siga encendido y expuesto por HTTPS gratuito con **`deploy\INICIAR_TUNEL_WEB.cmd`** (Cloudflare Tunnel).

### Pasos para publicar el repositorio en GitHub:
1. Crea tu cuenta (si aún no tienes) en: https://github.com/signup
2. Crea un repositorio nuevo (público para GitHub Pages gratis) en: https://github.com/new
   - Nombre sugerido: `forsaken-hibrido-portal`
   - **No marques** "Add a README" ni ".gitignore" (el proyecto ya está listo y con commit inicial limpio, sin `.env`, sin base de datos y sin claves privadas).
3. Abre PowerShell en tu PC y ejecuta (reemplaza `TU-USUARIO` por tu usuario de GitHub):
   ```powershell
   cd H:\FW_Hibrido\Web\portal
   git remote add origin https://github.com/TU-USUARIO/forsaken-hibrido-portal.git
   git push -u origin main
   ```
   *(Git te abrirá la ventana oficial de inicio de sesión de GitHub en tu navegador.)*
4. Activa **GitHub Pages** en tu repositorio:
   - Entra a `https://github.com/TU-USUARIO/forsaken-hibrido-portal/settings/pages`
   - En **Build and deployment → Source**, elige **GitHub Actions**.
   - El workflow `.github/workflows/deploy-pages.yml` ya incluido compilará y publicará tu web automáticamente en ~1 minuto.
   - Tu enlace público será: **`https://TU-USUARIO.github.io/forsaken-hibrido-portal/`**
5. *(Opcional — Dominio propio)*: si compras un dominio (ej. `forsakenhibrido.com` en Cloudflare Registrar / Namecheap), puedes apuntarlo tanto a GitHub Pages (en Settings → Pages → Custom domain) como directamente a tu **Cloudflare Tunnel** (`deploy\INICIAR_TUNEL_WEB.cmd`) para tener el 100 % de la web + API viva en un solo dominio HTTPS.

---

## 2. Configurar Google Drive (Respaldo automático de cuentas y recargas QR)

### ¿A qué Google Drive va conectado?
- **A TU cuenta personal o dedicada de Google / Gmail** (la que uses para administrar el servidor, preferiblemente una cuenta Gmail dedicada al servidor ej. `forsakenhibrido.admin@gmail.com`). No necesita plan de pago: el Drive gratuito de 15 GB alcanza de sobra.

### Pasos exactos:
1. Entra a **Google Sheets**: https://sheets.new (con la cuenta de Google donde quieras guardar los respaldos).
2. Ponle de título a la hoja: **`ForsakenHibrido_Cuentas_y_Recargas`**.
3. En el menú superior abre: **Extensiones → Apps Script**.
4. Borra el código de ejemplo y pega el contenido completo de tu archivo local:
   `H:\FW_Hibrido\Web\portal\deploy\google-drive-apps-script.gs`
5. En la línea `const WEBHOOK_SECRET = ...`, coloca una clave secreta larga (ej. 32 caracteres aleatorios, sin espacios) y guarda (`Ctrl+S`).
6. Pulsa **Implementar → Nueva implementación**:
   - Tipo: **Aplicación web**
   - **Ejecutar como:** `Yo` (tu cuenta de Google)
   - **Quién tiene acceso:** `Cualquier usuario` *(solo las peticiones que envíen tu `WEBHOOK_SECRET` pueden escribir)*.
   - Pulsa **Implementar** y autoriza los permisos cuando Google te lo pida.
7. Copia la **URL de la aplicación web** (`https://script.google.com/macros/s/.../exec`).
8. En `H:\FW_Hibrido\Web\portal\.env` (copia `.env.example` a `.env` si aún no existe), añade:
   ```env
   DRIVE_WEBHOOK_URL=https://script.google.com/macros/s/TU_ID_AQUI/exec
   DRIVE_WEBHOOK_SECRET=LA_MISMA_CLAVE_SECRETA_QUE_PUSISTE_EN_APPS_SCRIPT
   ```
9. Reinicia el portal web (`ABRIR_WEB.cmd`). Cada cuenta verificada, cambio de correo y voucher/aprobación QR se respaldará automáticamente en las pestañas **`Cuentas`** y **`Recargas`** de tu Google Sheet.

---

## 3. Cómo crear cuentas en las páginas de Votación y conectar las recompensas

> **Requisito previo:** Los sitios de votación necesitan una URL HTTPS pública para avisar a tu servidor (`postback`). Ejecuta primero Cloudflare Tunnel (`H:\FW_Hibrido\Web\portal\deploy\INICIAR_TUNEL_WEB.cmd`) con tu dominio fijo (ej. `https://tu-dominio.com`) para poder pegar tu URL de postback en cada toplist.

Tu portal ya tiene integrados los **5 adaptadores oficiales** en `vote-service.mjs`. Para cada sitio:

### A. GTop100 (el más usado en Forsaken World)
- **Registro / Agregar servidor:** https://gtop100.com/register
- **Categoría:** *MMORPG / Forsaken World* (o *Private Servers*).
- **Configuración de Pingback (en tu panel de GTop100 → Edit Server → Pingback):**
  - Pingback URL: `https://TU-DOMINIO/api/vote/postback/gtop100?secret=TU_SECRETO_GTOP`
  - Parámetros que envía GTop100: `pingUsername`, `VoterIP`, `Successful`, `pingID` (ya soportados automáticamente).
- En tu portal (`#admin → Votaciones`): pega el enlace de voto de tu servidor, activa `gtop100` y pon el mismo `TU_SECRETO_GTOP`.

### B. TopG
- **Registro / Agregar servidor:** https://topg.org/register
- **Categoría:** *MMORPG* / *Forsaken World*.
- **Postback URL (en tu panel TopG → Edit Server → Postback):**
  - URL: `https://TU-DOMINIO/api/vote/postback/topg?secret=TU_SECRETO_TOPG`
  - Parámetros que envía TopG: `p_resp`, `ip`, `vote_id` (ya soportados).
- En `#admin → Votaciones`: activa `topg`, coloca tu enlace de voto (`https://topg.org/.../vote-...`) y el mismo secreto.

### C. XtremeTop100
- **Registro / Agregar servidor:** https://www.xtremetop100.com/newsite
- **Categoría:** *MMORPG / Forsaken World*.
- **Postback URL (en Edit Site → Postback):**
  - URL: `https://TU-DOMINIO/api/vote/postback/xtremetop100?secret=TU_SECRETO_XTREME`
  - Parámetros soportados: `custom` / `postback` y `votingip` / `ip`.
- En `#admin → Votaciones`: activa `xtremetop100`, pega tu enlace de voto y el secreto.

### D. Arena-Top100
- **Registro / Agregar servidor:** https://www.arena-top100.com/register
- **Categoría:** *MMORPG / Forsaken World*.
- **Postback / Callback URL (en Dashboard → My Servers → Callback):**
  - URL: `https://TU-DOMINIO/api/vote/postback/arena100?secret=TU_SECRETO_ARENA`
  - Parámetros soportados: `userid` / `id` y `userip` / `ip`.
- En `#admin → Votaciones`: activa `arena100`, pega tu enlace de voto y el secreto.

### E. MMOTop (polling automático cada 5 minutos)
- **Registro / Agregar servidor:** https://mmotop.ru/users/sign_up
- En el panel de MMOTop activa la descarga del **archivo de logs de votos (`.txt`)** y copia la URL del archivo `.txt`.
- En `#admin → Votaciones`: activa `mmotop`, pega la URL pública de voto y la **URL del log `.txt`** en el campo de log. Tu servidor consulta ese archivo cada 5 minutos automáticamente y acredita las Hojas de Alma sin duplicados.

### Verificación rápida en tu portal
1. Entra a tu portal como administrador **`NaomySalazar`** en `#admin → Votaciones`.
2. Configura cuántas **Hojas de Alma** entrega cada sitio y el cooldown (por defecto 12h o 24h).
3. En cada sitio de votación, guarda la **Postback URL exacta** que muestra `#admin → Votaciones` con su secreto único.
4. Cuando un jugador vote desde la pestaña **Votar** del portal, el enlace incluye automáticamente su `vote_ref` único; al confirmarse el voto, el sistema acredita las Hojas de Alma en su cuenta (respetando cooldown y protegiendo contra duplicados).
