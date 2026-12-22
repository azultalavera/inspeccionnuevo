// Prototipo: importación de equipamientos desde Excel.
// Genera el Excel informativo, la plantilla (vacía) y el archivo con las filas no procesadas (errores y repetidas),
// y procesa el archivo que sube el Efector. La importación solo agrega equipos: cada fila
// se carga como nueva, tiene un error o está repetida. Modificar o quitar equipos se hace en la pestaña EQUIPOS.
// Las reglas siguen el "Informe - Propuesta de importación de equipamientos" (secciones 4.4 a 4.8).
import { validarDatosUnidad, camposRequeridos, describirRequeridos, unidadTieneDatos, mismosDatosDeUnidad, esDatoVacio } from "../validacionEquipamiento.js";

export const LIMITES = {
  maxBytes: 5 * 1024 * 1024,
  maxFilas: 2000,
  cantidadMin: 1,
  cantidadMax: 999,
  pmMax: 6,
};

export const HOJAS = {
  instrucciones: "INSTRUCCIONES",
  mms: "MARCA_MODELO_SERIE",
  se: "SOLO_EXISTENCIA",
  listas: "LISTAS (NO MODIFICAR)",
  control: "CONTROL",
};

export const CONDICIONES = ["PROPIO", "TERCERIZADO"];
// Orígenes, tipos de equipo y condiciones se muestran en mayúsculas en todos los archivos.
const mayusculas = (texto) => String(texto ?? "").trim().toLocaleUpperCase("es-AR");
// Qué datos pide un equipo entre marca, modelo y serie ("MARCA Y MODELO"…). Sin configuración (OTRO), los tres.
const textoObligatorios = (config) => (config?.soloExistencia
  ? "SOLO EXISTENCIA: VA EN LA HOJA SOLO_EXISTENCIA"
  : mayusculas(describirRequeridos(camposRequeridos(config))));
// Equipo que el origen no exige (extra u OTRO): el Efector elige la hoja. En MARCA_MODELO_SERIE pide lo del
// listado (los tres datos si el listado lo da por existencia). Se sugiere la forma del listado.
const textoExtra = (config) => (config?.soloExistencia
  ? "SUGERIDO: SOLO EXISTENCIA (O MARCA, MODELO Y SERIE, A ELECCIÓN)"
  : `${mayusculas(describirRequeridos(camposRequeridos(config)))} (O SOLO EXISTENCIA, A ELECCIÓN)`);
const MARCA_SOLO_EXISTENCIA = "SÓLO EXISTENCIA";
const FILAS_CON_LISTAS = LIMITES.maxFilas + 1; // fila 2 a 2001
// Versión de la plantilla (hoja CONTROL). La 4 agrega TIPO DE ORIGEN; la 5 quita la columna ID oculta
// de MARCA_MODELO_SERIE (la plantilla ya no trae los equipos cargados ni se editan equipos por Excel).
const VERSION_PLANTILLA = 5;

// Tipo de origen: cómo se agrupan los orígenes del paso Servicios. Un mismo nombre puede estar en dos tipos
// (por ejemplo, UNIDAD CORONARIA como servicio con internación y como camas/puestos): el par TIPO DE ORIGEN +
// ORIGEN identifica el origen, y el par ORIGEN + TIPO DE EQUIPO define la trazabilidad.
const TIPOS_DE_ORIGEN = [
  ["SERVICIO", "SERVICIO"],
  ["SERVICIOS COMPLEMENTARIOS", "SERVICIOS COMPLEMENTARIOS"],
  ["SERVICIOS CON INTERNACION", "SERVICIOS CON INTERNACIÓN"],
  ["TIPO DE CONSULTORIO", "CONSULTORIOS"],
  ["CONSULTORIO", "CONSULTORIOS"],
  ["SALA", "SALAS"],
  ["CAMAS-PUESTOS", "CAMAS/PUESTOS"],
  ["CAMA", "CAMAS/PUESTOS"],
];
const ORDEN_TIPOS_DE_ORIGEN = [...new Set(TIPOS_DE_ORIGEN.map(([, etiqueta]) => etiqueta))];
export const tipoDeOrigen = (tipo) => {
  const n = normalizar(tipo);
  return TIPOS_DE_ORIGEN.find(([clave]) => clave === n)?.[1] ?? mayusculas(tipo || "SERVICIO");
};
const ordenTipo = (etiqueta) => {
  const i = ORDEN_TIPOS_DE_ORIGEN.indexOf(etiqueta);
  return i === -1 ? ORDEN_TIPOS_DE_ORIGEN.length : i;
};

const COLOR = {
  encabezado: "FF0B4F9C",
  blanco: "FFFFFFFF",
  precarga: "FFE8EEF7",
  informativa: "FFF2F2F2",
  error: "FFC62828",
  errorFondo: "FFFDECEA",
  // Archivo con errores: celdas a corregir
  errorCelda: "FFFFCDD2",
};

// Columnas de la plantilla. "clave" es el comienzo del encabezado normalizado,
// así el archivo con errores (con la columna MOTIVO de más) se puede volver a importar tal cual.
const COLUMNAS_MMS = [
  { key: "tipoOrigen", header: "TIPO DE ORIGEN (*)", clave: "TIPO DE ORIGEN", width: 28 },
  { key: "origen", header: "ORIGEN (*)", clave: "ORIGEN", width: 30 },
  { key: "tipo", header: "TIPO DE EQUIPO (*)", clave: "TIPO DE EQUIPO", width: 46 },
  // Informativa: qué datos pide el equipo (se calcula con una fórmula a partir de la hoja LISTAS). No se importa.
  { key: "obligatorios", header: "DATOS OBLIGATORIOS\n(informativo, según el equipo)", clave: "DATOS OBLIGATORIOS", width: 40, opcional: true, informativa: true },
  { key: "nombre", header: "NOMBRE DEL EQUIPO\n(solo si el tipo es OTRO)", clave: "NOMBRE DEL EQUIPO", width: 28 },
  { key: "marca", header: "MARCA (**)", clave: "MARCA", width: 18 },
  { key: "modelo", header: "MODELO (**)", clave: "MODELO", width: 18 },
  { key: "serie", header: "SERIE (**)", clave: "SERIE", width: 18 },
  { key: "condicion", header: "CONDICIÓN (*)", clave: "CONDICION", width: 16 },
  { key: "pm", header: "NÚMERO DE PM\n(opcional, máx. 6)", clave: "NUMERO DE PM", width: 18 },
];

// Cada fila es la cantidad de un equipo en un origen; ese par no se puede repetir.
const COLUMNAS_SE = [
  { key: "tipoOrigen", header: "TIPO DE ORIGEN (*)", clave: "TIPO DE ORIGEN", width: 28 },
  { key: "origen", header: "ORIGEN (*)", clave: "ORIGEN", width: 30 },
  { key: "tipo", header: "TIPO DE EQUIPO (*)", clave: "TIPO DE EQUIPO", width: 46 },
  { key: "nombre", header: "NOMBRE DEL EQUIPO\n(solo si el tipo es OTRO)", clave: "NOMBRE DEL EQUIPO", width: 28 },
  { key: "requerida", header: "CANTIDAD REQUERIDA\n(informativa, no se importa)", clave: "CANTIDAD REQUERIDA", width: 32, opcional: true },
  { key: "declarada", header: "CANTIDAD DECLARADA (*)", clave: "CANTIDAD DECLARADA", width: 22 },
];

// ─── Utilidades ──────────────────────────────────────────────────────────────


export const normalizar = (texto) =>
  (texto ?? "")
    .toString()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .toUpperCase();

const esUnidadSoloExistencia = (u) => !!u.soloExistencia || u.marca === MARCA_SOLO_EXISTENCIA;
// Una unidad sin marca, modelo ni serie es un lugar vacío (por ejemplo, después de "limpiar" la fila en la carga manual).
const unidadConDatos = unidadTieneDatos;

const capitalizar = (t) => (t ? t.charAt(0).toUpperCase() + t.slice(1).toLowerCase() : "");

// Sección 4.13 (fórmulas en el archivo de errores): ExcelJS guarda los strings como celdas de texto,
// nunca como fórmulas, así que un valor como "=HACK()" no se ejecuta al abrir el archivo.

let secuencia = 0;
const nuevoId = (prefijo) => `${prefijo}-${Date.now()}-${++secuencia}`;

const cargarExcelJS = async () => {
  const mod = await import("exceljs");
  return mod.default ?? mod;
};

export const descargarLibro = async (libro, nombreArchivo) => {
  const buffer = await libro.xlsx.writeBuffer();
  const archivo = new File([buffer], nombreArchivo, {
    type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  });
  descargarArchivo(archivo);
};

export const descargarArchivo = (archivo) => {
  const url = URL.createObjectURL(archivo);
  const a = document.createElement("a");
  a.href = url;
  a.download = archivo.name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
};

export const nombresDeArchivo = (numeroTramite) => {
  const sufijo = `Trámite N° ${numeroTramite || "s-n"}.xlsx`;
  return {
    informativo: `Equipamiento - Informativo - ${sufijo}`,
    plantilla: `Equipamiento - Plantilla - ${sufijo}`,
    noProcesadas: `Equipamiento - Filas no procesadas - ${sufijo}`,
  };
};

// ─── Contexto del trámite ────────────────────────────────────────────────────

/**
 * Arma todo lo que la importación necesita saber del trámite:
 * orígenes del paso Servicios, requisitos calculados por origen y catálogo de tipos.
 */
