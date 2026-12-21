// Estado de la resolución por trámite (prototipo: se guarda en localStorage).
// Fases: EDICION → ORDEN → PREVIA (auditor) → PDF → PROTOCOLIZADA (protocolizador).

const clave = (id) => `clicsalud_resolucion_${id}`;

export function leerResolucion(id) {
  try {
    const raw = localStorage.getItem(clave(id));
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export function guardarResolucion(id, data) {
  if (!data) localStorage.removeItem(clave(id));
  else localStorage.setItem(clave(id), JSON.stringify(data));
}

/** Estado del trámite que corresponde según la fase de la resolución. */
export function estadoSegunResolucion(tramite) {
  const res = leerResolucion(tramite.id);
  if (!res?.fase) return tramite.estado;
  return res.fase === "PROTOCOLIZADA" ? "FINALIZADO" : "EN_PROTOCOLIZACION";
}

export const ESTADOS_CON_RESOLUCION = ["ACEPTADO_INSP", "EN_PROTOCOLIZACION", "FINALIZADO"];

const DIAS = ["domingo", "lunes", "martes", "miércoles", "jueves", "viernes", "sábado"];
export const MESES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];

/** "dd/mm/aaaa" → Date (o null si no es válida). */
export function parsearFecha(txt) {
  const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(txt || "");
  if (!m) return null;
  const d = new Date(Number(m[3]), Number(m[2]) - 1, Number(m[1]));
  return d.getDate() === Number(m[1]) && d.getMonth() === Number(m[2]) - 1 ? d : null;
}

export function formatearFecha(d) {
  const p = (n) => String(n).padStart(2, "0");
  return `${p(d.getDate())}/${p(d.getMonth() + 1)}/${d.getFullYear()}`;
}

/** "viernes 29 de enero de 2027" */
export function fechaLarga(d) {
  return `${DIAS[d.getDay()]} ${d.getDate()} de ${MESES[d.getMonth()]} de ${d.getFullYear()}`;
}

export function uuid() {
  if (globalThis.crypto?.randomUUID) return crypto.randomUUID();
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    return (c === "x" ? r : (r & 0x3) | 0x8).toString(16);
  });
}

/** Datos del trámite para el modal "Datos para la emisión de la Resolución". */
export function datosDelTramite(t) {
  if (t.id === "TRM-139") {
    return {
      razonSocial: "tramite nro 139 8/9",
      cuit: "27414405261",
      calle: "Tucumán",
      numero: "S/N",
      localidad: "CAMPO ESNAOLA",
      propietario: "Barberis Valle Micaela",
      dtNombre: "Micaela",
      dtApellido: "Barberis Valle",
      dtCuil: "27414405261",
      dtMatricula: "2563",
      camas: 0,
    };
  }
  return {
    razonSocial: t.denominacion,
    cuit: (t.cuit || "").replace(/-/g, ""),
    calle: t.domicilio || "",
    numero: "S/N",
    localidad: (t.localidad || "").toUpperCase(),
    propietario: t.denominacion,
    dtNombre: "Micaela",
    dtApellido: "Barberis Valle",
    dtCuil: "27414405261",
    dtMatricula: "2563",
    camas: 0,
  };
}

const P = (html) => `<p>${html}</p>`;
const VACIO = "<p><br></p>";

/** Bloques iniciales de la plantilla (Clínica, Hospitales y Sanatorios). */
export function bloquesIniciales(t, d, fechaFin) {
  const exp = t.nroExpediente;
  const hasta = fechaLarga(parsearFecha(fechaFin));
  const bloques = [
    { tipo: "fijo", html: `<p class="ql-align-right"><strong>CÓRDOBA,</strong> [[fechaProtocolizacion]]</p>` },
    {
      tipo: "editable",
      html:
        P("<strong>VISTO:</strong>") +
        P(`El expediente <strong>N°</strong> ${exp} en el que se tramita la habilitación/renovación de habilitación del establecimiento ${d.razonSocial}.`) +
        VACIO +
        P("<strong>Y CONSIDERANDO:</strong> que se ha cumplido con todos los requisitos legales exigidos para su habilitación, lo que se acredita mediante la documentación obrante en Expediente Digital, todo conforme a lo establecido por Ley N° 6222 y su Decreto Reglamentario N° 033/08, y Resolución Ministerial N° 1226/25 Anexo I."),
    },
    {
      tipo: "fijo",
      html:
        `<p class="ql-align-center">Atento a sus atribuciones</p>` + VACIO +
        `<p class="ql-align-center"><strong>LA DIRECCIÓN GENERAL DE REGULACIÓN SANITARIA</strong></p>` + VACIO +
        `<p class="ql-align-center"><strong>RESUELVE:</strong></p>`,
    },
    {
      tipo: "articulo",
      html: P(`<strong>1°. - APROBAR</strong> las actuaciones relacionadas con el establecimiento ${d.razonSocial} sito en calle ${d.calle} de la ciudad/localidad ${d.localidad}, Provincia de Córdoba, de propiedad de ${d.propietario}, CUIT N° ${d.cuit}, y bajo la Dirección Técnica de Dr/Dra. ${d.dtNombre} ${d.dtApellido}, CUIT N° ${d.dtCuil}, MP ${d.dtMatricula}.`),
    },
    {
      tipo: "articulo",
      html: P(`<strong>2°. - OTORGAR</strong> al Establecimiento la habilitación como ……………………………………………… que cuenta con ${d.camas} camas generales hasta el día ${hasta}; la que tendrá vigencia mientras subsistan las condiciones edilicias, bioseguridad y el recurso humano informados en las presentes actuaciones administrativas.`),
    },
    {
      tipo: "articulo",
      html: P("<strong>3º. - REQUERIR</strong> al Efector que toda modificación o cambio en la infraestructura edilicia, en el equipo profesional y/o técnico, en el equipamiento o en la prestación de servicios sea comunicada en un plazo improrrogable de diez (10) días a esta Dirección. Transcurrido ese plazo, y sin que el Efector comunique las modificaciones o cambios realizados, la Habilitación del establecimiento perderá su vigencia. -"),
    },
    {
      tipo: "articulo",
      html: P("<strong>4°. - INFORMAR</strong> al Efector que la validez de la habilitación otorgada está sujeta a las vigencias de las habilitaciones, certificados y/o convenios requeridos para su otorgamiento. ES OBLIGACIÓN y RESPONSABILIDAD del Efector renovar las mismas y acreditarlo ante esta Dirección General, bajo apercibimiento de la caducidad de esta habilitación."),
    },
    { tipo: "articulo", html: P("<strong>5°. - INFORMAR</strong> al Efector que treinta (30) días antes de su vencimiento, deberá iniciar los trámites para la renovación de la habilitación.") },
    { tipo: "articulo", html: P("<strong>6°. - PROTOCOLICESE</strong>, comuníquese y archívese.") },
    { tipo: "fijo", html: P("<strong>RESOLUCIÓN DGRS N°</strong> [[nroResolucion]]") + VACIO + P("[[InicialesAgente]]") },
  ];
  return bloques.map((b) => ({ ...b, id: uuid(), original: b.html }));
}

/** Reemplaza las variables que se completan al generar el PDF. */
export function completarVariables(html, { fecha, nro, iniciales }) {
  return html
    .replace(/\[\[fechaProtocolizacion\]\]/g, fecha)
    .replace(/\[\[nroResolucion\]\]/g, nro)
    .replace(/\[\[InicialesAgente\]\]/g, iniciales);
}
