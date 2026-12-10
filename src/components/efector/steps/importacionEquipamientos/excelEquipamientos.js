// Prototipo: importación de equipamientos desde Excel.
// Genera el Excel informativo, la plantilla precargada y la copia del archivo importado
// con motivos, y procesa el archivo que sube el Efector.
// Las reglas siguen el "Informe - Propuesta de importación de equipamientos" (secciones 4.4 a 4.8).
import { validarDatosUnidad, camposRequeridos, describirRequeridos, unidadTieneDatos, mismosDatosDeUnidad, esDatoVacio } from "../validacionEquipamiento.js";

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
const FILAS_CON_LISTAS = LIMITES.maxFilas + 1; // fila 2 a 1001

const COLOR = {
  encabezado: "FF0B4F9C",
  blanco: "FFFFFFFF",
  precarga: "FFE8EEF7",
  informativa: "FFF2F2F2",
  error: "FFC62828",
  errorFondo: "FFFDECEA",
  // Archivo de filas no procesadas: celdas a corregir y filas repetidas
  errorCelda: "FFFFCDD2",
  repetido: "FF6A1B9A",
  repetidoFondo: "FFF3E5F5",
};

// Columnas de la plantilla. "clave" es el comienzo del encabezado normalizado,
// así el archivo de filas no procesadas (con la columna MOTIVO de más) se puede reimportar tal cual.
const COLUMNAS_MMS = [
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
  // Columna oculta: identifica los equipos ya cargados que trae la plantilla.
  { key: "id", header: "ID (NO MODIFICAR)", clave: "ID (NO MODIFICAR)", width: 14, opcional: true },
];

const COLUMNAS_SE = [
  { key: "origen", header: "ORIGEN (*)", clave: "ORIGEN", width: 30 },
  { key: "tipo", header: "TIPO DE EQUIPO (*)", clave: "TIPO DE EQUIPO", width: 46 },
  { key: "nombre", header: "NOMBRE DEL EQUIPO\n(solo si el tipo es OTRO)", clave: "NOMBRE DEL EQUIPO", width: 28 },
  { key: "requerida", header: "CANTIDAD REQUERIDA\n(informativa, no se importa)", clave: "CANTIDAD REQUERIDA", width: 22, opcional: true },
  { key: "declarada", header: "CANTIDAD DECLARADA (*)", clave: "CANTIDAD DECLARADA", width: 22 },
  // Columna oculta: identifica la fila, para que editar su cantidad cambie esas mismas unidades.
  { key: "id", header: "ID (NO MODIFICAR)", clave: "ID (NO MODIFICAR)", width: 14, opcional: true },
];

// SOLO_EXISTENCIA: clave de la fila precargada que reúne las unidades sin clave de fila
// (cargadas a mano o importadas antes de que las filas tuvieran clave). Lleva el origen y el equipo.
const CLAVE_SIN_FILA = "SIN-CLAVE";
const claveSinFila = (origenNombre, equipo) => `${CLAVE_SIN_FILA}::${normalizar(origenNombre)}|${normalizar(equipo)}`;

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

// Identifica una unidad cargada para la columna oculta ID de la plantilla. La carga manual la reconoce
// por el par (id, subId); el subId puede repetirse entre equipos y algunas unidades no lo tienen:
// en ese caso se usa una huella con sus datos.
const claveUnidad = (u) => {
  if (u?.subId !== undefined && u?.subId !== null && u?.subId !== "") return `${u.id}::${u.subId}`;
  return `datos::${[u?.origen, u?.equipamiento, u?.marca, u?.modelo, u?.serie, u?.condicion, u?.numeroPM].map(normalizar).join("|")}`;
};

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
    noProcesados: `Equipamiento - Filas no procesadas - ${sufijo}`,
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

  return { origenes, catalogo, idsRequisitos, numeroTramite, idTramite, permiteEditar };
};

const buscarOrigen = (ctx, texto) => ctx.origenes.find((o) => [o.nombre, o.clave].some((n) => normalizar(n) === normalizar(texto)));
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
        se.push(...filasSEDelEquipo(origen.nombre, req.equipamiento, "", req.cantidadRequerida, req.equipamiento, unidades));
        return;
      }
      const requeridos = camposRequeridos(req);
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
            id: claveUnidad(u),
            requeridos,
            precargada: true,
          });
        });
      const pendientes = Math.max(0, req.cantidadRequerida - unidades.length);
      for (let i = 0; i < pendientes; i++) {
        mms.push({ origen: origen.nombre, tipo: req.equipamiento, nombre: "", requeridos, precargada: true });
      }
    });

    // Equipos extra ya cargados en este origen
    const extras = equiposCargados.filter(
      (c) => !origen.requisitos.some((r) => perteneceAlRequisito(ctx, c, r)) && mismoOrigen(ctx, c.origen, origen.nombre) && unidadConDatos(c),
    );
    const extrasSE = new Map(); // equipo → unidades
    extras.forEach((u) => {
      const { tipo, nombre } = tipoYNombreParaPlantilla(ctx, u.equipamiento);
      if (esUnidadSoloExistencia(u)) {
        const clave = normalizar(u.equipamiento);
        extrasSE.set(clave, [...(extrasSE.get(clave) || []), u]);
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
          id: claveUnidad(u),
          requeridos: camposRequeridos(buscarTipo(ctx, u.equipamiento)), // si el listado lo da por existencia: los tres
          precargada: true,
        });
      }
    });
    extrasSE.forEach((unidades) => {
      const { tipo, nombre } = tipoYNombreParaPlantilla(ctx, unidades[0].equipamiento);
      se.push(...filasSEDelEquipo(origen.nombre, tipo, nombre, "-", unidades[0].equipamiento, unidades));
    });
  });

  return { mms, se };
};

