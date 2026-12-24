# Portal Web — Enlace Google Drive y Control Web de Descargas Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Precargar el enlace de Google Drive del cliente en el portal web y habilitar una pestaña dedicada **Descargas** en el panel Admin para añadir, editar, reordenar, traducir automáticamente y eliminar hasta 20 enlaces de descarga con sincronización a SQLite y GitHub Pages.

**Architecture:** Extender el esquema existente `content.downloads` en `server.mjs` (límite 20, soporte retrocompatible para `label` string o mapa localizado `{es, en, pt, ru}` auto-traducido vía `fillLocalizedMap`), renderizarlo con `text(item.label)` en `src/main.jsx` (`#download`), y añadir la pestaña dedicada `downloads` en `src/admin.jsx` con botones de agregar, editar, reordenar (subir/bajar), auto-traducir y eliminar.

**Tech Stack:** Node.js (`node:sqlite`, `node:test`), React 19 + Vite, `lucide-react`, GitHub Pages (`origin/main`).

**Spec:** `H:\FORSAKEN_HIBRIDO\Portal_Web\docs\superpowers\specs\2026-12-24-portal-downloads-admin-design.md`

## Global Constraints

- Enlace inicial exacto: `https://drive.google.com/drive/folders/1grTrw6YBLv-UoPB6w37kdmCwRbs6WdOF?usp=sharing`
- Etiqueta localizada inicial:
  - `es`: `"Cliente Completo (Google Drive — 4 partes)"`
  - `en`: `"Full Client (Google Drive — 4 parts)"`
  - `pt`: `"Cliente Completo (Google Drive — 4 partes)"`
  - `ru`: `"Полный клиент (Google Drive — 4 части)"`
- Límite máximo de enlaces en `content.downloads`: `20` (antes `5`).
- Validación estricta de URLs: solo `http:` o `https:`, sin `username` ni `password`.
- Retrocompatibilidad: cualquier cliente o test que envíe `label` como string plano debe seguir funcionando y convertirse/mostrarse correctamente junto con el formato localizado `{es, en, pt, ru}`.
- Sincronización dual: guardar en `portal.sqlite` y actualizar `public/public-snapshot.json` (y publicar a `origin/main` tras verificar tests + build).

## Review Focus

- Etiqueta `label` enviada como string plano (legacy / tests existentes) vs objeto `{es, en, pt, ru}`: `PUT /api/admin/content` debe aceptar ambos formatos, rechazar etiquetas vacías o `> 120` caracteres, y auto-traducir `en/pt/ru` cuando falten.
- URL malformada o con esquema peligroso (`javascript:`, `ftp:`, `https://user:pass@host`): `PUT /api/admin/content` debe rechazar con `400 INVALID_CONTENT` sin modificar `portal.sqlite` ni `public-snapshot.json`.
- Límite de 20 enlaces: `20` enlaces válidos pasan, `21` enlaces fallan con `400 INVALID_CONTENT`, y el botón "Agregar descarga" en `src/admin.jsx` se deshabilita al llegar a 20.
- Reordenar enlaces en la pestaña **Descargas** (`subir`/`bajar`): los botones de borde (subir en índice `0`, bajar en último índice) quedan deshabilitados y el orden guardado se refleja en `#download` (el primero siempre aparece como botón dorado principal `gold-button`).
- Base de datos existente (`data/portal.sqlite`) con `downloads: []`: la migración/actualización debe insertar el enlace de Google Drive sin sobrescribir noticias, videos ni otros textos que el administrador ya haya editado en SQLite.

---

### Task 1: Backend `content.downloads` (límite 20, i18n retrocompatible, enlace inicial) (TDD)

**Files:**
- Modify: `H:\FORSAKEN_HIBRIDO\Portal_Web\server.mjs`
- Modify: `H:\FORSAKEN_HIBRIDO\Portal_Web\public\public-snapshot.json`
- Create: `H:\FORSAKEN_HIBRIDO\Portal_Web\tests\downloads-admin.test.mjs`

**Interfaces:**
- Produces:
  - `PUT /api/admin/content` acepta `downloads` de longitud `0..20`, cada ítem con `{ id?, label: string | {es, en?, pt?, ru?}, url: string }` y devuelve `downloads` normalizados con `label` localizado `{es, en, pt, ru}` (auto-traducido vía `fillLocalizedMap`).
  - `DEFAULT_DOWNLOADS` en `server.mjs` incluye el enlace inicial de Google Drive.

- [ ] **Step 1: Escribir prueba fallida `tests/downloads-admin.test.mjs`**