export const construirContexto = ({
  serviceNames = [],
  selectedServices = {},
  infraSelection = {},
  requisitos = [],
  catalogoDB = [],
  numeroTramite,
  idTramite,
  origenesDetalle = [],
  permiteEditar = true,
}) => {
  const origenes = serviceNames.map((nombre) => {
    const esServicio = !!selectedServices[nombre];
    const cantidad = parseInt(infraSelection[nombre], 10);
    const detalle = origenesDetalle.find((o) => o.clave === nombre);
    const tipo = detalle?.tipo || (esServicio ? "SERVICIO" : "CAMAS-PUESTOS");
    return {
      id: detalle?.id || nombre,
      clave: nombre,
      nombre: detalle?.nombre || nombre,
      // En el Excel el origen va con su nombre sin el tipo ("UNIDAD CORONARIA", no "UNIDAD CORONARIA (CAMAS-PUESTOS)"):
      // lo distingue la columna TIPO DE ORIGEN.
      nombreExcel: mayusculas(detalle?.nombreBase || detalle?.nombre || nombre),
      tipo,
      tipoOrigen: tipoDeOrigen(tipo),
      cantidad: Number.isFinite(cantidad) && cantidad > 0 ? cantidad : 1,
      tercerizado: !!selectedServices[nombre]?.thirdParty,
      centro: selectedServices[nombre]?.centro || null,
      requisitos: requisitos
        .filter((r) => normalizar(r.origen) === normalizar(nombre))
        .map((r) => ({ ...r, cantidadRequerida: r.cantidadFinalCalculada || 0 })),
    };
  });

  const vistos = new Map();
  catalogoDB.forEach((eq) => {
    const clave = normalizar(eq.equipamiento);
    if (clave && !vistos.has(clave)) {
      vistos.set(clave, {
        nombre: eq.equipamiento,
        soloExistencia: !!eq.soloExistencia,
        requiereMarca: !!eq.requiereMarca,
        requiereModelo: !!eq.requiereModelo,
        requiereSerie: !!eq.requiereSerie,
      });
    }
  });
  const catalogo = [...vistos.values()].sort((a, b) => a.nombre.localeCompare(b.nombre, "es"));

  const idsRequisitos = new Set(origenes.flatMap((o) => o.requisitos.flatMap((r) => r.idsEquivalentes || [r.id])));

  // Orígenes ordenados por tipo de origen: así quedan juntos en la hoja LISTAS (listas encadenadas).
  origenes.sort((a, b) => ordenTipo(a.tipoOrigen) - ordenTipo(b.tipoOrigen) || a.tipoOrigen.localeCompare(b.tipoOrigen, "es"));

  return { origenes, catalogo, idsRequisitos, numeroTramite, idTramite, permiteEditar };
};

const buscarOrigen = (ctx, texto) => ctx.origenes.find((o) => [o.nombre, o.clave].some((n) => normalizar(n) === normalizar(texto)));
// Origen de una fila del Excel: lo identifican el TIPO DE ORIGEN y el ORIGEN juntos.
const buscarOrigenDeFila = (ctx, tipoOrigen, texto) => ctx.origenes.find((o) => normalizar(o.tipoOrigen) === normalizar(tipoOrigen)
  && [o.nombreExcel, o.nombre, o.clave].some((n) => normalizar(n) === normalizar(texto)));
const mismoOrigen = (ctx, a, b) => {
  const uno = buscarOrigen(ctx, a), dos = buscarOrigen(ctx, b);
  return uno && dos ? uno.id === dos.id : normalizar(a) === normalizar(b);
};

/**
 * Compara los orígenes guardados en la plantilla al descargarla (hoja CONTROL) con los declarados
 * ahora en Servicios. Devuelve null si no hubo cambios o si la plantilla no trae esa información.
 */
export const compararServicios = (guardados, ctx) => {
  let antes;
  try { antes = JSON.parse(guardados || "null"); } catch { antes = null; }
  if (!Array.isArray(antes)) return null;
  const ahora = new Map(ctx.origenes.map((o) => [normalizar(o.clave), o]));
  const previos = new Map(antes.map(([clave, nombre, cantidad]) => [normalizar(clave), { nombre, cantidad }]));
  const agregados = ctx.origenes.filter((o) => !previos.has(normalizar(o.clave))).map((o) => o.nombre);
  const quitados = [...previos].filter(([k]) => !ahora.has(k)).map(([, o]) => o.nombre);
  const cantidades = [...previos]
    .filter(([k, o]) => ahora.has(k) && Number(ahora.get(k).cantidad) !== Number(o.cantidad))
    .map(([k, o]) => ({ nombre: ahora.get(k).nombre, antes: o.cantidad, ahora: ahora.get(k).cantidad }));
  return agregados.length || quitados.length || cantidades.length ? { agregados, quitados, cantidades } : null;
};

// Huella de consistencia (no es un mecanismo de autorización). Se mantiene corta
// para no superar el límite de texto de una celda con inventarios grandes.
const huella = (texto) => {
  let a = 2166136261, b = 2246822507;
  for (let i = 0; i < texto.length; i++) {
    a = Math.imul(a ^ texto.charCodeAt(i), 16777619);
    b = Math.imul(b ^ texto.charCodeAt(i), 3266489909);
  }
  return [a, b].map((n) => (n >>> 0).toString(16).padStart(8, "0")).join("");
};
export const revisionServicios = (ctx) => huella(JSON.stringify(ctx.origenes.map((o) => ({
  id: o.id, nombre: o.nombre, tipo: o.tipo, cantidad: o.cantidad,
  tercerizado: o.tercerizado, centro: o.centro,
  requisitos: o.requisitos.map((r) => [r.id, r.equipamiento, r.tipoRegla, r.base, r.cantidadMinima, r.cantidadRequerida, !!r.soloExistencia]).sort((a, b) => String(a[0]).localeCompare(String(b[0]))),
})).sort((a, b) => String(a.id).localeCompare(String(b.id)))));
export const revisionInventario = (equipos = []) => huella(JSON.stringify(equipos.map((u) =>
  [u.id, u.subId, u.origen, u.equipamiento, u.marca, u.modelo, u.serie, u.condicion, u.numeroPM, !!u.soloExistencia, u.actualQty ?? null]
    .map((v) => v ?? "")).sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b)))));
const perteneceAlRequisito = (ctx, unidad, requisito) => mismoOrigen(ctx, unidad.origen, requisito.origen)
  && normalizar(unidad.equipamiento) === normalizar(requisito.equipamiento);
const buscarTipo = (ctx, texto) => ctx.catalogo.find((t) => normalizar(t.nombre) === normalizar(texto));
// Si el mismo equipo está requerido más de una vez en el origen, se usa el primero con unidades pendientes.
const buscarRequisito = (origen, nombreEquipo, cargados) => {
  const candidatos = (origen?.requisitos ?? []).filter((r) => normalizar(r.equipamiento) === normalizar(nombreEquipo));
  const conPendientes = candidatos.find(
    (r) => cargados.filter((c) => c.id === r.id && unidadConDatos(c)).length < r.cantidadRequerida,
  );
  return conPendientes ?? candidatos[0] ?? null;
};

// Unidades de un equipo no requerido (extra) en un origen.
const unidadesExtra = (cargados, ctx, origenNombre, nombreEquipo) =>
  cargados.filter(
    (c) =>
      !ctx.origenes.some((o) => o.requisitos.some((r) => perteneceAlRequisito(ctx, c, r))) &&
      mismoOrigen(ctx, c.origen, origenNombre) &&
      normalizar(c.equipamiento) === normalizar(nombreEquipo),
  );

// ─── Filas precargadas: lo que falta cargar ──────────────────────────────────

/**
 * Equipos requeridos que todavía faltan cargar, para precargarlos en la plantilla (con tipo de origen,
 * origen y tipo de equipo; el Efector completa el resto). No trae los equipos ya cargados: el Excel solo agrega.
 *  - MARCA_MODELO_SERIE: una fila por cada unidad que falta.
 *  - SOLO_EXISTENCIA: una fila por equipo que no tiene cantidad cargada en el origen.
 */
export const filasFaltantes = (ctx, equiposCargados = []) => {
  const mms = [];
  const se = [];
  ctx.origenes.forEach((origen) => {
    const deOrigen = { tipoOrigen: origen.tipoOrigen, origen: origen.nombreExcel, precargada: true };
    origen.requisitos.forEach((req) => {
      const cargadas = equiposCargados.filter((c) => perteneceAlRequisito(ctx, c, req) && unidadConDatos(c)).length;
      if (req.soloExistencia) {
        if (!cargadas) se.push({ ...deOrigen, tipo: req.equipamiento, nombre: "" });
        return;
      }
      const requeridos = camposRequeridos(req);
      for (let i = cargadas; i < req.cantidadRequerida; i++) mms.push({ ...deOrigen, tipo: req.equipamiento, nombre: "", requeridos });
    });
  });
  return { mms, se };
};

// ─── Estilos de hoja ─────────────────────────────────────────────────────────

const estilizarEncabezado = (hoja, colorFondo = COLOR.encabezado) => {
  const fila = hoja.getRow(1);
  fila.height = 34;
  fila.eachCell((celda) => {
    celda.fill = { type: "pattern", pattern: "solid", fgColor: { argb: colorFondo } };
    celda.font = { bold: true, color: { argb: COLOR.blanco } };
    celda.alignment = { vertical: "middle", horizontal: "center", wrapText: true };
  });
  hoja.views = [{ state: "frozen", ySplit: 1 }];
};

const pintar = (celda, argb) => {
  celda.fill = { type: "pattern", pattern: "solid", fgColor: { argb } };
};

