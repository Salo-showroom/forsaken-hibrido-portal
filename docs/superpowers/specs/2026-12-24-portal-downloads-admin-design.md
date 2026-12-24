# Portal Web — Enlace de Descarga Google Drive y Control Web de Descargas

**Fecha:** 2026-12-24
**Estado:** Aprobado por el usuario

## Intención y objetivo
Publicar el enlace oficial de descarga del cliente en Google Drive (`https://drive.google.com/drive/folders/1grTrw6YBLv-UoPB6w37kdmCwRbs6WdOF?usp=sharing`) y ofrecer un control claro y flexible en el panel Admin del portal para cambiar, añadir, reordenar o eliminar enlaces de descarga en cualquier momento.

## Enfoques considerados
1. **Extender `content.downloads` existente (elegido):** Reutiliza la tabla `content` (`portal.sqlite`), la sincronización automática a `public/public-snapshot.json` y el traductor automático `fillLocalizedMap` ya presentes en `server.mjs`.
2. **Tabla SQLite dedicada `downloads`:** Rechazado porque duplica endpoints, rompe la sincronización unificada de `public-snapshot.json` y añade complejidad innecesaria.
3. **Enlaces fijos en `main.jsx`:** Rechazado porque impide cambiar/añadir enlaces desde el panel de control web.

## Diseño aprobado
1. **Enlace inicial precargado:**
   - URL: `https://drive.google.com/drive/folders/1grTrw6YBLv-UoPB6w37kdmCwRbs6WdOF?usp=sharing`
   - Etiqueta localizada (`label` en ES/EN/PT/RU):
     - `es`: `"Cliente Completo (Google Drive — 4 partes)"`
     - `en`: `"Full Client (Google Drive — 4 parts)"`
     - `pt`: `"Cliente Completo (Google Drive — 4 partes)"`
     - `ru`: `"Полный клиент (Google Drive — 4 части)"`
   - Presente en `DEFAULT_CONTENT` (`server.mjs`), `portal.sqlite` y `public/public-snapshot.json`.
2. **Backend (`server.mjs`):**
   - Subir límite de `content.downloads` de `5` a `20` enlaces.
   - Aceptar `item.label` como string (retrocompatible) o mapa localizado `{es, en, pt, ru}` (`<= 120` caracteres por idioma), auto-traduciendo al guardar con `fillLocalizedMap`.
   - Mantener validación estricta de URL (`http:`/`https:`, sin `username`/`password`).
   - Actualizar automáticamente `public/public-snapshot.json` al guardar.
3. **Frontend (`src/admin.jsx` y `src/main.jsx`):**
   - Añadir pestaña dedicada **Descargas** en el panel Admin (`src/admin.jsx`) para añadir, editar etiqueta/URL, reordenar (subir/bajar), auto-traducir o eliminar enlaces (hasta 20) y guardar de inmediato.
   - En `src/main.jsx` (`#download`), renderizar `pickLang(lang, item.label)` para mostrar la etiqueta en el idioma activo del jugador (ES/EN/PT/RU).
4. **Verificación y publicación:**
   - Pruebas unitarias en `tests/` cubriendo límite 20, validación de URLs inválidas, retrocompatibilidad de string vs objeto localizado y auto-traducción de etiquetas de descarga.
   - `npm test` + `npm run build` en verde y push a `origin/main` (GitHub Pages).
