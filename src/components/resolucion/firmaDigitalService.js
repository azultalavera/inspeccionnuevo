// Simulación del servicio FirmaDigital (bus de servicios provincial → FirmaCiDi).
// En el sistema real lo llama el BACKEND de ClicSalud (SOAP con WS-Security y
// xApplicationKey): nunca el navegador. Acá se simula con demoras para el prototipo.
//
// Operaciones de la especificación usadas:
//   crearDocumento            → uuidDocumento + urlCompletitudCreacion
//   solicitarFirmas           → firmas/firma (idFirma, cuilFirmante)
//   consultarEstadoFirmaDocumento → estado de cada firma
//   obtenerContenidoDocumento → base64Pdf del documento firmado
// La especificación no tiene una operación para cancelar una solicitud de firma.

import { uuid } from "./resolucionStore";

const espera = (ms) => new Promise((r) => setTimeout(r, ms));
const documentos = new Map();

export async function crearDocumento({ nombreDocumento, cuilCreador }) {
  await espera(700);
  const uuidDocumento = uuid();
  documentos.set(uuidDocumento, { nombreDocumento, cuilCreador, firmas: [] });
  return { uuidDocumento, urlCompletitudCreacion: `https://firmacidi.cba.gov.ar/documento/${uuidDocumento}` };
}

export async function solicitarFirmas({ uuidDocumento, firmantes }) {
  await espera(500);
  const doc = documentos.get(uuidDocumento);
  doc.firmas = firmantes.map((cuilFirmante) => ({
    idFirma: uuid(),
    cuilFirmante,
    IdEstadoFirma: "PENDIENTE",
    FechaSolicitud: new Date().toISOString(),
  }));
  return doc.firmas.map(({ idFirma, cuilFirmante }) => ({ idFirma, cuilFirmante }));
}

/** Solo simulación: representa lo que hace el firmante dentro de FirmaCiDi. */
export function registrarAccionFirmante(uuidDocumento, accion) {
  const doc = documentos.get(uuidDocumento);
  if (!doc) return;
  const ahora = new Date().toISOString();
  doc.firmas = doc.firmas.map((f) => ({
    ...f,
    IdEstadoFirma: accion,
    ...(accion === "FIRMADO" ? { FechaFirma: ahora } : { FechaRechazo: ahora }),
  }));
}

/**
 * Firma con el PIN de seguridad de CiDi Nivel 2 (4 caracteres) y devuelve la firma del documento.
 * Simulación: cualquier PIN de 4 caracteres firma. En el sistema real el PIN lo valida CiDi.
 */
export async function firmarConPin({ uuidDocumento, cuilFirmante, pin }) {
  await espera(1200);
  if (String(pin ?? "").length !== 4) throw new Error("El PIN de seguridad debe tener 4 caracteres.");
  const doc = documentos.get(uuidDocumento);
  const firma = { idFirma: uuid(), cuilFirmante, IdEstadoFirma: "FIRMADO", FechaFirma: new Date().toISOString() };
  doc.firmas = [firma];
  return firma;
}

export async function consultarEstadoFirmaDocumento({ uuidDocumento }) {
  await espera(900);
  return documentos.get(uuidDocumento)?.firmas ?? [];
}

export async function obtenerContenidoDocumento({ uuidDocumento }) {
  await espera(500);
  return { uuidDocumento, base64Pdf: "(PDF firmado)" };
}
