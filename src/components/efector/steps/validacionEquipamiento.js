// Reglas compartidas por la carga manual y el Excel de equipamiento general.
// Los campos técnicos de Radiofísica tienen su propia configuración.
const texto = (valor) => String(valor ?? "").trim();
const normalizar = (valor) => texto(valor).normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/\s+/g, " ").toUpperCase();
// Un guion (o varios, o espacios) no es un dato: se toma como vacío. Un guion dentro de un dato real es válido.
export const esDatoVacio = (valor) => !texto(valor) || /^[\s\-‐-―−]+$/.test(texto(valor));
const tieneValor = (valor) => !esDatoVacio(valor);

const TODOS_REQUERIDOS = Object.freeze({ marca: true, modelo: true, serie: true });

/**
 * Campos de trazabilidad que pide un equipo según la configuración del agente
 * (backoffice > Equipamientos > Trazabilidad: requiereMarca, requiereModelo, requiereSerie).
 * Sin configuración (por ejemplo, un equipo OTRO) se piden los tres.
 */
export const camposRequeridos = (config) => {
  if (!config || config.soloExistencia) return TODOS_REQUERIDOS;
  const requeridos = { marca: !!config.requiereMarca, modelo: !!config.requiereModelo, serie: !!config.requiereSerie };
  return requeridos.marca || requeridos.modelo || requeridos.serie ? requeridos : TODOS_REQUERIDOS;
};

/** "Marca, Modelo y Serie", "Marca y Modelo", etc. */
export const describirRequeridos = (requeridos) => {
  const nombres = [["Marca", requeridos.marca], ["Modelo", requeridos.modelo], ["Serie", requeridos.serie]]
    .filter(([, si]) => si).map(([nombre]) => nombre);
  return nombres.length > 1 ? `${nombres.slice(0, -1).join(", ")} y ${nombres.at(-1)}` : nombres[0] || "";
};

/** Una unidad tiene datos si se cargó marca, modelo o serie (las de sólo existencia llevan marca "SÓLO EXISTENCIA"). */
export const unidadTieneDatos = (u) => tieneValor(u?.marca) || tieneValor(u?.modelo) || tieneValor(u?.serie);

/**
 * Valida los datos de una unidad con trazabilidad.
 * Marca, modelo y serie son obligatorios según `requeridos`; la condición, siempre; el PM es opcional.
 */
export const validarDatosUnidad = (datos, requeridos = TODOS_REQUERIDOS) => {
  const errores = [];
  const faltantes = [
    ["Marca", datos.marca, requeridos.marca], ["Modelo", datos.modelo, requeridos.modelo],
    ["Serie", datos.serie, requeridos.serie], ["Condición", datos.condicion, true],
  ].filter(([, valor, requerido]) => requerido && !tieneValor(valor)).map(([nombre]) => nombre);
  if (faltantes.length) errores.push(`Falta completar: ${faltantes.join(", ")}`);
  if (tieneValor(datos.condicion) && !["PROPIO", "TERCERIZADO"].includes(normalizar(datos.condicion)))
    errores.push("La condición debe ser PROPIO o TERCERIZADO");
  const pm = texto(datos.numeroPM ?? datos.pm);
  if (pm && !/^[A-Za-z0-9]{1,6}$/.test(pm))
    errores.push("El número de PM admite hasta 6 letras o números, sin guiones ni espacios");
  return errores;
};

const CAMPOS_IDENTIDAD = ["equipamiento", "marca", "modelo", "serie", "condicion", "numeroPM"];
const valorIdentidad = (v) => (tieneValor(v) ? normalizar(v) : "");

/**
 * Dos unidades son el mismo equipo solo si coinciden exactamente en todos sus datos
 * (equipo, marca, modelo, serie, condición y PM). El origen lo compara quien llama,
 * porque puede venir escrito como nombre o como clave.
 */
export const mismosDatosDeUnidad = (a, b) => CAMPOS_IDENTIDAD.every((k) => valorIdentidad(a?.[k]) === valorIdentidad(b?.[k]));

const esSoloExistencia = (u) => !!u?.soloExistencia || normalizar(u?.marca) === "SOLO EXISTENCIA";

/**
 * Revisa los equipos ya registrados en el trámite (cargados a mano o por Excel), incluidos los extra:
 * cubrir el mínimo no vuelve válidos sus datos. Devuelve un error por unidad con problemas:
 *  - nombre de equipo vacío u origen que ya no está declarado en Servicios;
 *  - campos obligatorios según la trazabilidad configurada (configuracionDe(unidad)) y Condición;
 *  - otro equipo del mismo origen con exactamente los mismos datos.
 * Las unidades sin datos (lugares "Pendiente de carga") no se revisan: ya cuentan como faltantes.
 */
export const validarEquipamientosRegistrados = (equipos = [], { origenes, tiposConCamposPropios = [], configuracionDe = () => null } = {}) => {
  const propios = new Set(tiposConCamposPropios.map(normalizar));
  const permitidos = origenes ? new Set(origenes.map(normalizar)) : null;
  const activos = equipos.map((unidad, indice) => ({ unidad, indice }))
    .filter(({ unidad }) => esSoloExistencia(unidad) || unidadTieneDatos(unidad));
  const conTrazabilidad = (u) => !esSoloExistencia(u) && !propios.has(normalizar(u.equipamiento));
  const huellaDatos = (u) => JSON.stringify([normalizar(u.origen), ...CAMPOS_IDENTIDAD.map((k) => valorIdentidad(u[k]))]);
  const repeticiones = new Map();
  activos.forEach(({ unidad }) => {
    if (conTrazabilidad(unidad)) repeticiones.set(huellaDatos(unidad), (repeticiones.get(huellaDatos(unidad)) || 0) + 1);
  });
  return activos.flatMap(({ unidad, indice }) => {
    const errores = [];
    if (esDatoVacio(unidad.equipamiento)) errores.push("Debe indicar un nombre de equipo válido");
    if (esDatoVacio(unidad.origen) || (permitidos && !permitidos.has(normalizar(unidad.origen))))
      errores.push("El origen no corresponde a los declarados en Servicios");
    if (conTrazabilidad(unidad)) {
      errores.push(...validarDatosUnidad(unidad, camposRequeridos(configuracionDe(unidad))));
      if (repeticiones.get(huellaDatos(unidad)) > 1) errores.push("Hay otro equipo cargado con exactamente los mismos datos");
    }
    return errores.length
      ? [{ origen: unidad.origen || "Origen no declarado", equipo: unidad.equipamiento || "Equipo sin nombre", indice, error: errores.join(" · ") }]
      : [];
  });
};

export const ordenarEquipamientos = (equipos) => [...equipos].sort((a, b) =>
  Number(!!a.isExtra) - Number(!!b.isExtra)
  || Number(!!b.soloExistencia) - Number(!!a.soloExistencia)
  || a.equipamiento.localeCompare(b.equipamiento, "es", { sensitivity: "base" }));