Cubrir:
1. `GET /api/bootstrap` en instancia fresca devuelve el enlace inicial de Google Drive con etiqueta en `es/en/pt/ru`.
2. `PUT /api/admin/content` acepta 20 enlaces (mezcla de `label` string y `{es}` localizado), auto-traduce `en/pt/ru`, persiste en SQLite y rechaza 21 enlaces con `400 INVALID_CONTENT`.
3. `PUT /api/admin/content` rechaza `javascript:alert(1)`, `ftp://...`, URL con credenciales y etiqueta vacía/`> 120` chars con `400 INVALID_CONTENT`.

- [ ] **Step 2: Ejecutar `node --test tests/downloads-admin.test.mjs` y confirmar RED**

Run: `node --test H:\FORSAKEN_HIBRIDO\Portal_Web\tests\downloads-admin.test.mjs`
Expected: FAIL (límite actual es 5 y `downloads` inicial está vacío).

- [ ] **Step 3: Implementar cambios en `server.mjs` y actualizar `data/portal.sqlite` + `public/public-snapshot.json`**

1. Precargar `initialContent.downloads` en `server.mjs` con el enlace de Google Drive localizado.
2. En `PUT /api/admin/content`: subir límite a `20`, validar `label` (string o mapa `{es, en?, pt?, ru?}` con `es` no vacío y `<= 120` chars por idioma), normalizar y auto-traducir cada etiqueta con `fillLocalizedMap`.
3. Actualizar `data/portal.sqlite` (añadiendo el enlace de Google Drive si no está presente, preservando el resto de `content`) y `public/public-snapshot.json`.

- [ ] **Step 4: Ejecutar `node --test tests/downloads-admin.test.mjs` y toda la suite `npm test` — confirmar GREEN**

Run: `node --test tests/downloads-admin.test.mjs` y `npm test`
Expected: ALL PASS.

---

### Task 2: Pestaña dedicada **Descargas** en Admin + renderizado multiidioma en `#download` + Build y Deploy

**Files:**
- Modify: `H:\FORSAKEN_HIBRIDO\Portal_Web\src\admin.jsx`
- Modify: `H:\FORSAKEN_HIBRIDO\Portal_Web\src\main.jsx`

**Interfaces:**
- Consumes: `PUT /api/admin/content` con `downloads` (hasta 20 ítems con `label` string o `{es, en, pt, ru}` y `url`) y `POST /api/admin/translate`.
- Produces:
  - Pestaña `downloads` en `Admin` (`src/admin.jsx`) con lista de enlaces, edición de etiqueta localizada (`es/en/pt/ru`) + botón Auto-traducir, campo URL, botones Subir/Bajar/Eliminar, botón Agregar (hasta 20) y botón Guardar.
  - Renderizado localizado `text(item.label)` en la vista `#download` de `src/main.jsx`.

- [ ] **Step 1: Actualizar `src/main.jsx` para renderizar `text(item.label)` en `#download`**

Reemplazar `{item.label}` por `{text(item.label)}` para soportar etiquetas localizadas en ES/EN/PT/RU y retrocompatibilidad con strings planos.

- [ ] **Step 2: Añadir pestaña dedicada **Descargas** en `src/admin.jsx`**

1. Añadir `["downloads", t.download]` al arreglo `tabs` (justo después de `content`).
2. Quitar el editor viejo duplicado dentro de `tab==="content"` (o dejar un enlace rápido a la pestaña **Descargas** para no confundir) y crear la vista `tab==="downloads"` con:
   - Edición de cada enlace (URL + etiqueta en `es/en/pt/ru` con botón `Auto-traducir` y soporte transparente si un ítem existente llega con `label` string).
   - Botones de reordenar (Subir `ArrowUp` / Bajar `ArrowDown`, deshabilitados en los extremos) y Eliminar (`Trash2`).
   - Botón `Agregar descarga` con tope `20` (`disabled={(draft.downloads||[]).length>=20}`).
   - Botón `Guardar cambios` (`saveContent`).

- [ ] **Step 3: Verificar tests completos + `npm run build` + comprobación de humo**

Run: `npm test` y `npm run build` en `H:\FORSAKEN_HIBRIDO\Portal_Web`.
Expected: 0 errores, todos los tests PASS, `dist/` compilado limpiamente.

- [ ] **Step 4: Commit y push a `origin/main` (GitHub Pages)**

Subir únicamente los archivos del cambio (sin tocar archivos untracked locales como `updates/` ni `*.cmd`) y confirmar estado limpio en `git status`.