const hojaDeTexto = (libro, nombre, lineas) => {
  const hoja = libro.addWorksheet(nombre);
  hoja.getColumn(1).width = 140;
  lineas.forEach((linea, i) => {
    const celda = hoja.getCell(i + 1, 1);
    celda.value = linea;
    celda.alignment = { wrapText: true, vertical: "top" };
    hoja.getRow(i + 1).height = Math.max(18, Math.ceil(linea.length / 135) * 16);
    // Títulos de sección de la guía: "4. COMPLETE LOS EQUIPOS POR UNIDAD (HOJA MARCA_MODELO_SERIE)"
    if (/^\d+\. [A-ZÁÉÍÓÚÑ /—()_]+$/.test(linea) || /^GUÍA /.test(linea)) {
      celda.font = { bold: true, color: { argb: COLOR.encabezado } };
      pintar(celda, COLOR.precarga);
    }
    if (i === 0) celda.font = { bold: true, size: 13, color: { argb: COLOR.encabezado } };
  });
  return hoja;
};

// Guía paso a paso. Va en la hoja INSTRUCCIONES del informativo y de la plantilla.
const guiaPasoAPaso = () => [
  "GUÍA PASO A PASO PARA IMPORTAR EQUIPAMIENTOS",
  "El Excel es opcional: puede cargar los equipos en la pestaña EQUIPOS, por Excel o combinar las dos formas. El Excel solo agrega equipos nuevos: para modificar o eliminar un equipo ya cargado, use la pestaña EQUIPOS.",
  "1. REVISE SERVICIOS",
  "• En el paso Servicios, declare los servicios, camas y salas reales del establecimiento y presione REVISAR DATOS. De eso depende qué equipamiento se pide en cada origen.",
  "2. DESCARGUE LA PLANTILLA",
  "• En el paso Equipamientos, pestaña IMPORTAR ARCHIVO, presione DESCARGAR PLANTILLA. La plantilla trae una fila por cada equipo requerido que todavía falta cargar, con el tipo de origen, el origen y el tipo de equipo ya completos. No trae los equipos que ya están cargados.",
  "• Si quiere ver qué se pide en cada origen y qué datos son obligatorios, presione DESCARGAR EXCEL INFORMATIVO (es solo de consulta).",
  "• Si después cambia Servicios, descargue una plantilla nueva: las listas de la plantilla son las de los servicios declarados al descargarla. Si importa una plantilla anterior, el sistema le avisa qué servicios se agregaron o se quitaron.",
  "3. ABRA EL ARCHIVO EN EXCEL",
  "• Abra el archivo descargado. Si aparece la barra amarilla VISTA PROTEGIDA, presione HABILITAR EDICIÓN.",
  "• Complete solo las hojas MARCA_MODELO_SERIE y SOLO_EXISTENCIA (pestañas de abajo). No cambie los nombres de las hojas ni de las columnas.",
  "4. COMPLETE LOS EQUIPOS POR UNIDAD (HOJA MARCA_MODELO_SERIE)",
  "• Use una fila por cada equipo físico que quiera agregar. Complete las filas que trae la plantilla (los equipos requeridos que faltan) o agregue filas nuevas en cualquier lugar de la hoja. Las filas que deje sin marca, modelo ni serie no se importan.",
  "• TIPO DE ORIGEN, ORIGEN y TIPO DE EQUIPO: haga clic en la celda, presione la flecha que aparece a la derecha y elija de la lista, en ese orden. La lista de ORIGEN muestra los orígenes del tipo elegido, y la de TIPO DE EQUIPO, los equipos de ese origen.",
  "• Un mismo nombre puede estar en dos tipos de origen (por ejemplo, UNIDAD CORONARIA en SERVICIOS CON INTERNACIÓN y en CAMAS/PUESTOS): son orígenes distintos y cada uno pide su propio equipamiento.",
  "• DATOS OBLIGATORIOS: al elegir el origen y el tipo de equipo, esta columna muestra qué datos pide ese equipo en ese origen entre MARCA, MODELO y SERIE (por ejemplo, \"MARCA Y MODELO\"). Es solo informativa: no la complete. Lo que pide cada equipo en cada origen también está en el Excel informativo (hoja REQUISITOS_POR_ORIGEN).",
  "• MARCA, MODELO y SERIE: escriba los datos reales del equipo. Las columnas con (**) son obligatorias según el equipo, como indica DATOS OBLIGATORIOS.",
  "• La CONDICIÓN siempre es obligatoria y el NÚMERO DE PM siempre es opcional, para todos los equipos.",
  "• CONDICIÓN: elija PROPIO o TERCERIZADO de la lista. Es obligatoria.",
  `• NÚMERO DE PM: es opcional. Si lo completa, use hasta ${LIMITES.pmMax} letras o números, sin guiones ni espacios.`,
  "• Si el equipo no está en la lista, elija OTRO en TIPO DE EQUIPO y escriba su nombre en NOMBRE DEL EQUIPO.",
  "• Los equipos que el origen exige van en la hoja que corresponde según el trámite. Si el origen NO exige el equipo (equipo extra u OTRO), usted elige: por unidad en esta hoja, con marca, modelo y serie, o por cantidad en SOLO_EXISTENCIA. DATOS OBLIGATORIOS indica la forma sugerida. En cada origen, un mismo equipo extra va en una sola de las dos hojas.",
  "• Si no tiene un dato, deje la celda vacía: no escriba un guion.",
  "• Ejemplo: SERVICIO | GUARDIA | CARDIODESFIBRILADOR | (vacío) | MINDRAY | BENEHEART D3 | SN-20481 | PROPIO | PM123",
  "5. COMPLETE LOS EQUIPOS POR CANTIDAD (HOJA SOLO_EXISTENCIA)",
  `• Use una sola fila por origen y tipo de equipo. En CANTIDAD DECLARADA escriba cuántos tiene: un número entero de ${LIMITES.cantidadMin} a ${LIMITES.cantidadMax}. CANTIDAD REQUERIDA es solo informativa.`,
  "• Si escribe el mismo equipo del mismo origen en más de una fila, ninguna de esas filas se carga: todas quedan con error. Déjelo en una sola fila, con la cantidad total.",
  "• Si ese equipo ya está declarado en ese origen, la fila no se carga y queda con error: para cambiar la cantidad, use la pestaña EQUIPOS.",
  "• Ejemplo: SERVICIO | GUARDIA | CARRO DE PARO COMPLETO | (vacío) | 1 | 2",
  "6. GUARDE EL ARCHIVO",
  `• Presione Archivo > Guardar. Si Excel pregunta el formato, mantenga Libro de Excel (.xlsx); no lo guarde como .xls ni .csv. Máximo ${LIMITES.maxBytes / 1024 / 1024} MB y ${LIMITES.maxFilas} filas con datos, sumando las dos hojas.`,
  "7. IMPORTE EL ARCHIVO",
  "• En la pestaña IMPORTAR ARCHIVO presione SELECCIONAR ARCHIVO, elija el archivo y presione IMPORTAR.",
  "• Cada fila con datos queda en uno de tres resultados: NUEVA (se cargó), CON ERROR (no se cargó porque no cumple una regla) o REPETIDA (no se cargó porque es igual a un equipo ya cargado o a otra fila del archivo). Las filas vacías no se cuentan.",
  "• Los recuadros muestran cuántas filas hay de cada resultado. Haga clic en un recuadro para ver el detalle de esas filas.",
  "• El panel ORÍGENES muestra si cada origen quedó COMPLETO o INCOMPLETO.",
  "8. SI HAY FILAS QUE NO SE CARGARON",
  "• Con error: la fila tiene datos pero no cumple una regla. Por ejemplo: falta la marca o la condición, la condición no es PROPIO ni TERCERIZADO, el PM tiene un guion, el origen ya no está declarado en Servicios, el número de serie ya existe con otros datos o el mismo equipo del mismo origen está en dos filas de SOLO_EXISTENCIA.",
  "• Número de serie: es único en el trámite. Si una fila tiene la misma serie que un equipo ya cargado o que otra fila del archivo, pero algún otro dato distinto, no se carga y queda con error (si son filas del archivo, todas las involucradas).",
  "• Repetida: en MARCA_MODELO_SERIE, la fila tiene exactamente los mismos datos (tipo de origen, origen, tipo, marca, modelo, serie, condición y PM) que un equipo ya cargado o que otra fila anterior del archivo; se carga la primera y las siguientes quedan repetidas.",
  "• Presione DESCARGAR FILAS NO PROCESADAS: es un Excel con el formato de la plantilla que trae solo las filas con error y las repetidas, con la columna MOTIVO al final y las celdas a corregir en rojo. Corríjalas, guarde el archivo e impórtelo como en el paso 7: la columna MOTIVO se ignora.",
  "• No vuelva a importar el archivo completo: las filas que ya se cargaron quedarían como repetidas.",
  "• Para modificar o eliminar un equipo ya cargado, o cambiar una cantidad, use la pestaña EQUIPOS.",
  "• Si aparece un aviso en rojo y no se procesó ninguna fila (el archivo no es la plantilla, es de otro trámite o no trae registros), lea el aviso y, si corresponde, descargue una plantilla nueva.",
  "9. CUÁNDO PUEDE CONTINUAR",
  "• SIGUIENTE se habilita cuando todos los orígenes figuran COMPLETO. Las filas que no se cargaron no bloquean el avance por sí mismas: lo que cuenta es lo que falta cargar.",
];

// ExcelJS junta las validaciones iguales ordenando las celdas como texto ("B10" antes que "B2"), y arma rangos
// que no empiezan en la fila para la que se escribió la fórmula: Excel desplaza $A2 y la lista mira otra fila.
// Se guardan rangos por columna, de filas consecutivas con la misma validación, cada uno anclado en su primera fila.
const consolidarValidaciones = (hoja) => {
  const modelo = hoja.dataValidations.model;
  const porColumna = new Map();
  const nuevo = {};
  Object.entries(modelo).forEach(([direccion, validacion]) => {
    if (!validacion) return;
    const partes = /^([A-Z]+)(\d+)$/.exec(direccion);
    if (!partes) { nuevo[direccion] = validacion; return; }
    if (!porColumna.has(partes[1])) porColumna.set(partes[1], []);
    porColumna.get(partes[1]).push([Number(partes[2]), validacion]);
  });
  porColumna.forEach((celdas, col) => {
    celdas.sort((a, b) => a[0] - b[0]);
    let inicio = 0;
    for (let i = 1; i <= celdas.length; i++) {
      const corta = i === celdas.length || celdas[i][0] !== celdas[i - 1][0] + 1
        || JSON.stringify(celdas[i][1]) !== JSON.stringify(celdas[inicio][1]);
      if (!corta) continue;
      const desde = celdas[inicio][0], hasta = celdas[i - 1][0];
      nuevo[desde === hasta ? `${col}${desde}` : `${col}${desde}:${col}${hasta}`] = celdas[inicio][1];
      inicio = i;
    }
  });
  hoja.dataValidations.model = nuevo;
};