// Filas de SOLO_EXISTENCIA de un equipo en un origen: una por cada fila del Excel con la que se importaron
// unidades (su clave) y otra con las unidades sin clave (cargadas a mano o importadas antes). Así, editar la
// cantidad de una fila cambia solo esas unidades, y una fila nueva se suma a lo que ya hay.
const filasSEDelEquipo = (origenNombre, tipo, nombre, requerida, equipo, unidades) => {
  const porClave = new Map([["", 0]]);
  unidades.forEach((u) => { const k = u.claveFila || ""; porClave.set(k, (porClave.get(k) || 0) + 1); });
  if (porClave.size > 1 && !porClave.get("")) porClave.delete("");
  return [...porClave.entries()].map(([clave, cantidad], i) => ({
    origen: origenNombre,
    tipo,
    nombre,
    requerida: i === 0 ? requerida : "",
    declarada: cantidad || "",
    // Sin unidades: la fila recibe una clave nueva, como cualquier fila vacía de la plantilla.
    id: clave || (cantidad ? claveSinFila(origenNombre, equipo) : ""),
    precargada: true,
  }));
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

// Guía paso a paso. Va en la hoja INSTRUCCIONES del informativo, de la plantilla y del archivo de filas no procesadas.
const guiaPasoAPaso = () => [
  "GUÍA PASO A PASO PARA IMPORTAR EQUIPAMIENTOS",
  "El Excel es opcional: puede cargar los equipos en CARGA MANUAL, por Excel o combinar las dos formas. Lo que importe se ve después en CARGA MANUAL.",
  "1. REVISE SERVICIOS",
  "• En el paso Servicios, declare los servicios, camas y salas reales del establecimiento y presione REVISAR DATOS. De eso depende qué equipamiento se pide en cada origen.",
  "2. DESCARGUE LA PLANTILLA",
  "• En el paso Equipamientos, pestaña IMPORTAR ARCHIVO, presione DESCARGAR PLANTILLA. Trae una fila por cada equipo requerido y los equipos que ya cargó.",
  "• Si quiere ver qué se pide en cada origen y qué datos son obligatorios, presione DESCARGAR EXCEL INFORMATIVO (es solo de consulta).",
  "• Si después cambia Servicios, conviene descargar una plantilla nueva. Si importa una plantilla anterior, el sistema le avisa qué servicios se agregaron o se quitaron.",
  "3. ABRA EL ARCHIVO EN EXCEL",
  "• Abra el archivo descargado. Si aparece la barra amarilla VISTA PROTEGIDA, presione HABILITAR EDICIÓN.",
  "• Complete solo las hojas MARCA_MODELO_SERIE y SOLO_EXISTENCIA (pestañas de abajo). No cambie los nombres de las hojas ni de las columnas, y no modifique las hojas LISTAS y CONTROL.",
  "4. COMPLETE LOS EQUIPOS POR UNIDAD (HOJA MARCA_MODELO_SERIE)",
  "• Use una fila por cada equipo físico. Puede completar las filas que vienen precargadas o agregar filas nuevas en cualquier lugar de la hoja.",
  "• ORIGEN y TIPO DE EQUIPO: haga clic en la celda, presione la flecha que aparece a la derecha y elija de la lista.",
  "• DATOS OBLIGATORIOS: al elegir el origen y el tipo de equipo, esta columna muestra qué datos pide ese equipo entre MARCA, MODELO y SERIE (por ejemplo, \"MARCA Y MODELO\"). Es solo informativa: no la complete. Lo que pide cada equipo también está en la hoja LISTAS.",
  "• MARCA, MODELO y SERIE: escriba los datos reales del equipo. Las columnas con (**) son obligatorias según el equipo, como indica DATOS OBLIGATORIOS; en las filas que trae la plantilla, la celda gris es un dato que no se pide.",
  "• La CONDICIÓN siempre es obligatoria y el NÚMERO DE PM siempre es opcional, para todos los equipos.",
  "• CONDICIÓN: elija PROPIO o TERCERIZADO de la lista. Es obligatoria.",
  `• NÚMERO DE PM: es opcional. Si lo completa, use hasta ${LIMITES.pmMax} letras o números, sin guiones ni espacios.`,
  "• Si el equipo no está en la lista, elija OTRO en TIPO DE EQUIPO y escriba su nombre en NOMBRE DEL EQUIPO.",
  "• Los equipos que el origen exige (los que trae la plantilla) van en la hoja que corresponde según el trámite. Si el origen NO exige el equipo (equipo extra u OTRO), usted elige: por unidad en esta hoja, con marca, modelo y serie, o por cantidad en SOLO_EXISTENCIA. DATOS OBLIGATORIOS indica la forma sugerida. En cada origen, un mismo equipo extra va en una sola de las dos hojas.",
  "• Si no tiene un dato, deje la celda vacía: no escriba un guion.",
  "• Ejemplo: GUARDIA | CARDIODESFIBRILADOR | (vacío) | MINDRAY | BENEHEART D3 | SN-20481 | PROPIO | PM123",
  "• Cada fila es un equipo. Si modifica la fila de un equipo ya cargado (las que la plantilla trae completas, o las que usted completó e importó antes), al importar se ACTUALIZA ese equipo. Si completa una fila vacía o agrega una fila, se carga como equipo NUEVO.",
  "• Para corregir un equipo, edite su fila; no la copie a otra fila. Si le cambia el origen o el tipo de equipo, se toma como otro equipo: se carga como nuevo y el anterior no se borra (para eliminarlo, use CARGA MANUAL).",
  "5. COMPLETE LOS EQUIPOS POR CANTIDAD (HOJA SOLO_EXISTENCIA)",
  `• Use una fila por origen y tipo de equipo. En CANTIDAD DECLARADA escriba cuántos tiene: un número entero de ${LIMITES.cantidadMin} a ${LIMITES.cantidadMax}. CANTIDAD REQUERIDA es solo informativa.`,
  "• Si escribe el mismo equipo del mismo origen en varias filas, se suman sus cantidades. Por ejemplo: HEMODIÁLISIS | OXÍMETRO DE PULSO con 12 en una fila y 8 en otra se importan como 20.",
  "• Cada fila es una cantidad. Si agrega una fila, su cantidad se SUMA a la que ya tiene el trámite: con una fila de 5 y otra nueva de 20, quedan 25. Si modifica la cantidad de una fila ya cargada (las que la plantilla trae completas, o las que usted completó e importó antes), esa fila pasa a la cantidad nueva: si cambia 5 por 20, quedan 20.",
  "• Para corregir una cantidad, edite su fila; no la copie a otra fila (se sumaría). Borrar una fila del Excel no quita equipos del trámite: para bajar la cantidad, escriba la nueva o use CARGA MANUAL.",
  "• Ejemplo: GUARDIA | CARRO DE PARO COMPLETO | (vacío) | 1 | 2",
  "6. GUARDE EL ARCHIVO",
  `• Presione Archivo > Guardar. Si Excel pregunta el formato, mantenga Libro de Excel (.xlsx); no lo guarde como .xls ni .csv. Máximo ${LIMITES.maxBytes / 1024 / 1024} MB y ${LIMITES.maxFilas} filas con datos.`,
  "7. IMPORTE EL ARCHIVO",
  "• En la pestaña IMPORTAR ARCHIVO presione SELECCIONAR ARCHIVO, elija el archivo y presione IMPORTAR.",
  "• Los recuadros muestran cuántas filas se cargaron como equipos nuevos, cuántas actualizaron un equipo que ya estaba, cuántas no tenían cambios, cuántas tienen errores y cuántas están repetidas. Las filas vacías no se cuentan.",
  "• El panel ORÍGENES muestra qué cambió en cada origen con la importación y si quedó COMPLETO o INCOMPLETO.",
  "• Puede volver a importar el mismo archivo después de corregirlo o completarlo: las filas que ya se cargaron se reconocen. Si no las tocó quedan sin cambios, y si las editó se actualiza ese mismo equipo (ver paso 4).",
  "• Si se equivocó de archivo, en la lista ARCHIVOS IMPORTADOS presione BORRAR en ese archivo: se borran los equipos que se cargaron con él. Los equipos que ya estaban cargados y el archivo modificó no vuelven a sus datos anteriores.",
  "8. SI HAY FILAS QUE NO SE CARGARON",
  "• Con error: la fila tiene datos pero no cumple una regla. Por ejemplo: falta la marca o la condición, la condición no es PROPIO ni TERCERIZADO, el PM tiene un guion, o el origen ya no está declarado en Servicios.",
  "• Repetida: la fila tiene exactamente los mismos datos (origen, tipo, marca, modelo, serie, condición y PM) que un equipo ya cargado o que otra fila del archivo. Si cambia al menos un dato, se carga como otro equipo.",
  "• Presione DESCARGAR FILAS NO PROCESADAS: obtiene un Excel con el mismo formato que contiene solo esas filas, con la columna MOTIVO al final y las celdas a corregir en rojo.",
  "• Corrija cada fila según su MOTIVO. Si una fila repetida es otro equipo, corrija el dato que lo distingue; si es el mismo equipo, bórrela. Guarde el archivo e impórtelo como en el paso 7: la columna MOTIVO se ignora.",
  "• Lo que ya se cargó no se pierde: la importación nunca elimina equipos. Para eliminar un equipo, use CARGA MANUAL.",
  "• Si aparece un aviso en rojo y no se procesó ninguna fila (el archivo no es la plantilla, es de otro trámite o no trae registros nuevos), lea el aviso y, si corresponde, descargue una plantilla nueva.",
  "9. CUÁNDO PUEDE CONTINUAR",
  "• SIGUIENTE se habilita cuando todos los orígenes figuran COMPLETO. Las filas que no se cargaron no bloquean el avance por sí mismas: lo que cuenta es lo que falta cargar.",
];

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
    "  Si el origen exige el equipo, la forma de carga es la de REQUISITOS_POR_ORIGEN. Si no lo exige (extra u OTRO), usted la elige; TIPOS_DE_EQUIPO muestra la sugerida.",
    "",
    ...guiaPasoAPaso(),
  ]);

  hojaDeTabla(
    libro,
    "ORIGENES_DEL_TRAMITE",
    [
      { header: "ORIGEN", key: "origen", width: 40 },
      { header: "TIPO DE ORIGEN", key: "tipo", width: 26 },
      { header: "CANTIDAD DECLARADA EN SERVICIOS", key: "cantidad", width: 22 },
    ],
    ctx.origenes.map((o) => ({ origen: mayusculas(o.nombre), tipo: mayusculas(o.tipo), cantidad: o.cantidad })),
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
        origen: mayusculas(o.nombre),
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
      { header: "FORMA DE CARGA SI EL ORIGEN NO LO EXIGE (EXTRA)", key: "forma", width: 62 },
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

const INSTRUCCIONES_PLANTILLA = (ctx, noProcesados) => [
  noProcesados ? "FILAS NO PROCESADAS - IMPORTACIÓN DE EQUIPAMIENTO" : "PLANTILLA DE IMPORTACIÓN DE EQUIPAMIENTO",
  `Trámite N° ${ctx.numeroTramite || "s/n"} - Plantilla versión 3 - Generado el ${new Date().toLocaleString("es-AR")}`,
  "",
  ...(noProcesados
    ? [
        "Este archivo tiene solo las filas que no se cargaron en la última importación. La columna MOTIVO indica qué corregir y las celdas a corregir están en rojo.",
        "Corrija las filas, guarde el archivo e impórtelo de nuevo (paso 7 de la guía). La columna MOTIVO se ignora al importar.",
        "",
      ]
    : []),
  ...guiaPasoAPaso(),
];

const COLUMNA_MOTIVO = { key: "motivo", header: "MOTIVO", width: 80 };

const construirLibroPlantilla = async (ctx, { filasMMS, filasSE, noProcesados = false }) => {
  const ExcelJS = await cargarExcelJS();
  const libro = new ExcelJS.Workbook();
  libro.creator = "ClicSalud - Prototipo";

  hojaDeTexto(libro, HOJAS.instrucciones, INSTRUCCIONES_PLANTILLA(ctx, noProcesados));

  // En el archivo de filas no procesadas, MOTIVO va como última columna.
  const colsMMS = noProcesados ? [...COLUMNAS_MMS, COLUMNA_MOTIVO] : COLUMNAS_MMS;
  const colsSE = noProcesados ? [...COLUMNAS_SE, COLUMNA_MOTIVO] : COLUMNAS_SE;
  const hojaMMS = libro.addWorksheet(HOJAS.mms);
  const hojaSE = libro.addWorksheet(HOJAS.se);
  hojaMMS.columns = colsMMS.map(({ key, header, width }) => ({ key, header, width }));
  hojaSE.columns = colsSE.map(({ key, header, width }) => ({ key, header, width }));
  COLUMNAS_MMS.filter((c) => !c.informativa).forEach(({ key }) => { hojaMMS.getColumn(key).numFmt = "@"; });
  ["origen", "tipo", "nombre"].forEach((key) => { hojaSE.getColumn(key).numFmt = "@"; });

  const valorDe = (f, key) => (["origen", "tipo", "condicion"].includes(key) ? mayusculas(f[key]) : f[key] ?? "");
  const marcarMotivo = (fila, f, columnas) => {
    if (!noProcesados) return;
    const celda = fila.getCell("motivo");
    const esRepetido = f.tipoMotivo === "repetido";
    celda.font = { color: { argb: esRepetido ? COLOR.repetido : COLOR.error } };
    celda.alignment = { wrapText: true, vertical: "top" };
    pintar(celda, esRepetido ? COLOR.repetidoFondo : COLOR.errorFondo);
    // Solo se pintan columnas de la hoja de la fila: getCell con una clave que la hoja no tiene falla.
    (f.camposError || []).forEach((k) => { if (columnas.some((c) => c.key === k)) pintar(fila.getCell(k), COLOR.errorCelda); });
  };
  hojaMMS.getColumn("id").hidden = true;
  hojaSE.getColumn("id").hidden = true;
  filasMMS.forEach((f) => {
    const fila = hojaMMS.addRow(Object.fromEntries(colsMMS.map((c) => [c.key, valorDe(f, c.key)])));
    if (f.precargada) ["origen", "tipo"].forEach((k) => pintar(fila.getCell(k), COLOR.precarga));
    if (f.requeridos) ["marca", "modelo", "serie"].forEach((k) => { if (!f.requeridos[k]) pintar(fila.getCell(k), COLOR.informativa); });
    marcarMotivo(fila, f, colsMMS);
  });
  filasSE.forEach((f) => {
    const fila = hojaSE.addRow(Object.fromEntries(colsSE.map((c) => [c.key, valorDe(f, c.key)])));
    if (f.precargada) ["origen", "tipo"].forEach((k) => pintar(fila.getCell(k), COLOR.precarga));
    pintar(fila.getCell("requerida"), COLOR.informativa);
    marcarMotivo(fila, f, colsSE);
  });
  estilizarEncabezado(hojaMMS);
  estilizarEncabezado(hojaSE);
  if (noProcesados) [hojaMMS, hojaSE].forEach((h) => pintar(h.getRow(1).getCell("motivo"), COLOR.error));

  // Hoja LISTAS: alimenta las listas desplegables
  const hojaListas = libro.addWorksheet(HOJAS.listas);
  hojaListas.columns = [
    { header: "ORÍGENES DEL TRÁMITE", key: "origen", width: 40 },
    { header: "TIPOS DE EQUIPO", key: "tipo", width: 60 },
    { header: "CONDICIONES", key: "condicion", width: 16 },
    { header: "DATOS OBLIGATORIOS SI EL ORIGEN NO LO EXIGE", key: "tipoObligatorios", width: 62 },
    { header: "ORIGEN | TIPO DE EQUIPO REQUERIDO EN EL TRÁMITE", key: "origenTipo", width: 70 },
    { header: "DATOS OBLIGATORIOS EN ESE ORIGEN", key: "origenObligatorios", width: 40 },
  ];
  // Qué pide cada equipo: la del requisito si el origen lo exige; si no, a elección, con la forma del listado sugerida.
  // La condición siempre es obligatoria y el PM opcional, así que no se repiten.
  const tipos = [...ctx.catalogo.map((t) => [mayusculas(t.nombre), textoExtra(t)]), ["OTRO", textoExtra(null)]];
  const enOrigen = [...new Map(ctx.origenes.flatMap((o) => o.requisitos.map((r) =>
    [`${mayusculas(o.nombre)} | ${mayusculas(r.equipamiento)}`, textoObligatorios(r)]))).entries()];
  const largo = Math.max(ctx.origenes.length, tipos.length, CONDICIONES.length, enOrigen.length);
  for (let i = 0; i < largo; i++) {
    hojaListas.addRow({
      origen: ctx.origenes[i] ? mayusculas(ctx.origenes[i].nombre) : null,
      tipo: tipos[i]?.[0] ?? null,
      condicion: CONDICIONES[i] ?? null,
      tipoObligatorios: tipos[i]?.[1] ?? null,
      origenTipo: enOrigen[i]?.[0] ?? null,
      origenObligatorios: enOrigen[i]?.[1] ?? null,
    });
  }
  estilizarEncabezado(hojaListas);
  await hojaListas.protect("", { selectLockedCells: true, selectUnlockedCells: true });

  const rangoLista = (col, cantidad) => `'${HOJAS.listas}'!$${col}$2:$${col}$${Math.max(2, cantidad + 1)}`;
  const listaOrigenes = rangoLista("A", ctx.origenes.length);
  const listaTipos = rangoLista("B", tipos.length);
  const listaCondiciones = rangoLista("C", CONDICIONES.length);

  // DATOS OBLIGATORIOS de cada fila: primero lo que pide el equipo en ese origen (si es requerido ahí),
  // si no, lo que pide el tipo. Es una fórmula para que también se complete en las filas que agrega el Efector.
  const rangoTipos = `'${HOJAS.listas}'!$B$2:$D$${Math.max(2, tipos.length + 1)}`;
  const rangoEnOrigen = `'${HOJAS.listas}'!$E$2:$F$${Math.max(2, enOrigen.length + 1)}`;
  const porTipo = new Map(tipos), porOrigenYTipo = new Map(enOrigen);
  const colObligatorios = hojaMMS.getColumn("obligatorios").number;
  const ultimaFilaMMS = noProcesados ? hojaMMS.rowCount : FILAS_CON_LISTAS;
  for (let r = 2; r <= ultimaFilaMMS; r++) {
    const celda = hojaMMS.getCell(r, colObligatorios);
    const origen = valorCelda(hojaMMS.getCell(r, 1)), tipo = valorCelda(hojaMMS.getCell(r, 2));
    celda.value = {
      formula: `IF(B${r}="","",IFERROR(VLOOKUP(A${r}&" | "&B${r},${rangoEnOrigen},2,FALSE),IFERROR(VLOOKUP(B${r},${rangoTipos},3,FALSE),"ELIJA UN TIPO DE LA LISTA")))`,
      result: !tipo ? "" : porOrigenYTipo.get(`${origen} | ${tipo}`) ?? porTipo.get(tipo) ?? "ELIJA UN TIPO DE LA LISTA",
    };
    celda.font = { italic: true, color: { argb: "FF475569" } };
    pintar(celda, COLOR.informativa);
  }
  libro.calcProperties = { ...(libro.calcProperties || {}), fullCalcOnLoad: true };

  const validacionLista = (formula, error) => ({
    type: "list",
    allowBlank: true,
    formulae: [formula],
    showErrorMessage: true,
    errorStyle: "stop",
    errorTitle: "Valor no válido",
    error,
  });

  // Cada fila de MARCA_MODELO_SERIE lleva una clave en la columna oculta ID (las de equipos ya cargados,
  // la del equipo). Así, si el Efector completa una fila, la importa y después vuelve a importar el mismo
  // archivo, esa fila se reconoce: sin cambios si no la tocó, o se actualiza el mismo equipo si la editó.
  if (!noProcesados) {
    // En SOLO_EXISTENCIA pasa lo mismo con la cantidad de cada fila.
    const lote = nuevoId("F");
    const loteSE = nuevoId("S");
    for (let r = 2; r <= FILAS_CON_LISTAS; r++) {
      const celda = hojaMMS.getRow(r).getCell("id");
      if (!celda.value) celda.value = `${lote}-${r}`;
      const celdaSE = hojaSE.getRow(r).getCell("id");
      if (!celdaSE.value) celdaSE.value = `${loteSE}-${r}`;
    }
  }

  for (let r = 2; r <= FILAS_CON_LISTAS; r++) {
    hojaMMS.getCell(r, 1).dataValidation = validacionLista(listaOrigenes, "Elija un origen de la lista.");
    hojaMMS.getCell(r, 2).dataValidation = validacionLista(listaTipos, "Elija un tipo de equipo de la lista u OTRO.");
    hojaMMS.getCell(r, hojaMMS.getColumn("condicion").number).dataValidation = validacionLista(listaCondiciones, "La condición debe ser PROPIO o TERCERIZADO.");
    hojaMMS.getCell(r, hojaMMS.getColumn("pm").number).dataValidation = {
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
  // Orígenes declarados al generar el archivo: al importar se informa qué servicios cambiaron desde entonces.
  control.addRow(["ORIGENES", JSON.stringify(ctx.origenes.map((o) => [o.clave, o.nombre, o.cantidad]))]);
  control.state = "hidden";

  libro.views = [{ activeTab: 1 }];
  return libro;
};

export const generarPlantilla = async (ctx, equiposCargados) => {
  const { mms, se } = filasPrecargadas(ctx, equiposCargados);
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
  A2: "Solo se aceptan archivos con extensión .xlsx",
  A3: `El archivo supera el tamaño máximo permitido (${LIMITES.maxBytes / 1024 / 1024} MB)`,
  A4: "El archivo no respeta el formato de la plantilla. Descargue la plantilla nuevamente",
  A5: "No hay registros nuevos para importar",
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
  if (!archivo) return { errorArchivo: "Seleccione un archivo Excel para importar equipamientos." };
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
  // La plantilla no se bloquea si cambiaron los servicios o el equipamiento después
  // de descargarla: cada fila se valida contra la configuración actual del trámite,
  // y se informa qué servicios se agregaron, se quitaron o cambiaron de cantidad.
  const cambiosServicios = compararServicios(metadata.get("ORIGENES"), ctx);

  const filasMMS = leerFilas(hojaMMS, mapaMMS);
  const filasSE = leerFilas(hojaSE, mapaSE);

  // La clave oculta (ID) y la columna informativa DATOS OBLIGATORIOS no hacen que una fila tenga datos.
  const tieneAlgo = (d) => Object.entries(d).some(([k, v]) => !["error", "id", "obligatorios"].includes(k) && v !== "");
  // Fila vacía: sin MARCA, MODELO ni SERIE (MMS) o sin CANTIDAD DECLARADA (SE).
  const completaMMS = (d) => !!d.marca || !!d.modelo || !!d.serie;
  const completaSE = (d) => !!d.declarada;

  const aProcesarMMS = filasMMS.filter((f) => completaMMS(f.datos));
  const aProcesarSE = filasSE.filter((f) => completaSE(f.datos));
  const pendientesOmitidos =
    filasMMS.filter((f) => !completaMMS(f.datos) && tieneAlgo(f.datos)).length +
    filasSE.filter((f) => !completaSE(f.datos) && tieneAlgo(f.datos)).length;

  const totalCompletas = aProcesarMMS.length + aProcesarSE.length;
  if (totalCompletas === 0 && pendientesOmitidos === 0) return { errorArchivo: MENSAJES_ARCHIVO.A5 };
  if (totalCompletas > LIMITES.maxFilas) return { errorArchivo: MENSAJES_ARCHIVO.A6 };

  // Los equipos que crea esta importación quedan marcados con ella: así se pueden borrar después
  // junto con el archivo (BORRAR en ARCHIVOS IMPORTADOS).
  const importacion = { id: nuevoId("importacion"), archivo: archivo.name || "archivo.xlsx", fecha: new Date().toISOString() };
  let cargados = equiposActuales.map((c) => ({ ...c }));
  const errores = [];
  let nuevos = 0, actualizados = 0, sinCambios = 0;
  // Qué pasó en cada origen (para el panel ORÍGENES): clave del origen → contadores.
  const porOrigen = {};
  const contar = (textoOrigen, campo) => {
    const origen = textoOrigen ? buscarOrigen(ctx, textoOrigen) : null;
    if (!origen) return;
    const c = (porOrigen[origen.clave] ||= { nuevos: 0, actualizados: 0, sinCambios: 0, errores: 0, repetidos: 0 });
    c[campo]++;
  };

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
    contar(d.origen, "errores");
    const camposDelError = (motivo) => {
      if (motivo.startsWith("Falta completar:")) return motivo.slice("Falta completar:".length).trim();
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
      origen: d.origen || "-",
      tipo: normalizar(d.tipo) === "OTRO" && d.nombre ? `OTRO: ${d.nombre}` : d.tipo || "-",
      serie: hoja === HOJAS.mms ? d.serie || "-" : "-",
      error: errs.join(" · "),
      campo: [...new Set(errs.map(camposDelError))].join("; "),
      detalles: errs.map((motivo) => ({ campo: camposDelError(motivo), motivo })),
      datos: d,
    });
  };

  // ── Hoja MARCA_MODELO_SERIE ──
  // Un equipo es el mismo que otro solo si coincide en todos sus datos (origen, equipo, marca, modelo,
  // serie, condición y PM). Una fila idéntica a un equipo ya cargado no se carga y se informa en
  // "Repetidos", salvo que sea la fila precargada de ese mismo equipo sin cambios (se ignora).
  const repetidos = [];
  const filaDeUnidad = new Map(); // subId de las unidades creadas en esta importación → fila del Excel
  const idsUsados = new Set();
  const esElMismoEquipo = (unidad, origenNombre, nombreEquipo, datos) =>
    !esUnidadSoloExistencia(unidad) &&
    unidadConDatos(unidad) &&
    mismoOrigen(ctx, unidad.origen, origenNombre) &&
    mismosDatosDeUnidad(unidad, { ...datos, equipamiento: nombreEquipo });
  const registrarRepetido = (hoja, fila, coincidencia) => {
    const d = fila.datos;
    contar(d.origen, "repetidos");
    repetidos.push({
      hoja,
      fila: fila.numero,
      origen: d.origen || "-",
      tipo: normalizar(d.tipo) === "OTRO" && d.nombre ? `OTRO: ${d.nombre}` : d.tipo || "-",
      marca: d.marca || "-",
      modelo: d.modelo || "-",
      serie: d.serie || "-",
      igualA: filaDeUnidad.has(coincidencia.subId)
        ? `Fila ${filaDeUnidad.get(coincidencia.subId)} de este archivo`
        : "Equipo ya cargado en el trámite",
      datos: d,
    });
  };

  for (const fila of aProcesarMMS) {
    const d = fila.datos;
    const errs = [];
    const { origen, nombreEquipo, requisito, forma, formaPrevia, config } = validarOrigenYTipo(d, errs);

    if (forma === "SE") errs.push("Este equipo se declara solo por cantidad: cárguelo en la hoja SOLO_EXISTENCIA");
    else if (formaPrevia === "SE")
      errs.push("Este equipo ya está declarado solo por cantidad en este origen: cárguelo en la hoja SOLO_EXISTENCIA");
    errs.push(...validarDatosUnidad(d, camposRequeridos(config)));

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

    // Fila de un equipo ya cargado: la reconoce la columna oculta ID. Puede ser la clave del equipo
    // (fila precargada) o la clave de la fila con la que se importó (mismo archivo importado otra vez).
    let propia = null;
    const claveLibre = d.id && !idsUsados.has(d.id) ? d.id : null;
    if (claveLibre) {
      const candidata = (c) => !esUnidadSoloExistencia(c) && unidadConDatos(c);
      propia = cargados.find((c) => c.claveFila === d.id && candidata(c))
        || cargados.find((c) => claveUnidad(c) === d.id && candidata(c)) || null;
      if (propia && !(mismoOrigen(ctx, propia.origen, origen.nombre) && normalizar(propia.equipamiento) === normalizar(nombreEquipo)))
        propia = null; // cambió el origen o el equipo: se toma como un equipo nuevo
      if (propia) idsUsados.add(d.id);
    }
    if (propia && esElMismoEquipo(propia, origen.nombre, nombreEquipo, datosUnidad)) {
      sinCambios++;
      contar(d.origen, "sinCambios");
      continue;
    }

    const igual = cargados.find((c) => c !== propia && esElMismoEquipo(c, origen.nombre, nombreEquipo, datosUnidad));
    if (igual) {
      registrarRepetido(HOJAS.mms, fila, igual);
      continue;
    }

    if (propia) {
      // Se modificó la fila de un equipo ya cargado: se actualiza ese equipo.
      // Conserva cómo se cargó (a mano o con qué archivo): actualizarlo no lo hace "importado".
      const actualizada = { ...propia, ...datosUnidad };
      cargados = cargados.map((c) => (c === propia ? actualizada : c));
      actualizados++;
      contar(d.origen, "actualizados");
      continue;
    }

    const lugarVacio = requisito
      ? cargados.find((c) => perteneceAlRequisito(ctx, c, requisito) && !esUnidadSoloExistencia(c) && !unidadConDatos(c))
      : null;

    // El equipo nuevo queda asociado a la clave de su fila, para reconocerla si se vuelve a importar el archivo.
    const conClave = { ...(claveLibre ? { claveFila: claveLibre } : {}), importacion };
    let nueva;
    if (lugarVacio) {
      // Ocupa la primera unidad "Pendiente de carga" que quedó vacía
      nueva = { ...lugarVacio, ...datosUnidad, ...conClave, origenCarga: "IMPORTACION" };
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
        ...conClave,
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
        ...conClave,
        origenCarga: "IMPORTACION",
      };
      cargados.push(nueva);
    }
    if (claveLibre) {
      // La fila ahora es de este equipo (por ejemplo, si se le cambió el tipo): ningún otro conserva su clave.
      idsUsados.add(claveLibre);
      cargados = cargados.map((c) => (c !== nueva && c.claveFila === claveLibre ? (({ claveFila, ...resto }) => resto)(c) : c));
    }
    filaDeUnidad.set(nueva.subId, fila.numero);
    nuevos++;
    contar(d.origen, "nuevos");
  }

  // ── Hoja SOLO_EXISTENCIA ──
  // Cada fila es una cantidad de unidades del equipo, reconocida por la columna oculta ID:
  //  - fila nueva (o sin ID): agrega su cantidad a la que ya hay; dos filas del mismo equipo se suman;
  //  - fila ya importada o precargada con otra cantidad: sus unidades pasan a la cantidad nueva;
  //  - fila ya importada con la misma cantidad: sin cambios.
  // La fila precargada SIN-CLAVE reúne las unidades sin clave de fila (cargadas a mano o importadas antes).
  const idsUsadosSE = new Set();
  for (const fila of aProcesarSE) {
    const d = fila.datos;
    const errs = [];
    const { origen, nombreEquipo, requisito, forma, formaPrevia } = validarOrigenYTipo(d, errs);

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

    const delEquipo = () => (requisito
      ? cargados.filter((c) => perteneceAlRequisito(ctx, c, requisito))
      : unidadesExtra(cargados, ctx, origen.nombre, nombreEquipo).filter(esUnidadSoloExistencia));
    const clave = d.id && !idsUsadosSE.has(d.id) ? d.id : null;
    if (clave) idsUsadosSE.add(clave);
    const esSinClave = !!clave && clave === claveSinFila(origen.nombre, nombreEquipo);
    // Si la fila cambió de origen o de equipo, sus unidades anteriores quedan donde estaban, sin clave.
    if (clave && !esSinClave) {
      const otras = new Set(delEquipo());
      cargados = cargados.map((c) => (c.claveFila === clave && esUnidadSoloExistencia(c) && !otras.has(c)
        ? (({ claveFila, ...resto }) => resto)(c) : c));
    }
    const actuales = delEquipo();
    const conDatos = actuales.filter(unidadConDatos);
    const propias = !clave ? [] : conDatos.filter((c) => c.claveFila === clave || (esSinClave && !c.claveFila));

    if (propias.length === cantidad) {
      sinCambios++;
      contar(d.origen, "sinCambios");
      continue;
    }

    // Se agregan o quitan solo las unidades de diferencia. Así, borrar esta importación quita solo las que agregó.
    const quitar = new Set([...actuales.filter((c) => !unidadConDatos(c)), ...propias.slice(cantidad)]);
    cargados = cargados.filter((c) => !quitar.has(c));
    const idGrupo = requisito ? requisito.id : conDatos[0]?.id ?? nuevoId("extra-imp");
    for (let i = propias.length; i < cantidad; i++) {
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
        ...(clave && !esSinClave ? { claveFila: clave } : {}),
        importacion,
        origenCarga: "IMPORTACION",
      });
    }
    if (propias.length) { actualizados++; contar(d.origen, "actualizados"); }
    else { nuevos++; contar(d.origen, "nuevos"); }
  }

  // Mínimo un registro: si no hay nada para cargar ni para informar, se rechaza el archivo.
  if (!nuevos && !actualizados && !errores.length && !repetidos.length) return { errorArchivo: MENSAJES_ARCHIVO.A5 };

  const porHojaYFila = (a, b) => (a.hoja === b.hoja ? a.fila - b.fila : a.hoja === HOJAS.mms ? -1 : 1);
  errores.sort(porHojaYFila);
  repetidos.sort(porHojaYFila);
  return { nuevos, actualizados, sinCambios, pendientesOmitidos,
    importados: nuevos + actualizados, omitidos: sinCambios + pendientesOmitidos,
    errores, repetidos, porOrigen, cambiosServicios, importacion, equiposCargados: cargados };
};

