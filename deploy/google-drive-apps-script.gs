/**
 * Forsaken Híbrido — Respaldo automático de Cuentas y Recargas en Google Drive (Google Sheets)
 *
 * INSTRUCCIONES:
 * 1. Crea una Hoja de Cálculo privada en tu Google Drive llamada "ForsakenHibrido_Cuentas_y_Recargas".
 * 2. Menú: Extensiones -> Apps Script.
 * 3. Borra el código de ejemplo, pega este archivo completo y cambia WEBHOOK_SECRET por una clave larga propia.
 * 4. Pulsa "Implementar" -> "Nueva implementación" -> Tipo: "Aplicación web":
 *      - Ejecutar como: Yo (tu cuenta de Google)
 *      - Quién tiene acceso: Cualquier usuario (solo quien tenga WEBHOOK_SECRET podrá escribir)
 * 5. Copia la URL de la aplicación web en tu .env como DRIVE_WEBHOOK_URL y la clave en DRIVE_WEBHOOK_SECRET.
 */

const WEBHOOK_SECRET = "CAMBIA_ESTO_POR_UN_SECRETO_LARGO_ALEATORIO";

function ensureSheet(ss, name, headers) {
  let sheet = ss.getSheetByName(name);
  if (!sheet) {
    sheet = ss.insertSheet(name);
    sheet.appendRow(headers);
    sheet.setFrozenRows(1);
  }
  return sheet;
}

function doPost(e) {
  try {
    const body = JSON.parse(e.postData.contents || "{}");
    if (!body.secret || body.secret !== WEBHOOK_SECRET) {
      return ContentService.createTextOutput(JSON.stringify({ ok: false, error: "UNAUTHORIZED" }))
        .setMimeType(ContentService.MimeType.JSON);
    }

    const ss = SpreadsheetApp.getActiveSpreadsheet();
    const accountsSheet = ensureSheet(ss, "Cuentas", [
      "Fecha_UTC", "Evento", "UserID", "UsuarioPortal", "UsuarioJuego", "Correo", "CorreoAnterior", "Estado"
    ]);
    const rechargesSheet = ensureSheet(ss, "Recargas", [
      "Fecha_UTC", "Evento", "SolicitudID", "UsuarioPortal", "UsuarioJuego", "Personaje", "MontoPagado", "Referencia", "HojasSolicitadas", "HojasAprobadas", "Estado", "NotaAdmin"
    ]);

    const p = body.payload || {};
    const when = new Date(body.created_at || Date.now()).toISOString();

    if (body.event_type === "account_created" || body.event_type === "email_changed") {
      accountsSheet.appendRow([
        when,
        body.event_type,
        p.userId || "",
        p.username || "",
        p.gameName || "",
        p.email || "",
        p.previousEmail || "",
        p.status || "verified"
      ]);
    } else if (body.event_type === "recharge_submitted" || body.event_type === "recharge_reviewed") {
      rechargesSheet.appendRow([
        when,
        body.event_type,
        p.rechargeId || "",
        p.username || "",
        p.gameName || "",
        p.characterName || "",
        p.amountPaid || "",
        p.referenceCode || "",
        p.leavesRequested ?? "",
        p.leavesApproved ?? "",
        p.status || "",
        p.adminNote || ""
      ]);
    }

    return ContentService.createTextOutput(JSON.stringify({ ok: true }))
      .setMimeType(ContentService.MimeType.JSON);
  } catch (err) {
    return ContentService.createTextOutput(JSON.stringify({ ok: false, error: String(err) }))
      .setMimeType(ContentService.MimeType.JSON);
  }
}