const hojaDeTabla = (libro, nombre, columnas, filas) => {
  const hoja = libro.addWorksheet(nombre);
  hoja.columns = columnas;
  filas.forEach((f) => hoja.addRow(f));
  estilizarEncabezado(hoja);
  return hoja;
};

// ─── Excel informativo (sección 4.4) ─────────────────────────────────────────

export const generarInformativo = async (ctx) => {
  const ExcelJS = await cargarExcelJS();
  const libro = new ExcelJS.Workbook();
  libro.creator = "ClicSalud - Prototipo";

  hojaDeTexto(libro, HOJAS.instrucciones, [
    "EXCEL INFORMATIVO DE EQUIPAMIENTO",
    `Trámite N° ${ctx.numeroTramite || "s/n"} - Generado el ${new Date().toLocaleString("es-AR")}`,
    "",
    "Este archivo informa qué equipamiento pide el trámite. No se importa: es de consulta.",
    "Hoja ORIGENES_DEL_TRAMITE: los orígenes declarados en el paso Servicios, con su tipo de origen, escritos tal como se deben usar en la plantilla.",
    "Hoja REQUISITOS_POR_ORIGEN: el equipamiento mínimo de cada origen, con su forma de carga y la cantidad requerida calculada.",
    "Hoja TIPOS_DE_EQUIPO: todos los tipos de equipo que se pueden declarar. La forma de carga es solo una sugerencia para los equipos que el origen no exige (extras); para los que el origen exige, vale la de REQUISITOS_POR_ORIGEN.",
    "Hoja CONDICIONES: valores válidos para la columna CONDICIÓN.",
    "",
    "Forma de carga:",
    "  SÓLO EXISTENCIA: se declara solo la cantidad (hoja SOLO_EXISTENCIA de la plantilla).",
    "  MARCA/MODELO/SERIE: se declara una fila por unidad, con marca, modelo, serie, condición y número de PM opcional (hoja MARCA_MODELO_SERIE).",
    "  Si el origen exige el equipo, la forma de carga es la de REQUISITOS_POR_ORIGEN. Si no lo exige (extra u OTRO), usted la elige; TIPOS_DE_EQUIPO muestra la sugerida.",
    "",
    ...guiaPasoAPaso(),
  ]);

  hojaDeTabla(
    libro,
    "ORIGENES_DEL_TRAMITE",
    [
      { header: "TIPO DE ORIGEN", key: "tipo", width: 28 },
      { header: "ORIGEN", key: "origen", width: 40 },
      { header: "CANTIDAD DECLARADA EN SERVICIOS", key: "cantidad", width: 22 },
    ],
    ctx.origenes.map((o) => ({ tipo: o.tipoOrigen, origen: o.nombreExcel, cantidad: o.cantidad })),
  );

  const reglas = { UNICO: "ÚNICO", LINEAL: "LINEAL", PROPORCIONAL: "PROPORCIONAL" };
  hojaDeTabla(
    libro,
    "REQUISITOS_POR_ORIGEN",
    [
      { header: "TIPO DE ORIGEN", key: "tipoOrigen", width: 28 },
      { header: "ORIGEN", key: "origen", width: 36 },
      { header: "TIPO DE EQUIPO", key: "tipo", width: 50 },
      { header: "FORMA DE CARGA", key: "forma", width: 22 },
      { header: "REGLA", key: "regla", width: 16 },
      { header: "BASE", key: "base", width: 8 },
      { header: "MÍNIMO", key: "minimo", width: 10 },
      { header: "CANTIDAD REQUERIDA", key: "requerida", width: 14 },
      { header: "INFRAESTRUCTURA DE BASE", key: "infraestructura", width: 40 },
      { header: "CANTIDAD DE BASE", key: "cantidadBase", width: 18 },
    ],
    ctx.origenes.flatMap((o) =>
      o.requisitos.map((r) => ({
        tipoOrigen: o.tipoOrigen,
        origen: o.nombreExcel,
        tipo: mayusculas(r.equipamiento),
        forma: r.soloExistencia ? "SÓLO EXISTENCIA" : describirRequeridos(camposRequeridos(r)).toUpperCase(),
        regla: reglas[r.tipoRegla] || r.tipoRegla || "ÚNICO",
        base: r.tipoRegla === "PROPORCIONAL" ? r.base : "-",
        minimo: r.cantidadMinima,
        requerida: r.errorCalculo || r.cantidadRequerida,
        infraestructura: mayusculas(r.infraestructuraCalculo) || "-",
        cantidadBase: r.cantidadInfraestructura ?? "-",
      })),
    ),
  );

  hojaDeTabla(
    libro,
    "TIPOS_DE_EQUIPO",
    [
      { header: "TIPO DE EQUIPO", key: "tipo", width: 60 },
      { header: "FORMA DE CARGA SUGERIDA\n(solo para equipos que el origen no exige)", key: "forma", width: 62 },
    ],
    [
      ...ctx.catalogo.map((t) => ({ tipo: mayusculas(t.nombre), forma: textoExtra(t) })),
      { tipo: "OTRO", forma: textoExtra(null) },
    ],
  );

  hojaDeTabla(libro, "CONDICIONES", [{ header: "CONDICIÓN", key: "condicion", width: 20 }], CONDICIONES.map((c) => ({ condicion: c })));

  return libro;
};

// ─── Plantilla (sección 4.5) ─────────────────────────────────────────────────

const INSTRUCCIONES_PLANTILLA = (ctx, conErrores) => [
  conErrores ? "FILAS NO PROCESADAS - IMPORTACIÓN DE EQUIPAMIENTO" : "PLANTILLA DE IMPORTACIÓN DE EQUIPAMIENTO",
  `Trámite N° ${ctx.numeroTramite || "s/n"} - Plantilla versión ${VERSION_PLANTILLA} - Generado el ${new Date().toLocaleString("es-AR")}`,
  "",
  ...(conErrores
    ? [
        "Este archivo tiene solo las filas que no se cargaron en la última importación, por un error o por estar repetidas. La columna MOTIVO indica qué corregir o con qué fila o equipo coincide, y las celdas a corregir están en rojo.",
        "Corrija las filas, guarde el archivo e impórtelo (paso 7 de la guía). La columna MOTIVO se ignora al importar.",
        "",
      ]
    : []),
  ...guiaPasoAPaso(),
];

const COLUMNA_MOTIVO = { key: "motivo", header: "MOTIVO", width: 80 };

// Nombres definidos sobre la hoja LISTAS: acortan las fórmulas de las listas encadenadas
// (Excel acepta hasta 255 caracteres en la fórmula de una validación).
const NOMBRE = {
  tiposOrigen: "TiposDeOrigen",
  parTipo: "OrigenesTipo",
  parOrigen: "OrigenesNombre",
  condiciones: "Condiciones",
  eqOrigen: "EquiposOrigen",
  eqTipo: "EquiposTipo",
  eqDatos: "EquiposDatos",
  eqClave: "EquiposClave",
  eqRequerida: "EquiposRequerida",
  todosTipos: "TiposDeEquipo",
  todosDatos: "TiposDeEquipoDatos",
};

// Qué pide cada equipo en cada origen (trazabilidad): la del requisito si el origen lo exige; si no, a elección,
// con la forma del listado sugerida. Cuando llegue la configuración por origen y tipo de equipo, sale de ahí.
const equiposDelOrigen = (ctx, origen) => {
  const requeridos = new Map();
  origen.requisitos.forEach((r) => { if (!requeridos.has(normalizar(r.equipamiento))) requeridos.set(normalizar(r.equipamiento), r); });
  const porNombre = (a, b) => a.nombre.localeCompare(b.nombre, "es");
  // Cantidad requerida del equipo en el origen (si el mismo equipo está requerido dos veces, la suma).
  const requerida = (nombre) => origen.requisitos.filter((r) => normalizar(r.equipamiento) === normalizar(nombre))
    .reduce((total, r) => total + (Number(r.cantidadRequerida) || 0), 0);
  const exigidos = [...requeridos.values()].map((r) => ({ nombre: mayusculas(r.equipamiento), datos: textoObligatorios(r), requerida: requerida(r.equipamiento) })).sort(porNombre);
  const resto = ctx.catalogo.filter((t) => !requeridos.has(normalizar(t.nombre)))
    .map((t) => ({ nombre: mayusculas(t.nombre), datos: textoExtra(t), requerida: "-" })).sort(porNombre);
  return [...exigidos, ...resto, { nombre: "OTRO", datos: textoExtra(null), requerida: "-" }];
};

/**
 * Arma la plantilla. Sin filas, es la plantilla vacía que se descarga; con filas (conErrores), es el archivo
 * con las filas que no se cargaron por un error, con la columna MOTIVO al final y las celdas a corregir en rojo.
 */
