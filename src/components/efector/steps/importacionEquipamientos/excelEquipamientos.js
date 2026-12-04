// Prototipo: importación de equipamientos desde Excel.
// Genera el Excel informativo, la plantilla precargada y el archivo de registros
// con error, y procesa el archivo que sube el Efector.
// Las reglas siguen el "Informe - Propuesta de importación de equipamientos" (secciones 4.4 a 4.8).
import { validarDatosUnidad } from "../validacionEquipamiento.js";

export const LIMITES = {
  maxBytes: 5 * 1024 * 1024,
  maxFilas: 1000,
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
const MARCA_SOLO_EXISTENCIA = "SÓLO EXISTENCIA";
const FILAS_CON_LISTAS = LIMITES.maxFilas + 1; // fila 2 a 1001

const COLOR = {
  encabezado: "FF0B4F9C",
  blanco: "FFFFFFFF",
  precarga: "FFE8EEF7",
  informativa: "FFF2F2F2",
  error: "FFC62828",
  errorFondo: "FFFDECEA",
};

// Columnas de la plantilla. "clave" es el comienzo del encabezado normalizado,
// así el archivo de errores (con la columna ERROR de más) se puede reimportar tal cual.
const COLUMNAS_MMS = [
  { key: "origen", header: "ORIGEN (*)", clave: "ORIGEN", width: 30 },
  { key: "tipo", header: "TIPO DE EQUIPO (*)", clave: "TIPO DE EQUIPO", width: 46 },
  { key: "nombre", header: "NOMBRE DEL EQUIPO\n(solo si el tipo es OTRO)", clave: "NOMBRE DEL EQUIPO", width: 28 },
  { key: "marca", header: "MARCA (*)", clave: "MARCA", width: 18 },
  { key: "modelo", header: "MODELO (*)", clave: "MODELO", width: 18 },
  { key: "serie", header: "SERIE (*)", clave: "SERIE", width: 18 },
  { key: "condicion", header: "CONDICIÓN (*)", clave: "CONDICION", width: 16 },
  { key: "pm", header: "NÚMERO DE PM\n(opcional, máx. 6)", clave: "NUMERO DE PM", width: 18 },
];

const COLUMNAS_SE = [
  { key: "origen", header: "ORIGEN (*)", clave: "ORIGEN", width: 30 },
  { key: "tipo", header: "TIPO DE EQUIPO (*)", clave: "TIPO DE EQUIPO", width: 46 },
  { key: "nombre", header: "NOMBRE DEL EQUIPO\n(solo si el tipo es OTRO)", clave: "NOMBRE DEL EQUIPO", width: 28 },
  { key: "requerida", header: "CANTIDAD REQUERIDA\n(informativa, no se importa)", clave: "CANTIDAD REQUERIDA", width: 22, opcional: true },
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
// Una unidad sin marca es un lugar vacío (por ejemplo, después de "limpiar" la fila en la carga manual).
const unidadConDatos = (u) => (u.marca ?? "").toString().trim() !== "";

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
  const blob = new Blob([buffer], {
    type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = nombreArchivo;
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
    errores: `Equipamiento - Registros con error - ${sufijo}`,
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
  reimportaciones = {},
}) => {
  const origenes = serviceNames.map((nombre) => {
    const esServicio = !!selectedServices[nombre];
    const cantidad = parseInt(infraSelection[nombre], 10);
    const detalle = origenesDetalle.find((o) => o.clave === nombre);
    return {
      id: detalle?.id || nombre,
      clave: nombre,
      nombre: detalle?.nombre || nombre,
      tipo: detalle?.tipo || (esServicio ? "SERVICIO" : "SALA, CAMA O CONSULTORIO"),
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
      vistos.set(clave, { nombre: eq.equipamiento, soloExistencia: !!eq.soloExistencia });
    }
  });
  const catalogo = [...vistos.values()].sort((a, b) => a.nombre.localeCompare(b.nombre, "es"));

  const idsRequisitos = new Set(origenes.flatMap((o) => o.requisitos.flatMap((r) => r.idsEquivalentes || [r.id])));

  return { origenes, catalogo, idsRequisitos, numeroTramite, idTramite, permiteEditar, reimportaciones };
};

const buscarOrigen = (ctx, texto) => ctx.origenes.find((o) => [o.nombre, o.clave].some((n) => normalizar(n) === normalizar(texto)));
const mismoOrigen = (ctx, a, b) => {
  const uno = buscarOrigen(ctx, a), dos = buscarOrigen(ctx, b);
  return uno && dos ? uno.id === dos.id : normalizar(a) === normalizar(b);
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

// Para la plantilla: si el equipo cargado está en el catálogo se usa su tipo; si no, OTRO + nombre.
const tipoYNombreParaPlantilla = (ctx, nombreEquipo) => {
  const tipo = buscarTipo(ctx, nombreEquipo);
  return tipo ? { tipo: tipo.nombre, nombre: "" } : { tipo: "OTRO", nombre: nombreEquipo };
};

// ─── Filas precargadas de la plantilla ───────────────────────────────────────

export const filasPrecargadas = (ctx, equiposCargados) => {
  const mms = [];
  const se = [];

  ctx.origenes.forEach((origen) => {
    origen.requisitos.forEach((req) => {
      const unidades = equiposCargados.filter((c) => perteneceAlRequisito(ctx, c, req) && unidadConDatos(c));
      if (req.soloExistencia) {
        se.push({
          origen: origen.nombre,
          tipo: req.equipamiento,
          nombre: "",
          requerida: req.cantidadRequerida,
          declarada: unidades.length || "",
          precargada: true,
        });
        return;
      }
      unidades
        .filter((u) => !esUnidadSoloExistencia(u))
        .forEach((u) => {
          mms.push({
            origen: origen.nombre,
            tipo: req.equipamiento,
            nombre: "",
            marca: u.marca || "",
            modelo: u.modelo || "",
            serie: u.serie || "",
            condicion: u.condicion ? normalizar(u.condicion) : "",
            pm: u.numeroPM || "",
            precargada: true,
          });
        });
      const pendientes = Math.max(0, req.cantidadRequerida - unidades.length);
      for (let i = 0; i < pendientes; i++) {
        mms.push({ origen: origen.nombre, tipo: req.equipamiento, nombre: "", precargada: true });
      }
    });

    // Equipos extra ya cargados en este origen
    const extras = equiposCargados.filter(
      (c) => !origen.requisitos.some((r) => perteneceAlRequisito(ctx, c, r)) && mismoOrigen(ctx, c.origen, origen.nombre) && unidadConDatos(c),
    );
    const gruposSE = new Map();
    extras.forEach((u) => {
      const { tipo, nombre } = tipoYNombreParaPlantilla(ctx, u.equipamiento);
      if (esUnidadSoloExistencia(u)) {
        const clave = normalizar(u.equipamiento);
        const grupo = gruposSE.get(clave) || { origen: origen.nombre, tipo, nombre, requerida: "-", declarada: 0, precargada: true };
        grupo.declarada += 1;
        gruposSE.set(clave, grupo);
      } else {
        mms.push({
          origen: origen.nombre,
          tipo,
          nombre,
          marca: u.marca || "",
          modelo: u.modelo || "",
          serie: u.serie || "",
          condicion: u.condicion ? normalizar(u.condicion) : "",
          pm: u.numeroPM || "",
          precargada: true,
        });
      }
    });
    se.push(...gruposSE.values());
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
    if (i === 0) celda.font = { bold: true, size: 13, color: { argb: COLOR.encabezado } };
  });
  return hoja;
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
    "Hoja ORIGENES_DEL_TRAMITE: los orígenes declarados en el paso Servicios, escritos tal como se deben usar en la plantilla.",
    "Hoja REQUISITOS_POR_ORIGEN: el equipamiento mínimo de cada origen, con su forma de carga y la cantidad requerida calculada.",
    "Hoja TIPOS_DE_EQUIPO: todos los tipos de equipo que se pueden declarar, incluso como equipo no requerido (extra).",
    "Hoja CONDICIONES: valores válidos para la columna CONDICIÓN.",
    "",
    "Forma de carga:",
    "  SÓLO EXISTENCIA: se declara solo la cantidad (hoja SOLO_EXISTENCIA de la plantilla).",
    "  MARCA/MODELO/SERIE: se declara una fila por unidad, con marca, modelo, serie, condición y número de PM opcional (hoja MARCA_MODELO_SERIE).",
  ]);

  hojaDeTabla(
    libro,
    "ORIGENES_DEL_TRAMITE",
    [
      { header: "ORIGEN", key: "origen", width: 40 },
      { header: "TIPO DE ORIGEN", key: "tipo", width: 26 },
      { header: "CANTIDAD DECLARADA EN SERVICIOS", key: "cantidad", width: 22 },
    ],
    ctx.origenes.map((o) => ({ origen: o.nombre, tipo: o.tipo, cantidad: o.cantidad })),
  );

  const reglas = { UNICO: "ÚNICO", LINEAL: "LINEAL", PROPORCIONAL: "PROPORCIONAL" };
  hojaDeTabla(
    libro,
    "REQUISITOS_POR_ORIGEN",
    [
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
        origen: o.nombre,
        tipo: r.equipamiento,
        forma: r.soloExistencia ? "SÓLO EXISTENCIA" : "MARCA/MODELO/SERIE",
        regla: reglas[r.tipoRegla] || r.tipoRegla || "ÚNICO",
        base: r.tipoRegla === "PROPORCIONAL" ? r.base : "-",
        minimo: r.cantidadMinima,
        requerida: r.errorCalculo || r.cantidadRequerida,
        infraestructura: r.infraestructuraCalculo || "-",
        cantidadBase: r.cantidadInfraestructura ?? "-",
      })),
    ),
  );

  hojaDeTabla(
    libro,
    "TIPOS_DE_EQUIPO",
    [
      { header: "TIPO DE EQUIPO", key: "tipo", width: 60 },
      { header: "FORMA DE CARGA SI SE DECLARA COMO EXTRA", key: "forma", width: 30 },
    ],
    [
      ...ctx.catalogo.map((t) => ({
        tipo: t.nombre,
        forma: t.soloExistencia ? "SÓLO EXISTENCIA" : "MARCA/MODELO/SERIE",
      })),
      { tipo: "OTRO", forma: "LA DEFINE LA HOJA EN QUE SE CARGUE" },
    ],
  );

  hojaDeTabla(libro, "CONDICIONES", [{ header: "CONDICIÓN", key: "condicion", width: 20 }], CONDICIONES.map((c) => ({ condicion: c })));

  return libro;
};