// ─── Archivos importados ─────────────────────────────────────────────────────

// Equipos importados antes de que cada importación quedara registrada: no se sabe de qué archivo vienen.
export const IMPORTACIONES_ANTERIORES = "importaciones-anteriores";
const sinArchivoIdentificado = { id: IMPORTACIONES_ANTERIORES, archivo: "Importaciones anteriores (archivo no identificado)", fecha: null };
const importacionDe = (u) => u?.importacion?.id ? u.importacion : u?.origenCarga === "IMPORTACION" ? sinArchivoIdentificado : null;

/** Archivos con equipos cargados en el trámite, del más reciente al más antiguo. */
export const archivosImportados = (equipos = []) => {
  const porId = new Map();
  equipos.forEach((u) => {
    const importacion = importacionDe(u);
    if (!importacion || !unidadConDatos(u)) return;
    const grupo = porId.get(importacion.id) || { ...importacion, equipos: 0, unidades: [] };
    grupo.equipos += 1;
    grupo.unidades.push(u);
    porId.set(importacion.id, grupo);
  });
  // Las importaciones sin archivo identificado (sin fecha) van al final.
  return [...porId.values()].sort((a, b) => String(b.fecha ?? "").localeCompare(String(a.fecha ?? "")));
};

/** Quita los equipos que se cargaron con una importación. Los que el archivo solo modificó no cambian. */
export const quitarImportacion = (equipos = [], idImportacion) =>
  equipos.filter((u) => importacionDe(u)?.id !== idImportacion);