const construirLibroPlantilla = async (ctx, { filasMMS = [], filasSE = [], conErrores = false } = {}) => {
  const ExcelJS = await cargarExcelJS();
  const libro = new ExcelJS.Workbook();
  libro.creator = "ClicSalud - Prototipo";

  hojaDeTexto(libro, HOJAS.instrucciones, INSTRUCCIONES_PLANTILLA(ctx, conErrores));

  const colsMMS = conErrores ? [...COLUMNAS_MMS, COLUMNA_MOTIVO] : COLUMNAS_MMS;
  const colsSE = conErrores ? [...COLUMNAS_SE, COLUMNA_MOTIVO] : COLUMNAS_SE;
  const hojaMMS = libro.addWorksheet(HOJAS.mms);
  const hojaSE = libro.addWorksheet(HOJAS.se);
  hojaMMS.columns = colsMMS.map(({ key, header, width }) => ({ key, header, width }));
  hojaSE.columns = colsSE.map(({ key, header, width }) => ({ key, header, width }));
  COLUMNAS_MMS.filter((c) => !c.informativa).forEach(({ key }) => { hojaMMS.getColumn(key).numFmt = "@"; });
  ["tipoOrigen", "origen", "tipo", "nombre"].forEach((key) => { hojaSE.getColumn(key).numFmt = "@"; });

  const valorDe = (f, key) => (["tipoOrigen", "origen", "tipo", "condicion"].includes(key) ? mayusculas(f[key]) : f[key] ?? null);
  const marcarMotivo = (fila, f, columnas) => {
    if (!conErrores) return;
    const celda = fila.getCell("motivo");
    celda.font = { color: { argb: COLOR.error } };
    celda.alignment = { wrapText: true, vertical: "top" };
    pintar(celda, COLOR.errorFondo);
    (f.camposError || []).forEach((k) => { if (columnas.some((c) => c.key === k)) pintar(fila.getCell(k), COLOR.errorCelda); });
  };
  filasMMS.forEach((f) => {
    const fila = hojaMMS.addRow(Object.fromEntries(colsMMS.map((c) => [c.key, valorDe(f, c.key)])));
    if (f.precargada) ["tipoOrigen", "origen", "tipo"].forEach((k) => pintar(fila.getCell(k), COLOR.precarga));
    if (f.requeridos) ["marca", "modelo", "serie"].forEach((k) => { if (!f.requeridos[k]) pintar(fila.getCell(k), COLOR.informativa); });
    marcarMotivo(fila, f, colsMMS);
  });
  filasSE.forEach((f) => {
    const fila = hojaSE.addRow(Object.fromEntries(colsSE.map((c) => [c.key, valorDe(f, c.key)])));
    if (f.precargada) ["tipoOrigen", "origen", "tipo"].forEach((k) => pintar(fila.getCell(k), COLOR.precarga));
    marcarMotivo(fila, f, colsSE);
  });
  estilizarEncabezado(hojaMMS);
  estilizarEncabezado(hojaSE);
  if (conErrores) [hojaMMS, hojaSE].forEach((h) => pintar(h.getRow(1).getCell("motivo"), COLOR.error));

  // Hoja LISTAS: alimenta las listas desplegables. Las listas son encadenadas:
  // TIPO DE ORIGEN → ORIGEN (los de ese tipo) → TIPO DE EQUIPO (los de ese origen, con lo que pide cada uno).
  const tiposOrigen = [...new Set(ctx.origenes.map((o) => o.tipoOrigen))];
  const equipos = ctx.origenes.flatMap((o) => equiposDelOrigen(ctx, o).map((e) => ({
    origen: `${o.tipoOrigen} | ${o.nombreExcel}`, ...e, clave: `${o.tipoOrigen} | ${o.nombreExcel} | ${e.nombre}`,
  })));
  const todos = [...ctx.catalogo.map((t) => ({ nombre: mayusculas(t.nombre), datos: textoExtra(t) })), { nombre: "OTRO", datos: textoExtra(null) }];
  const hojaListas = libro.addWorksheet(HOJAS.listas);
  hojaListas.columns = [
    { header: "TIPOS DE ORIGEN DEL TRÁMITE", key: "tiposOrigen", width: 30 },
    { header: "TIPO DE ORIGEN", key: "parTipo", width: 30 },
    { header: "ORIGEN", key: "parOrigen", width: 40 },
    { header: "CONDICIONES", key: "condicion", width: 16 },
    { header: "TIPO DE ORIGEN | ORIGEN", key: "eqOrigen", width: 50 },
    { header: "TIPO DE EQUIPO EN ESE ORIGEN", key: "eqTipo", width: 60 },
    { header: "DATOS OBLIGATORIOS EN ESE ORIGEN", key: "eqDatos", width: 62 },
    { header: "CLAVE (TIPO DE ORIGEN | ORIGEN | TIPO DE EQUIPO)", key: "eqClave", width: 90 },
    { header: "CANTIDAD REQUERIDA EN ESE ORIGEN", key: "eqRequerida", width: 20 },
    { header: "TODOS LOS TIPOS DE EQUIPO", key: "todosTipos", width: 60 },
    { header: "DATOS OBLIGATORIOS SI EL ORIGEN NO LO EXIGE", key: "todosDatos", width: 62 },
  ];
  const largo = Math.max(tiposOrigen.length, ctx.origenes.length, CONDICIONES.length, equipos.length, todos.length);
  for (let i = 0; i < largo; i++) {
    hojaListas.addRow({
      tiposOrigen: tiposOrigen[i] ?? null,
      parTipo: ctx.origenes[i]?.tipoOrigen ?? null,
      parOrigen: ctx.origenes[i]?.nombreExcel ?? null,
      condicion: CONDICIONES[i] ?? null,
      eqOrigen: equipos[i]?.origen ?? null,
      eqTipo: equipos[i]?.nombre ?? null,
      eqDatos: equipos[i]?.datos ?? null,
      eqClave: equipos[i]?.clave ?? null,
      eqRequerida: equipos[i]?.requerida ?? null,
      todosTipos: todos[i]?.nombre ?? null,
      todosDatos: todos[i]?.datos ?? null,
    });
  }
  estilizarEncabezado(hojaListas);
  await hojaListas.protect("", { selectLockedCells: true, selectUnlockedCells: true });
  // Oculta (se puede mostrar con clic derecho > Mostrar): el Efector no la usa; alimenta las listas desplegables y las
  // fórmulas (DATOS OBLIGATORIOS, CANTIDAD REQUERIDA). Se explica a desarrollo en el informe de campos.
  hojaListas.state = "hidden";

  const largos = { tiposOrigen: tiposOrigen.length, parTipo: ctx.origenes.length, parOrigen: ctx.origenes.length,
    condiciones: CONDICIONES.length, eqOrigen: equipos.length, eqTipo: equipos.length, eqDatos: equipos.length,
    eqClave: equipos.length, eqRequerida: equipos.length, todosTipos: todos.length, todosDatos: todos.length };
  const columnaDe = { condiciones: "condicion" };
  Object.entries(NOMBRE).forEach(([k, nombre]) => {
    const letra = hojaListas.getColumn(columnaDe[k] || k).letter;
    libro.definedNames.add(`'${HOJAS.listas}'!$${letra}$2:$${letra}$${Math.max(2, largos[k] + 1)}`, nombre);
  });

  const validacionLista = (formula, error) => ({
    type: "list",
    allowBlank: true,
    formulae: [formula],
    showErrorMessage: true,
    errorStyle: "stop",
    errorTitle: "Valor no válido",
    error,
  });
  // Las fórmulas se escriben para la fila 2; como todas las celdas de la columna llevan la misma validación,
  // se guarda una sola para toda la columna y Excel ajusta $A2/$B2 en cada fila.
  const listasEncadenadas = (hoja) => {
    const a = hoja.getColumn("tipoOrigen").letter, b = hoja.getColumn("origen").letter;
    const claveOrigen = `$${a}2&" | "&$${b}2`;
    return {
      tipoOrigen: validacionLista(NOMBRE.tiposOrigen, "Elija un tipo de origen de la lista."),
      origen: validacionLista(
        `IF($${a}2="",${NOMBRE.parOrigen},OFFSET(${NOMBRE.parOrigen},MATCH($${a}2,${NOMBRE.parTipo},0)-1,0,COUNTIF(${NOMBRE.parTipo},$${a}2),1))`,
        "Elija un origen de la lista. Primero elija el tipo de origen: la lista muestra los orígenes de ese tipo.",
      ),
      tipo: validacionLista(
        `IF(OR($${a}2="",$${b}2=""),${NOMBRE.todosTipos},OFFSET(${NOMBRE.eqTipo},MATCH(${claveOrigen},${NOMBRE.eqOrigen},0)-1,0,COUNTIF(${NOMBRE.eqOrigen},${claveOrigen}),1))`,
        "Elija un tipo de equipo de la lista u OTRO. La lista muestra los equipos del origen elegido.",
      ),
    };
  };

  // DATOS OBLIGATORIOS de cada fila: lo que pide el equipo en ese origen; si el origen no está bien elegido,
  // lo que pide el tipo. Es una fórmula para que también se complete en las filas que agrega el Efector.
  const porClave = new Map(equipos.map((e) => [e.clave, e.datos])), porTipo = new Map(todos.map((t) => [t.nombre, t.datos]));
  const [cA, cB, cC] = ["tipoOrigen", "origen", "tipo"].map((k) => hojaMMS.getColumn(k).letter);
  const colObligatorios = hojaMMS.getColumn("obligatorios").number;
  for (let r = 2; r <= FILAS_CON_LISTAS; r++) {
    const celda = hojaMMS.getCell(r, colObligatorios);
    const [tipoOrigen, origen, tipo] = ["tipoOrigen", "origen", "tipo"].map((k) => valorCelda(hojaMMS.getRow(r).getCell(k)));
    celda.value = {
      formula: `IF(${cC}${r}="","",IFERROR(INDEX(${NOMBRE.eqDatos},MATCH(${cA}${r}&" | "&${cB}${r}&" | "&${cC}${r},${NOMBRE.eqClave},0)),IFERROR(INDEX(${NOMBRE.todosDatos},MATCH(${cC}${r},${NOMBRE.todosTipos},0)),"ELIJA UN TIPO DE LA LISTA")))`,
      result: !tipo ? "" : porClave.get(`${tipoOrigen} | ${origen} | ${tipo}`) ?? porTipo.get(tipo) ?? "ELIJA UN TIPO DE LA LISTA",
    };
    celda.font = { italic: true, color: { argb: "FF475569" } };
    pintar(celda, COLOR.informativa);
  }
  // CANTIDAD REQUERIDA de SOLO_EXISTENCIA: la del equipo en ese origen ("-" si el origen no lo exige).
  const requeridaPorClave = new Map(equipos.map((e) => [e.clave, e.requerida]));
  const [sA, sB, sC] = ["tipoOrigen", "origen", "tipo"].map((k) => hojaSE.getColumn(k).letter);
  const colRequerida = hojaSE.getColumn("requerida").number;
  for (let r = 2; r <= FILAS_CON_LISTAS; r++) {
    const celda = hojaSE.getCell(r, colRequerida);
    const [tipoOrigen, origen, tipo] = ["tipoOrigen", "origen", "tipo"].map((k) => valorCelda(hojaSE.getRow(r).getCell(k)));
    celda.value = {
      formula: `IF(${sC}${r}="","",IFERROR(INDEX(${NOMBRE.eqRequerida},MATCH(${sA}${r}&" | "&${sB}${r}&" | "&${sC}${r},${NOMBRE.eqClave},0)),"-"))`,
      result: !tipo ? "" : requeridaPorClave.get(`${tipoOrigen} | ${origen} | ${tipo}`) ?? "-",
    };
    celda.font = { italic: true, color: { argb: "FF475569" } };
    pintar(celda, COLOR.informativa);
  }
  libro.calcProperties = { ...(libro.calcProperties || {}), fullCalcOnLoad: true };

  const listasMMS = listasEncadenadas(hojaMMS), listasSE = listasEncadenadas(hojaSE);
  const validacionPM = {
    type: "textLength",
    operator: "lessThanOrEqual",
    allowBlank: true,
    formulae: [LIMITES.pmMax],
    showErrorMessage: true,
    errorTitle: "Valor no válido",
    error: `Máximo ${LIMITES.pmMax} caracteres alfanuméricos.`,
  };
  const validacionCantidad = {
    type: "whole",
    operator: "between",
    allowBlank: true,
    formulae: [LIMITES.cantidadMin, LIMITES.cantidadMax],
    showErrorMessage: true,
    errorTitle: "Valor no válido",
    error: `Ingrese un número entero entre ${LIMITES.cantidadMin} y ${LIMITES.cantidadMax}.`,
  };
  const validacionCondicion = validacionLista(NOMBRE.condiciones, "La condición debe ser PROPIO o TERCERIZADO.");
  for (let r = 2; r <= FILAS_CON_LISTAS; r++) {
    const filaMMS = hojaMMS.getRow(r), filaSE = hojaSE.getRow(r);
    ["tipoOrigen", "origen", "tipo"].forEach((k) => {
      filaMMS.getCell(k).dataValidation = listasMMS[k];
      filaSE.getCell(k).dataValidation = listasSE[k];
    });
    filaMMS.getCell("condicion").dataValidation = validacionCondicion;
    filaMMS.getCell("pm").dataValidation = validacionPM;
    filaSE.getCell("declarada").dataValidation = validacionCantidad;
  }
  consolidarValidaciones(hojaMMS);
  consolidarValidaciones(hojaSE);

  // Hoja CONTROL (oculta): identifica la plantilla
  const control = libro.addWorksheet(HOJAS.control);
  control.addRow(["PLANTILLA_EQUIPAMIENTO"]);
  control.addRow(["VERSION", VERSION_PLANTILLA]);
  control.addRow(["TRAMITE", ctx.numeroTramite || ""]);
  control.addRow(["TRAMITE_ID", ctx.idTramite || ctx.numeroTramite || ""]);
  control.addRow(["GENERADO", new Date().toISOString()]);
  // Orígenes declarados al generar el archivo: al importar se informa qué servicios cambiaron desde entonces.
  control.addRow(["ORIGENES", JSON.stringify(ctx.origenes.map((o) => [o.clave, o.nombre, o.cantidad]))]);
  control.state = "hidden";

  libro.views = [{ activeTab: 1 }];
  return libro;
};