// ─── Plantilla (sección 4.5) y archivo de errores (sección 4.8) ──────────────

const INSTRUCCIONES_PLANTILLA = (ctx, esArchivoDeErrores) => [
  esArchivoDeErrores ? "REGISTROS CON ERROR - IMPORTACIÓN DE EQUIPAMIENTO" : "PLANTILLA DE IMPORTACIÓN DE EQUIPAMIENTO",
  `Trámite N° ${ctx.numeroTramite || "s/n"} - Plantilla versión 3 - Generado el ${new Date().toLocaleString("es-AR")}`,
  "",
  ...(esArchivoDeErrores
    ? [
        "Este archivo tiene solo las filas que no se pudieron importar. La columna ERROR indica el motivo.",
        "Corrija las filas y vuelva a importar este mismo archivo: la columna ERROR se ignora.",
        "",
      ]
    : []),
  "1. Complete solo las hojas MARCA_MODELO_SERIE y SOLO_EXISTENCIA. No cambie los nombres de las hojas ni de las columnas.",
  "2. Las celdas celestes vienen precargadas con lo que el trámite requiere: una fila por unidad requerida en MARCA_MODELO_SERIE y una fila por equipo en SOLO_EXISTENCIA. También se incluyen los equipos ya cargados.",
  "3. En MARCA_MODELO_SERIE se omiten las filas precargadas sin datos de unidad. Si completa marca, modelo, serie, condición, PM o nombre de OTRO, se validarán todos los campos obligatorios.",
  "4. En SOLO_EXISTENCIA, las filas sin CANTIDAD DECLARADA no se importan ni se informan como error.",
  "5. Para declarar equipos no requeridos (extra), agregue filas nuevas al final de la hoja que corresponda.",
  "6. ORIGEN, TIPO DE EQUIPO y CONDICIÓN se eligen de la lista desplegable. Si el tipo es OTRO, complete NOMBRE DEL EQUIPO: la hoja en la que lo cargue define si se declara por marca, modelo y serie o solo por cantidad.",
  "7. En MARCA_MODELO_SERIE va una fila por unidad. El número de serie identifica cada unidad y no se puede repetir dentro del trámite. Si la serie ya está cargada en el mismo origen y tipo de equipo, se actualizan sus datos.",
  `8. En SOLO_EXISTENCIA, la CANTIDAD DECLARADA (número entero entre ${LIMITES.cantidadMin} y ${LIMITES.cantidadMax}) reemplaza la cantidad cargada para ese equipo y origen.`,
  "9. La importación no elimina equipos: borrar una fila de este archivo no quita el equipo del trámite. Para eliminar, use la pestaña CARGA MANUAL. Una serie distinta se toma como una unidad nueva: para corregir una serie mal cargada, use la carga manual.",
  `10. Máximo ${LIMITES.maxFilas} filas con datos de carga entre ambas hojas y ${LIMITES.maxBytes / 1024 / 1024} MB por archivo. Guarde el archivo en formato .xlsx y súbalo desde la pestaña IMPORTAR ARCHIVO del paso Equipamientos.`,
  "11. La plantilla corresponde a este trámite. Si después de descargarla cambian los servicios, la infraestructura o los requisitos, descargue una plantilla nueva: la anterior no se podrá importar.",
  "12. Puede corregir y reimportar este mismo archivo después de su propia importación. Si hubo cambios manuales o se aplicaron cambios desde otro archivo, descargue una plantilla actualizada antes de continuar.",
  "13. GUARDAR BORRADOR conserva el último Excel seleccionado y el resultado de su importación. Seleccionar otro archivo y guardar reemplaza al anterior; los equipos se modifican al presionar IMPORTAR, no por seleccionar el archivo.",
];