// ─── Filas no procesadas (errores y repetidos) ───────────────────────────────

// Del campo informado en el error ("Marca, Serie, Condición", "Origen / Tipo de equipo"…) a la columna de la hoja.
const COLUMNA_DE_CAMPO = {
  ORIGEN: "origen", "TIPO DE EQUIPO": "tipo", "NOMBRE DEL EQUIPO": "nombre", MARCA: "marca", MODELO: "modelo",
  SERIE: "serie", CONDICION: "condicion", "NUMERO DE PM": "pm", "CANTIDAD DECLARADA": "declarada",
};
const columnasDelError = (error) => [...new Set((error.detalles || [])
  .flatMap((d) => String(d.campo || "").split(/[,;/]/))
  .map((campo) => COLUMNA_DE_CAMPO[normalizar(campo)])
  .filter(Boolean))];

const textoRepetido = (r) => `Repetida: tiene exactamente los mismos datos que ${
  /^Fila/.test(r.igualA || "") ? `la ${r.igualA.charAt(0).toLowerCase()}${r.igualA.slice(1)}` : "un equipo ya cargado en el trámite"
}. Si es otro equipo, corrija el dato que lo distingue; si es el mismo, borre la fila.`;

/**
 * Excel con el mismo formato de la plantilla que contiene solo las filas que no se cargaron
 * (con error o repetidas), con la columna MOTIVO al final. Se corrige y se vuelve a importar.
 */
export const generarArchivoNoProcesados = async (ctx, resultado) => {
  const { errores = [], repetidos = [] } = resultado;
  const fila = (item, motivo, tipoMotivo, camposError = []) => ({
    ...item.datos, motivo: `Fila ${item.fila} del archivo importado: ${motivo}`, tipoMotivo, camposError,
  });
  const porFila = (a, b) => a.fila - b.fila;
  const deHoja = (hoja) => [
    ...errores.filter((e) => e.hoja === hoja).map((e) => ({ fila: e.fila, f: fila(e, e.error, "error", columnasDelError(e)) })),
    ...repetidos.filter((r) => r.hoja === hoja).map((r) => ({ fila: r.fila, f: fila(r, textoRepetido(r), "repetido") })),
  ].sort(porFila).map((x) => x.f);
  return construirLibroPlantilla(ctx, { filasMMS: deHoja(HOJAS.mms), filasSE: deHoja(HOJAS.se), noProcesados: true });
};