// La plantilla trae precargado solo lo que falta cargar; los equipos ya cargados se modifican en la pestaña EQUIPOS.
export const generarPlantilla = async (ctx, equiposCargados = []) => {
  const { mms, se } = filasFaltantes(ctx, equiposCargados);
  return construirLibroPlantilla(ctx, { filasMMS: mms, filasSE: se });
};

// ─── Lectura del archivo ─────────────────────────────────────────────────────

const valorCelda = (celda) => {
  let v = celda.value;
  if (v === null || v === undefined) return "";
  if (typeof v === "object") {
    if (Array.isArray(v.richText)) v = v.richText.map((t) => t.text).join("");
    else if ("result" in v) v = v.result ?? "";
    else if ("text" in v) v = v.text;
    else if (v instanceof Date) v = v.toLocaleDateString("es-AR");
    else if ("error" in v) v = "";
  }
  return String(v).trim();
};

const buscarHoja = (libro, nombre) => libro.worksheets.find((h) => normalizar(h.name) === normalizar(nombre));

// Devuelve { key: númeroDeColumna } o null si falta alguna columna obligatoria.
const mapearColumnas = (hoja, columnas) => {
  const encabezados = [];
  hoja.getRow(1).eachCell({ includeEmpty: false }, (celda, col) => {
    encabezados.push({ col, texto: normalizar(valorCelda(celda)) });
  });
  const mapa = {};
  for (const c of columnas) {
    const encontrado = encabezados.find((e) => e.texto.startsWith(c.clave));
    if (encontrado) mapa[c.key] = encontrado.col;
    else if (!c.opcional) return null;
  }
  return mapa;
};

const leerFilas = (hoja, mapa) => {
  const filas = [];
  for (let r = 2; r <= hoja.rowCount; r++) {
    const fila = hoja.getRow(r);
    const datos = {};
    Object.entries(mapa).forEach(([key, col]) => {
      datos[key] = valorCelda(fila.getCell(col));
    });
    filas.push({ numero: r, datos });
  }
  return filas;
};

export const MENSAJES_ARCHIVO = {
  A2: "El archivo debe tener extensión .xlsx",
  A3: `El archivo supera el tamaño máximo de ${LIMITES.maxBytes / 1024 / 1024} MB`,
  A4: "El archivo no respeta el formato de la plantilla. Descargue la plantilla nuevamente",
  A5: "Cargue una plantilla con al menos un equipamiento",
  A6: `El archivo supera el máximo de ${LIMITES.maxFilas} registros`,
  A7: "No se pudo leer el archivo. Verifique que no esté dañado ni protegido con contraseña",
};

// ─── Procesamiento (secciones 4.6 y 4.7) ─────────────────────────────────────

/**
 * Procesa el archivo y devuelve:
 *  - { errorArchivo } si el archivo no se puede importar (no se importa nada), o
 *  - { nuevos, errores, repetidos, cambiosServicios, equiposCargados }: las filas de cada resultado y el nuevo estado del paso.
 */