const construirLibroPlantilla = async (ctx, { filasMMS, filasSE, conError = false, equiposCargados = [] }) => {
  const ExcelJS = await cargarExcelJS();
  const libro = new ExcelJS.Workbook();
  libro.creator = "ClicSalud - Prototipo";

  hojaDeTexto(libro, HOJAS.instrucciones, INSTRUCCIONES_PLANTILLA(ctx, conError));

  const columnasError = [{ key: "campo", header: "CAMPO CON ERROR", width: 28 }, { key: "error", header: "ERROR", clave: "ERROR", width: 75 }];
  const colsMMS = conError ? [...COLUMNAS_MMS, ...columnasError] : COLUMNAS_MMS;
  const colsSE = conError ? [...COLUMNAS_SE, ...columnasError] : COLUMNAS_SE;

  const hojaMMS = libro.addWorksheet(HOJAS.mms);
  const hojaSE = libro.addWorksheet(HOJAS.se);
  hojaMMS.columns = colsMMS.map(({ key, header, width }) => ({ key, header, width }));
  hojaSE.columns = colsSE.map(({ key, header, width }) => ({ key, header, width }));
  COLUMNAS_MMS.forEach(({ key }) => { hojaMMS.getColumn(key).numFmt = "@"; });
  ["origen", "tipo", "nombre"].forEach((key) => { hojaSE.getColumn(key).numFmt = "@"; });

  filasMMS.forEach((f) => {
    const fila = hojaMMS.addRow(Object.fromEntries(colsMMS.map((c) => [c.key, f[c.key] ?? ""])));
    if (f.precargada) ["origen", "tipo"].forEach((k) => pintar(fila.getCell(k), COLOR.precarga));
    if (conError) {
      fila.getCell("error").font = { color: { argb: COLOR.error } };
      pintar(fila.getCell("error"), COLOR.errorFondo);
    }
  });
  filasSE.forEach((f) => {
    const fila = hojaSE.addRow(Object.fromEntries(colsSE.map((c) => [c.key, f[c.key] ?? ""])));
    if (f.precargada) ["origen", "tipo"].forEach((k) => pintar(fila.getCell(k), COLOR.precarga));
    pintar(fila.getCell("requerida"), COLOR.informativa);
    if (conError) {
      fila.getCell("error").font = { color: { argb: COLOR.error } };
      pintar(fila.getCell("error"), COLOR.errorFondo);
    }
  });
  estilizarEncabezado(hojaMMS);
  estilizarEncabezado(hojaSE);
  if (conError) {
    pintar(hojaMMS.getRow(1).getCell("error"), COLOR.error);
    pintar(hojaSE.getRow(1).getCell("error"), COLOR.error);
  }

  // Hoja LISTAS: alimenta las listas desplegables
  const hojaListas = libro.addWorksheet(HOJAS.listas);
  hojaListas.columns = [
    { header: "ORÍGENES DEL TRÁMITE", key: "origen", width: 40 },
    { header: "TIPOS DE EQUIPO", key: "tipo", width: 60 },
    { header: "CONDICIONES", key: "condicion", width: 16 },
  ];
  const tipos = [...ctx.catalogo.map((t) => t.nombre), "OTRO"];
  const largo = Math.max(ctx.origenes.length, tipos.length, CONDICIONES.length);
  for (let i = 0; i < largo; i++) {
    hojaListas.addRow({
      origen: ctx.origenes[i]?.nombre ?? null,
      tipo: tipos[i] ?? null,
      condicion: CONDICIONES[i] ?? null,
    });
  }
  estilizarEncabezado(hojaListas);
  await hojaListas.protect("", { selectLockedCells: true, selectUnlockedCells: true });

  const rangoLista = (col, cantidad) => `'${HOJAS.listas}'!$${col}$2:$${col}$${Math.max(2, cantidad + 1)}`;
  const listaOrigenes = rangoLista("A", ctx.origenes.length);
  const listaTipos = rangoLista("B", tipos.length);
  const listaCondiciones = rangoLista("C", CONDICIONES.length);

  const validacionLista = (formula, error) => ({
    type: "list",
    allowBlank: true,
    formulae: [formula],
    showErrorMessage: true,
    errorStyle: "stop",
    errorTitle: "Valor no válido",
    error,
  });

  for (let r = 2; r <= FILAS_CON_LISTAS; r++) {
    hojaMMS.getCell(r, 1).dataValidation = validacionLista(listaOrigenes, "Elija un origen de la lista.");
    hojaMMS.getCell(r, 2).dataValidation = validacionLista(listaTipos, "Elija un tipo de equipo de la lista u OTRO.");
    hojaMMS.getCell(r, 7).dataValidation = validacionLista(listaCondiciones, "La condición debe ser PROPIO o TERCERIZADO.");
    hojaMMS.getCell(r, 8).dataValidation = {
      type: "textLength",
      operator: "lessThanOrEqual",
      allowBlank: true,
      formulae: [LIMITES.pmMax],
      showErrorMessage: true,
      errorTitle: "Valor no válido",
      error: `Máximo ${LIMITES.pmMax} caracteres alfanuméricos.`,
    };
    hojaSE.getCell(r, 1).dataValidation = validacionLista(listaOrigenes, "Elija un origen de la lista.");
    hojaSE.getCell(r, 2).dataValidation = validacionLista(listaTipos, "Elija un tipo de equipo de la lista u OTRO.");
    hojaSE.getCell(r, 5).dataValidation = {
      type: "whole",
      operator: "between",
      allowBlank: true,
      formulae: [LIMITES.cantidadMin, LIMITES.cantidadMax],
      showErrorMessage: true,
      errorTitle: "Valor no válido",
      error: `Ingrese un número entero entre ${LIMITES.cantidadMin} y ${LIMITES.cantidadMax}.`,
    };
  }

  // Hoja CONTROL (oculta): identifica la plantilla
  const control = libro.addWorksheet(HOJAS.control);
  control.addRow(["PLANTILLA_EQUIPAMIENTO"]);
  control.addRow(["VERSION", 3]);
  control.addRow(["TRAMITE", ctx.numeroTramite || ""]);
  control.addRow(["TRAMITE_ID", ctx.idTramite || ctx.numeroTramite || ""]);
  control.addRow(["GENERADO", new Date().toISOString()]);
  control.addRow(["SERVICIOS", revisionServicios(ctx)]);
  control.addRow(["INVENTARIO", revisionInventario(equiposCargados)]);
  control.state = "hidden";

  libro.views = [{ activeTab: 1 }];
  return libro;
};

export const generarPlantilla = async (ctx, equiposCargados) => {
  const { mms, se } = filasPrecargadas(ctx, equiposCargados);
  return construirLibroPlantilla(ctx, { filasMMS: mms, filasSE: se, equiposCargados });
};

export const generarArchivoErrores = async (ctx, errores, equiposCargados = []) =>
  construirLibroPlantilla(ctx, {
    filasMMS: errores.filter((e) => e.hoja === HOJAS.mms).map((e) => ({ ...e.datos, campo: e.campo, error: e.error })),
    filasSE: errores.filter((e) => e.hoja === HOJAS.se).map((e) => ({ ...e.datos, campo: e.campo, error: e.error })),
    conError: true,
    equiposCargados,
  });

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
  A2: "Solo se aceptan archivos con extensión .xlsx",
  A3: `El archivo supera el tamaño máximo permitido (${LIMITES.maxBytes / 1024 / 1024} MB)`,
  A4: "El archivo no respeta el formato de la plantilla. Descargue la plantilla nuevamente",
  A5: "El archivo no tiene registros para importar",
  A6: `El archivo supera el máximo de ${LIMITES.maxFilas} registros por importación`,
};

// ─── Procesamiento (secciones 4.6 y 4.7) ─────────────────────────────────────

/**
 * Procesa el archivo y devuelve:
 *  - { errorArchivo } si el archivo no se puede importar (no se importa nada), o
 *  - { importados, omitidos, errores, equiposCargados } con el nuevo estado del paso.
 */