export const procesarArchivo = async (archivo, ctx, equiposActuales) => {
  if (ctx.permiteEditar === false) return { errorArchivo: "Este trámite está en modo lectura. No se permite importar equipamiento." };
  if (!archivo) return { errorArchivo: "Seleccione un archivo Excel para importar equipamientos." };
  if (!archivo.name.toLowerCase().endsWith(".xlsx")) return { errorArchivo: MENSAJES_ARCHIVO.A2 };
  if (archivo.size > LIMITES.maxBytes) return { errorArchivo: MENSAJES_ARCHIVO.A3 };

  const ExcelJS = await cargarExcelJS();
  const libro = new ExcelJS.Workbook();
  try {
    await libro.xlsx.load(await archivo.arrayBuffer());
  } catch {
    return { errorArchivo: MENSAJES_ARCHIVO.A7 };
  }

  // Primero la versión: una plantilla anterior (por ejemplo, sin TIPO DE ORIGEN) se informa como tal.
  const control = buscarHoja(libro, HOJAS.control);
  if (!control) return { errorArchivo: MENSAJES_ARCHIVO.A4 };
  const metadata = new Map();
  control.eachRow((row) => metadata.set(normalizar(valorCelda(row.getCell(1))), valorCelda(row.getCell(2))));
  if (String(metadata.get("VERSION")) !== String(VERSION_PLANTILLA)) return { errorArchivo: "La versión de la plantilla no es compatible. Descargue una plantilla nueva." };

  const hojaMMS = buscarHoja(libro, HOJAS.mms);
  const hojaSE = buscarHoja(libro, HOJAS.se);
  const mapaMMS = hojaMMS && mapearColumnas(hojaMMS, COLUMNAS_MMS);
  const mapaSE = hojaSE && mapearColumnas(hojaSE, COLUMNAS_SE);
  if (!mapaMMS || !mapaSE) return { errorArchivo: MENSAJES_ARCHIVO.A4 };
  if (normalizar(metadata.get("TRAMITE_ID")) !== normalizar(ctx.idTramite || ctx.numeroTramite || ""))
    return { errorArchivo: "La plantilla corresponde a otro trámite. Descargue la plantilla de este trámite." };
  if (normalizar(metadata.get("TRAMITE")) !== normalizar(ctx.numeroTramite || ""))
    return { errorArchivo: "La plantilla corresponde a otro trámite. Descargue la plantilla de este trámite." };
  // La plantilla no se bloquea si cambiaron los servicios o el equipamiento después
  // de descargarla: cada fila se valida contra la configuración actual del trámite,
  // y se informa qué servicios se agregaron, se quitaron o cambiaron de cantidad.
  const cambiosServicios = compararServicios(metadata.get("ORIGENES"), ctx);

  const filasMMS = leerFilas(hojaMMS, mapaMMS);
  const filasSE = leerFilas(hojaSE, mapaSE);

  // Fila vacía: sin MARCA, MODELO ni SERIE (MMS) o sin CANTIDAD DECLARADA (SE). No se importa ni se cuenta.
  const completaMMS = (d) => !!d.marca || !!d.modelo || !!d.serie;
  const completaSE = (d) => !!d.declarada;
  const aProcesarMMS = filasMMS.filter((f) => completaMMS(f.datos));
  const aProcesarSE = filasSE.filter((f) => completaSE(f.datos));

  const totalCompletas = aProcesarMMS.length + aProcesarSE.length;
  if (totalCompletas === 0) return { errorArchivo: MENSAJES_ARCHIVO.A5 };
  if (totalCompletas > LIMITES.maxFilas) return { errorArchivo: MENSAJES_ARCHIVO.A6 };

  let cargados = equiposActuales.map((c) => ({ ...c }));
  // Cada fila con datos termina en una de tres listas: nuevos (se cargó), errores o repetidos (no se cargó).
  const nuevos = [];
  const errores = [];
  const repetidos = [];
  const origenDeFila = (d) => (d.tipoOrigen && d.origen ? buscarOrigenDeFila(ctx, d.tipoOrigen, d.origen) : null);
  const tipoDeFila = (d) => (normalizar(d.tipo) === "OTRO" && d.nombre ? `OTRO: ${d.nombre}` : d.tipo || "-");

  // Validaciones comunes de tipo de origen, origen y tipo (F1 a F5)
  const validarOrigenYTipo = (d, errs) => {
    if (!d.tipoOrigen) errs.push("Falta el tipo de origen");
    if (!d.origen) errs.push("Falta el origen");
    const origen = origenDeFila(d);
    if (d.tipoOrigen && d.origen && !origen) {
      const conOtroTipo = ctx.origenes.find((o) => [o.nombreExcel, o.nombre, o.clave].some((n) => normalizar(n) === normalizar(d.origen)));
      if (conOtroTipo) errs.push(`El origen no corresponde a ese tipo de origen: en el paso Servicios, ${conOtroTipo.nombreExcel} es ${conOtroTipo.tipoOrigen}`);
      else if (!ctx.origenes.some((o) => normalizar(o.tipoOrigen) === normalizar(d.tipoOrigen)))
        errs.push("El tipo de origen no corresponde a los declarados en el paso Servicios");
      else errs.push("El origen no corresponde a los declarados en el paso Servicios");
    }
    let tipo = null;
    const esOtro = normalizar(d.tipo) === "OTRO";
    if (!d.tipo) errs.push("Falta el tipo de equipo");
    else if (!esOtro) {
      tipo = buscarTipo(ctx, d.tipo);
      if (!tipo) errs.push("El tipo de equipo no existe en el listado");
    }
    if (esOtro && esDatoVacio(d.nombre)) errs.push("Falta el nombre del equipo (tipo OTRO)");

    const nombreEquipo = esOtro ? d.nombre.toUpperCase() : tipo?.nombre;
    const requisito = origen && nombreEquipo ? buscarRequisito(origen, nombreEquipo, cargados) : null;
    // Forma de carga: si el origen exige el equipo, la de su configuración. Si no lo exige (extra u OTRO), la elige
    // el Efector con la hoja en que lo carga; solo tiene que coincidir con lo ya cargado de ese equipo en el origen.
    let forma = null;
    let formaPrevia = null;
    if (requisito) forma = requisito.soloExistencia ? "SE" : "MMS";
    else if (origen && nombreEquipo) {
      const previas = unidadesExtra(cargados, ctx, origen.nombre, nombreEquipo).filter(unidadConDatos);
      if (previas.length) formaPrevia = previas.some(esUnidadSoloExistencia) ? "SE" : "MMS";
    }
    // Campos obligatorios: los configurados para el requisito; si es extra, los del listado
    // (los tres si el listado lo da por existencia); con OTRO, todos.
    const config = requisito || tipo || null;
    return { origen, esOtro, nombreEquipo: requisito?.equipamiento ?? nombreEquipo, requisito, forma, formaPrevia, config };
  };

  const registrarError = (hoja, fila, errs) => {
    const d = fila.datos;
    const camposDelError = (motivo) => {
      if (motivo.startsWith("Falta completar:")) return motivo.slice("Falta completar:".length).trim();
      if (/^(Falta el tipo de origen|El tipo de origen)/.test(motivo)) return "Tipo de origen";
      if (/^El origen no corresponde a ese tipo/.test(motivo)) return "Tipo de origen / Origen";
      if (/más de una vez para este origen|ya está declarado en este origen/.test(motivo)) return "Origen / Tipo de equipo";
      // Antes que "serie": el mensaje de hoja equivocada menciona "marca, modelo y serie".
      if (/^Este equipo (se declara|ya está declarado)/i.test(motivo)) return "Tipo de equipo / Hoja";
      if (/serie/i.test(motivo)) return "Serie";
      if (/condici/i.test(motivo)) return "Condición";
      if (/PM/.test(motivo)) return "Número de PM";

      if (/cantidad/i.test(motivo)) return "Cantidad declarada";
      if (/nombre del equipo/i.test(motivo)) return "Nombre del equipo";
      if (/tipo de equipo|se declara|hoja/i.test(motivo)) return "Tipo de equipo / Hoja";
      if (/origen/i.test(motivo)) return "Origen";
      return "Registro";
    };
    errores.push({
      hoja,
      fila: fila.numero,
      tipoOrigen: d.tipoOrigen || "-",
      origen: d.origen || "-",
      tipo: tipoDeFila(d),
      serie: hoja === HOJAS.mms ? d.serie || "-" : "-",
      error: errs.join(" · "),
      campo: [...new Set(errs.map(camposDelError))].join("; "),
      detalles: errs.map((motivo) => ({ campo: camposDelError(motivo), motivo })),
      datos: d,
    });
  };

  const registrarRepetido = (hoja, fila, igualA) => {
    const d = fila.datos;
    repetidos.push({
      hoja,
      fila: fila.numero,
      tipoOrigen: d.tipoOrigen || "-",
      origen: d.origen || "-",
      tipo: tipoDeFila(d),
      marca: hoja === HOJAS.mms ? d.marca || "-" : "-",
      modelo: hoja === HOJAS.mms ? d.modelo || "-" : "-",
      serie: hoja === HOJAS.mms ? d.serie || "-" : "-",
      cantidad: hoja === HOJAS.se ? d.declarada : 1,
      igualA,
      datos: d,
    });
  };

  const registrarNuevo = (hoja, fila, unidad) => {
    const d = fila.datos;
    nuevos.push({
      hoja,
      fila: fila.numero,
      tipoOrigen: d.tipoOrigen,
      origen: d.origen,
      tipo: tipoDeFila(d),
      marca: hoja === HOJAS.mms ? unidad.marca || "-" : "-",
      modelo: hoja === HOJAS.mms ? unidad.modelo || "-" : "-",
      serie: hoja === HOJAS.mms ? unidad.serie || "-" : "-",
      condicion: hoja === HOJAS.mms ? unidad.condicion || "-" : "-",
      pm: hoja === HOJAS.mms ? unidad.numeroPM || "-" : "-",
      cantidad: hoja === HOJAS.se ? Number(d.declarada) : 1,
    });
  };

  // ── Hoja MARCA_MODELO_SERIE ──
  // Un equipo es el mismo que otro solo si coincide en todos sus datos (origen, equipo, marca, modelo,
  // serie, condición y PM). Una fila idéntica a un equipo ya cargado o a otra fila anterior del archivo no se
  // carga y va a "Repetidos" (se carga la primera). El número de serie es único en el trámite (HU 7.6, criterio 19):
  // la misma serie con algún otro dato distinto es un error; entre filas del archivo, en todas las involucradas.
  const filaDeUnidad = new Map(); // unidad creada en esta importación → fila del Excel
  const enumerar = (nums) => (nums.length === 1 ? `${nums[0]}` : `${nums.slice(0, -1).join(", ")} y ${nums[nums.length - 1]}`);
  const serieDe = (d) => (esDatoVacio(d.serie) ? null : normalizar(d.serie));
  const firmaDe = (d) => {
    const origen = origenDeFila(d);
    const equipo = normalizar(d.tipo) === "OTRO" ? `OTRO:${normalizar(d.nombre)}` : normalizar(buscarTipo(ctx, d.tipo)?.nombre || d.tipo);
    return [origen?.id ?? normalizar(d.origen), equipo, ...["marca", "modelo", "condicion", "pm"].map((k) => normalizar(d[k]))].join("|");
  };
  const filasPorSerie = new Map();
  aProcesarMMS.forEach((f) => {
    const serie = serieDe(f.datos);
    if (serie) filasPorSerie.set(serie, [...(filasPorSerie.get(serie) || []), f]);
  });
  const conflictoDeSerie = (fila) => {
    const firma = firmaDe(fila.datos);
    return (filasPorSerie.get(serieDe(fila.datos)) || []).filter((o) => o !== fila && firmaDe(o.datos) !== firma).map((o) => o.numero);
  };
  const esElMismoEquipo = (unidad, origenNombre, nombreEquipo, datos) =>
    !esUnidadSoloExistencia(unidad) &&
    unidadConDatos(unidad) &&
    mismoOrigen(ctx, unidad.origen, origenNombre) &&
    mismosDatosDeUnidad(unidad, { ...datos, equipamiento: nombreEquipo });

  for (const fila of aProcesarMMS) {
    const d = fila.datos;
    const errs = [];
    const { origen, nombreEquipo, requisito, forma, formaPrevia, config } = validarOrigenYTipo(d, errs);

    if (forma === "SE") errs.push("Este equipo se declara solo por cantidad: cárguelo en la hoja SOLO_EXISTENCIA");
    else if (formaPrevia === "SE")
      errs.push("Este equipo ya está declarado solo por cantidad en este origen: cárguelo en la hoja SOLO_EXISTENCIA");
    errs.push(...validarDatosUnidad(d, camposRequeridos(config)));
    const otrasConSerie = serieDe(d) ? conflictoDeSerie(fila) : [];
    if (otrasConSerie.length)
      errs.push(`El número de serie se repite en la ${otrasConSerie.length === 1 ? "fila" : "filas"} ${enumerar(otrasConSerie)} con otros datos: deje una sola fila`);

    if (errs.length) {
      registrarError(HOJAS.mms, fila, errs);
      continue;
    }

    const datosUnidad = {
      marca: d.marca.toUpperCase(),
      modelo: d.modelo.toUpperCase(),
      serie: d.serie.toUpperCase(),
      condicion: capitalizar(normalizar(d.condicion)),
      numeroPM: d.pm.toUpperCase(),
    };

    const igual = cargados.find((c) => esElMismoEquipo(c, origen.nombre, nombreEquipo, datosUnidad));
    if (igual) {
      registrarRepetido(HOJAS.mms, fila, filaDeUnidad.has(igual) ? `Fila ${filaDeUnidad.get(igual)}` : "Equipo ya cargado en el trámite");
      continue;
    }
    const serieFila = serieDe(d);
    if (serieFila && cargados.some((c) => !esUnidadSoloExistencia(c) && unidadConDatos(c) && !esDatoVacio(c.serie) && normalizar(c.serie) === serieFila)) {
      registrarError(HOJAS.mms, fila, ["Ya existe un equipo con el mismo número de serie"]);
      continue;
    }

    const lugarVacio = requisito
      ? cargados.find((c) => perteneceAlRequisito(ctx, c, requisito) && !esUnidadSoloExistencia(c) && !unidadConDatos(c))
      : null;

    let nueva;
    if (lugarVacio) {
      // Ocupa la primera unidad "Pendiente de carga" que quedó vacía
      nueva = { ...lugarVacio, ...datosUnidad, origenCarga: "IMPORTACION" };
      cargados = cargados.map((c) => (c === lugarVacio ? nueva : c));
    } else if (requisito) {
      const cargadasDelRequisito = cargados.filter((c) => perteneceAlRequisito(ctx, c, requisito) && unidadConDatos(c)).length;
      const hayPendientes = cargadasDelRequisito < requisito.cantidadRequerida;
      nueva = {
        id: requisito.id,
        subId: nuevoId("imp"),
        origen: requisito.origen,
        equipamiento: requisito.equipamiento,
        ...datosUnidad,
        isExtra: !hayPendientes, // sin pendientes: unidad extra del mismo equipo
        soloExistencia: false,
        origenCarga: "IMPORTACION",
      };
      cargados.push(nueva);
    } else {
      const grupo = unidadesExtra(cargados, ctx, origen.nombre, nombreEquipo);
      nueva = {
        id: grupo[0]?.id ?? nuevoId("extra-imp"),
        subId: nuevoId("imp"),
        origen: origen.clave || origen.nombre,
        equipamiento: nombreEquipo,
        ...datosUnidad,
        isExtra: true,
        soloExistencia: false,
        origenCarga: "IMPORTACION",
      };
      cargados.push(nueva);
    }
    filaDeUnidad.set(nueva, fila.numero);
    registrarNuevo(HOJAS.mms, fila, nueva);
  }

  // ── Hoja SOLO_EXISTENCIA ──
  // Cada fila es la cantidad de un equipo en un origen (HU 7.6, criterio 20). Si ese equipo ya está declarado en el
  // origen, la fila es un error (la cantidad se cambia en la pestaña EQUIPOS). El par origen + equipo (con OTRO, + nombre)
  // no se puede repetir en el archivo: si está en dos o más filas, todas quedan con error y ninguna se carga.
  const claveSE = (d) => {
    const origen = origenDeFila(d);
    if (!origen || !d.tipo) return null;
    const equipo = normalizar(d.tipo) === "OTRO" ? d.nombre : buscarTipo(ctx, d.tipo)?.nombre;
    return equipo && !esDatoVacio(equipo) ? `${origen.id}|${normalizar(equipo)}` : null;
  };
  const filasDeClave = new Map();
  aProcesarSE.forEach((f) => {
    const k = claveSE(f.datos);
    if (k) filasDeClave.set(k, [...(filasDeClave.get(k) || []), f.numero]);
  });

  for (const fila of aProcesarSE) {
    const d = fila.datos;
    const errs = [];
    const { origen, nombreEquipo, requisito, forma, formaPrevia } = validarOrigenYTipo(d, errs);

    const otras = (filasDeClave.get(claveSE(d)) || []).filter((n) => n !== fila.numero);
    if (otras.length)
      errs.push(`Este equipo está más de una vez para este origen (${otras.length === 1 ? "fila" : "filas"} ${enumerar(otras)}): deje una sola fila`);
    if (forma === "MMS")
      errs.push("Este equipo se declara por marca, modelo y serie: cárguelo en la hoja MARCA_MODELO_SERIE");
    else if (formaPrevia === "MMS")
      errs.push("Este equipo ya está declarado por marca, modelo y serie en este origen: cárguelo en la hoja MARCA_MODELO_SERIE");

    const cantidad = Number(d.declarada);
    if (!/^\d+$/.test(d.declarada) || cantidad < LIMITES.cantidadMin || cantidad > LIMITES.cantidadMax)
      errs.push(`La cantidad debe ser un número entero entre ${LIMITES.cantidadMin} y ${LIMITES.cantidadMax}`);

    if (errs.length) {
      registrarError(HOJAS.se, fila, errs);
      continue;
    }

    const actuales = requisito
      ? cargados.filter((c) => perteneceAlRequisito(ctx, c, requisito))
      : unidadesExtra(cargados, ctx, origen.nombre, nombreEquipo).filter(esUnidadSoloExistencia);
    const conDatos = actuales.filter(unidadConDatos);
    if (conDatos.length) {
      registrarError(HOJAS.se, fila, ["Este equipo ya está declarado en este origen: para cambiar la cantidad, use la pestaña EQUIPOS"]);
      continue;
    }

    // Reemplaza los lugares vacíos "Pendiente de carga" por la cantidad declarada.
    const vacios = new Set(actuales);
    cargados = cargados.filter((c) => !vacios.has(c));
    const idGrupo = requisito ? requisito.id : nuevoId("extra-imp");
    for (let i = 0; i < cantidad; i++) {
      cargados.push({
        id: idGrupo,
        subId: nuevoId("imp"),
        origen: requisito ? requisito.origen : (origen.clave || origen.nombre),
        equipamiento: nombreEquipo,
        marca: MARCA_SOLO_EXISTENCIA,
        modelo: "-",
        serie: "-",
        isExtra: !requisito,
        soloExistencia: true,
        origenCarga: "IMPORTACION",
      });
    }
    registrarNuevo(HOJAS.se, fila, null);
  }

  const porHojaYFila = (a, b) => (a.hoja === b.hoja ? a.fila - b.fila : a.hoja === HOJAS.mms ? -1 : 1);
  [nuevos, errores, repetidos].forEach((lista) => lista.sort(porHojaYFila));
  return { nuevos, errores, repetidos, cambiosServicios, equiposCargados: cargados };
};