export const procesarArchivo = async (archivo, ctx, equiposActuales) => {
  if (ctx.permiteEditar === false) return { errorArchivo: "Este trámite está en modo lectura. No se permite importar equipamiento." };
  if (!archivo.name.toLowerCase().endsWith(".xlsx")) return { errorArchivo: MENSAJES_ARCHIVO.A2 };
  if (archivo.size > LIMITES.maxBytes) return { errorArchivo: MENSAJES_ARCHIVO.A3 };

  const ExcelJS = await cargarExcelJS();
  const libro = new ExcelJS.Workbook();
  try {
    await libro.xlsx.load(await archivo.arrayBuffer());
  } catch {
    return { errorArchivo: MENSAJES_ARCHIVO.A4 };
  }

  const hojaMMS = buscarHoja(libro, HOJAS.mms);
  const hojaSE = buscarHoja(libro, HOJAS.se);
  const mapaMMS = hojaMMS && mapearColumnas(hojaMMS, COLUMNAS_MMS);
  const mapaSE = hojaSE && mapearColumnas(hojaSE, COLUMNAS_SE);
  if (!mapaMMS || !mapaSE) return { errorArchivo: MENSAJES_ARCHIVO.A4 };

  const control = buscarHoja(libro, HOJAS.control);
  if (!control) return { errorArchivo: MENSAJES_ARCHIVO.A4 };
  const metadata = new Map();
  control.eachRow((row) => metadata.set(normalizar(valorCelda(row.getCell(1))), valorCelda(row.getCell(2))));
  if (String(metadata.get("VERSION")) !== "3") return { errorArchivo: "La versión de la plantilla no es compatible. Descargue una plantilla nueva." };
  if (normalizar(metadata.get("TRAMITE_ID")) !== normalizar(ctx.idTramite || ctx.numeroTramite || ""))
    return { errorArchivo: "La plantilla corresponde a otro trámite. Descargue la plantilla de este trámite." };
  if (normalizar(metadata.get("TRAMITE")) !== normalizar(ctx.numeroTramite || ""))
    return { errorArchivo: "La plantilla corresponde a otro trámite. Descargue la plantilla de este trámite." };
  if (metadata.get("SERVICIOS") !== revisionServicios(ctx))
    return { errorArchivo: "Los servicios, las cantidades o los requisitos cambiaron desde la descarga. Descargue una plantilla nueva." };
  const clavePlantilla = huella(JSON.stringify([metadata.get("TRAMITE_ID"), metadata.get("GENERADO"), metadata.get("SERVICIOS"), metadata.get("INVENTARIO")]));
  const revisionActual = revisionInventario(equiposActuales);
  // Se admite corregir/reimportar el mismo archivo después de su propia carga.
  // Una edición manual o una importación de otro archivo cambia la huella y
  // vuelve a exigir una plantilla actualizada: no se pisa esa modificación.
  if (metadata.get("INVENTARIO") !== revisionActual && ctx.reimportaciones?.[clavePlantilla] !== revisionActual)
    return { errorArchivo: "El equipamiento del trámite cambió desde la descarga o desde la última importación de este archivo. No se revisaron ni aplicaron sus filas. Descargue una plantilla actualizada y copie allí las filas que desea agregar o corregir." };

  const filasMMS = leerFilas(hojaMMS, mapaMMS);
  const filasSE = leerFilas(hojaSE, mapaSE);

  const tieneAlgo = (d) => Object.entries(d).some(([k, v]) => k !== "error" && v !== "");
  const completaMMS = (d) => ["marca", "modelo", "serie", "condicion", "pm", "nombre"].some((k) => !!d[k]);
  const completaSE = (d) => !!d.declarada || !!d.nombre;

  const aProcesarMMS = filasMMS.filter((f) => completaMMS(f.datos));
  const aProcesarSE = filasSE.filter((f) => completaSE(f.datos));
  const pendientesOmitidos =
    filasMMS.filter((f) => !completaMMS(f.datos) && tieneAlgo(f.datos)).length +
    filasSE.filter((f) => !completaSE(f.datos) && tieneAlgo(f.datos)).length;

  const totalCompletas = aProcesarMMS.length + aProcesarSE.length;
  if (totalCompletas === 0 && pendientesOmitidos === 0) return { errorArchivo: MENSAJES_ARCHIVO.A5 };
  if (totalCompletas > LIMITES.maxFilas) return { errorArchivo: MENSAJES_ARCHIVO.A6 };

  let cargados = equiposActuales.map((c) => ({ ...c }));
  const errores = [];
  let nuevos = 0, actualizados = 0, sinCambios = 0;

  // Validaciones comunes de origen y tipo (F1 a F5)
  const validarOrigenYTipo = (d, errs) => {
    let origen = null;
    if (!d.origen) errs.push("Falta el origen");
    else {
      origen = buscarOrigen(ctx, d.origen);
      if (!origen) errs.push("El origen no corresponde a los declarados en el paso Servicios");
    }
    let tipo = null;
    const esOtro = normalizar(d.tipo) === "OTRO";
    if (!d.tipo) errs.push("Falta el tipo de equipo");
    else if (!esOtro) {
      tipo = buscarTipo(ctx, d.tipo);
      if (!tipo) errs.push("El tipo de equipo no existe en el listado");
    }
    if (esOtro && !d.nombre) errs.push("Falta el nombre del equipo (tipo OTRO)");

    const nombreEquipo = esOtro ? d.nombre.toUpperCase() : tipo?.nombre;
    const requisito = origen && nombreEquipo ? buscarRequisito(origen, nombreEquipo, cargados) : null;
    // Forma de carga: la del ABM si es requerido; si no, la del listado; con OTRO la define la hoja.
    let forma = null;
    if (requisito) forma = requisito.soloExistencia ? "SE" : "MMS";
    else if (tipo) forma = tipo.soloExistencia ? "SE" : "MMS";
    return { origen, esOtro, nombreEquipo: requisito?.equipamiento ?? nombreEquipo, requisito, forma };
  };

  const registrarError = (hoja, fila, errs) => {
    const d = fila.datos;
    const camposDelError = (motivo) => {
      if (motivo.startsWith("Falta completar:")) return motivo.slice("Falta completar:".length).trim();
      if (/serie/i.test(motivo)) return "Serie";
      if (/condici/i.test(motivo)) return "Condición";
      if (/PM/.test(motivo)) return "Número de PM";
      if (/^Este equipo se declara/i.test(motivo)) return "Tipo de equipo / Hoja";
      if (/equipo está repetido/i.test(motivo)) return "Origen / Tipo de equipo";
      if (/cantidad/i.test(motivo)) return "Cantidad declarada";
      if (/nombre del equipo/i.test(motivo)) return "Nombre del equipo";
      if (/tipo de equipo|se declara|hoja/i.test(motivo)) return "Tipo de equipo / Hoja";
      if (/origen/i.test(motivo)) return "Origen";
      return "Registro";
    };
    errores.push({
      hoja,
      fila: fila.numero,
      origen: d.origen || "-",
      tipo: normalizar(d.tipo) === "OTRO" && d.nombre ? `OTRO: ${d.nombre}` : d.tipo || "-",
      serie: hoja === HOJAS.mms ? d.serie || "-" : "-",
      error: errs.join(" · "),
      campo: [...new Set(errs.map(camposDelError))].join("; "),
      detalles: errs.map((motivo) => ({ campo: camposDelError(motivo), motivo })),
      datos: d,
    });
  };

  // ── Hoja MARCA_MODELO_SERIE: la clave es el número de serie ──
  const seriesEnArchivo = new Map();
  for (const fila of aProcesarMMS) {
    const serie = normalizar(fila.datos.serie);
    if (serie && serie !== "-") seriesEnArchivo.set(serie, [...(seriesEnArchivo.get(serie) || []), fila.numero]);
  }
  for (const fila of aProcesarMMS) {
    const d = fila.datos;
    const errs = [];
    const { origen, nombreEquipo, requisito, forma } = validarOrigenYTipo(d, errs);

    if (forma === "SE") errs.push("Este equipo se declara solo por cantidad: cárguelo en la hoja SOLO_EXISTENCIA");

    errs.push(...validarDatosUnidad(d));

    let existente = null;
    if (d.serie) {
      const serieN = normalizar(d.serie);
      const filasRepetidas = seriesEnArchivo.get(serieN) || [];
      if (filasRepetidas.length > 1)
        errs.push(`La serie ${d.serie} está repetida dentro de la hoja ${HOJAS.mms}, filas ${filasRepetidas.join(", ")}. Cada unidad debe tener una serie distinta.`);
      const coincidencias = cargados.filter((c) => !esUnidadSoloExistencia(c) && c.serie && normalizar(c.serie) === serieN);
      existente = coincidencias[0];
      if (coincidencias.length > 1) errs.push(`La serie ${d.serie} ya está duplicada en el trámite. Corrija las unidades en CARGA MANUAL antes de actualizarla por Excel.`);
      const mismoEquipo =
        existente &&
        origen &&
        nombreEquipo &&
        mismoOrigen(ctx, existente.origen, origen.nombre) &&
        normalizar(existente.equipamiento) === normalizar(nombreEquipo);
      if (existente && origen && nombreEquipo && !mismoEquipo) errs.push(`La serie ${d.serie} ya pertenece a ${existente.equipamiento} en ${existente.origen}. No puede usarse para ${nombreEquipo} en ${origen.nombre}.`);
    }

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

    if (existente) {
      // Serie existente en el mismo origen y tipo: actualiza (decisión D3) u omite si no cambió.
      const esIgual = ["marca", "modelo", "condicion", "numeroPM"].every(
        (k) => normalizar(existente[k]) === normalizar(datosUnidad[k]),
      );
      if (esIgual) {
        sinCambios++;
        continue;
      }
      cargados = cargados.map((c) => (c === existente ? { ...c, ...datosUnidad, origenCarga: "IMPORTACION" } : c));
      actualizados++;
      continue;
    }

    const lugarVacio = requisito
      ? cargados.find((c) => perteneceAlRequisito(ctx, c, requisito) && !esUnidadSoloExistencia(c) && !unidadConDatos(c))
      : null;

    if (lugarVacio) {
      // Ocupa la primera unidad "Pendiente de carga" que quedó vacía
      cargados = cargados.map((c) => (c === lugarVacio ? { ...c, ...datosUnidad, origenCarga: "IMPORTACION" } : c));
    } else if (requisito) {
      const cargadasDelRequisito = cargados.filter((c) => perteneceAlRequisito(ctx, c, requisito) && unidadConDatos(c)).length;
      const hayPendientes = cargadasDelRequisito < requisito.cantidadRequerida;
      cargados.push({
        id: requisito.id,
        subId: nuevoId("imp"),
        origen: requisito.origen,
        equipamiento: requisito.equipamiento,
        ...datosUnidad,
        isExtra: !hayPendientes, // sin pendientes: unidad extra del mismo equipo
        soloExistencia: false,
        origenCarga: "IMPORTACION",
      });
    } else {
      const grupo = unidadesExtra(cargados, ctx, origen.nombre, nombreEquipo);
      cargados.push({
        id: grupo[0]?.id ?? nuevoId("extra-imp"),
        subId: nuevoId("imp"),
        origen: origen.clave || origen.nombre,
        equipamiento: nombreEquipo,
        ...datosUnidad,
        isExtra: true,
        soloExistencia: false,
        origenCarga: "IMPORTACION",
      });
    }
    nuevos++;
  }

  // ── Hoja SOLO_EXISTENCIA: la clave es origen + equipo; la cantidad se reemplaza (D4) ──
  const equiposEnArchivo = new Map();
  for (const fila of aProcesarSE) {
    const d = fila.datos;
    const errs = [];
    const { origen, nombreEquipo, requisito, forma } = validarOrigenYTipo(d, errs);

    if (forma === "MMS")
      errs.push("Este equipo se declara por marca, modelo y serie: cárguelo en la hoja MARCA_MODELO_SERIE");

    const cantidad = Number(d.declarada);
    if (!/^\d+$/.test(d.declarada) || cantidad < LIMITES.cantidadMin || cantidad > LIMITES.cantidadMax)
      errs.push(`La cantidad debe ser un número entero entre ${LIMITES.cantidadMin} y ${LIMITES.cantidadMax}`);

    if (origen && nombreEquipo) {
      const clave = `${normalizar(origen.nombre)}|${normalizar(nombreEquipo)}`;
      if (equiposEnArchivo.has(clave)) errs.push(`El equipo está repetido para el mismo origen (fila ${equiposEnArchivo.get(clave)})`);
      else equiposEnArchivo.set(clave, fila.numero);
    }

    if (errs.length) {
      registrarError(HOJAS.se, fila, errs);
      continue;
    }

    const actuales = requisito
      ? cargados.filter((c) => perteneceAlRequisito(ctx, c, requisito))
      : unidadesExtra(cargados, ctx, origen.nombre, nombreEquipo).filter(esUnidadSoloExistencia);

    if (actuales.filter(unidadConDatos).length === cantidad && actuales.every(unidadConDatos)) {
      sinCambios++;
      continue;
    }

    const idGrupo = requisito ? requisito.id : actuales[0]?.id ?? nuevoId("extra-imp");
    cargados = cargados.filter((c) => !actuales.includes(c));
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
    if (actuales.some(unidadConDatos)) actualizados++;
    else nuevos++;
  }

  errores.sort((a, b) => (a.hoja === b.hoja ? a.fila - b.fila : a.hoja === HOJAS.mms ? -1 : 1));
  return { nuevos, actualizados, sinCambios, pendientesOmitidos,
    importados: nuevos + actualizados, omitidos: sinCambios + pendientesOmitidos,
    controlReimportacion: { clave: clavePlantilla, revision: revisionInventario(cargados) },
    errores, equiposCargados: cargados };
};