// ─── Archivo con las filas no procesadas ─────────────────────────────────────

// Del campo informado en el error ("Marca, Serie, Condición", "Origen / Tipo de equipo"…) a la columna de la hoja.
const COLUMNA_DE_CAMPO = {
  "TIPO DE ORIGEN": "tipoOrigen", ORIGEN: "origen", "TIPO DE EQUIPO": "tipo", "NOMBRE DEL EQUIPO": "nombre", MARCA: "marca",
  MODELO: "modelo", SERIE: "serie", CONDICION: "condicion", "NUMERO DE PM": "pm", "CANTIDAD DECLARADA": "declarada",
};
const columnasDelError = (error) => [...new Set((error.detalles || [])
  .flatMap((d) => String(d.campo || "").split(/[,;/]/))
  .map((campo) => COLUMNA_DE_CAMPO[normalizar(campo)])
  .filter(Boolean))];

/**
 * Excel con el formato de la plantilla que trae solo las filas que no se cargaron (con errores y repetidas, HU 7.6
 * criterio 13), con la columna MOTIVO al final y las celdas a corregir en rojo. Se corrige y se importa: la columna
 * MOTIVO se ignora.
 */
export const generarArchivoNoProcesadas = async (ctx, resultado) => {
  const { errores = [], repetidos = [] } = resultado;
  const filas = [
    ...errores.map((e) => ({ ...e, motivo: e.error, camposError: columnasDelError(e) })),
    ...repetidos.map((r) => ({ ...r, motivo: `Repetida: igual a ${/^Fila/.test(r.igualA) ? r.igualA.replace(/^Fila/, "la fila") : "un equipo ya cargado en el trámite"}`, camposError: [] })),
  ];
  const deHoja = (hoja) => filas.filter((e) => e.hoja === hoja).sort((a, b) => a.fila - b.fila)
    .map((e) => ({ ...e.datos, motivo: `Fila ${e.fila} del archivo importado: ${e.motivo}`, camposError: e.camposError }));
  return construirLibroPlantilla(ctx, { filasMMS: deHoja(HOJAS.mms), filasSE: deHoja(HOJAS.se), conErrores: true });
};
