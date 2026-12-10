// Relaciones compartidas por Servicios, Equipamientos y las plantillas de Excel.
// Los nombres históricos se conservan en los datos guardados y se resuelven
// contra el catálogo, para no perder selecciones del prototipo anterior.
export const normalizarOrigen = (valor) => String(valor ?? "")
  .normalize("NFD").replace(/[\u0300-\u036f]/g, "")
  .replace(/\s+/g, " ").trim().toUpperCase();

export const esCantidad = (categoria) => ["SALA", "CAMA", "CONSULTORIO", "DIFERENCIADO"].includes(categoria);

export const categoriaDeTipo = (tipo) => {
  const n = normalizarOrigen(tipo);
  if (n.includes("COMPLEMENTARIO")) return "COMPLEMENTARIO";
  if (n.includes("INTERNACION")) return "INTERNACION";
  if (n.includes("RADIOFISICA") || n.includes("DIFERENCIADO")) return "DIFERENCIADO";
  if (n.includes("CAMA") || n.includes("PUESTO")) return "CAMA";
  if (n.includes("CONSULTORIO")) return "CONSULTORIO";
  if (n.includes("SALA")) return "SALA";
  return "SERVICIO";
};

export const claveTipologia = (tipo = "CSH") => {
  const n = normalizarOrigen(tipo);
  // CLINIC anclado al comienzo: "LABORATORIO DE ANALISIS CLINICOS" no es CSH.
  if (n === "CSH" || /^CLINIC|SANATOR|HOSPITAL PRIV/.test(n)) return "CSH";
  if (/DIALISIS/.test(n)) return "CDA";
  if (/GERIATR/.test(n)) return "GER";
  return n;
};

export const catalogoDeTipologia = (catalogo, tipologia) => catalogo.filter((o) =>
  o.tipologias.some((t) => claveTipologia(t) === claveTipologia(tipologia)));

// Listado oficial de equipos (matriz de referencia), con la forma de carga del listado.
// Es el mismo para todas las tipologías: las columnas de tipología del listado no filtran.
// Si el listado no indica la trazabilidad, se toma como solo cantidad.
export const catalogoDeEquipos = (listado) => (listado?.equipos ?? [])
  .map((e) => {
    const porUnidad = e.trazabilidad === "MARCA_MODELO_SERIE";
    return { equipamiento: e.nombre, soloExistencia: !porUnidad, requiereMarca: porUnidad,
      requiereModelo: porUnidad, requiereSerie: porUnidad, deListado: true };
  });

// Tipos de equipo que se pueden declarar (también como extra): el listado completo y, además,
// los equipos requeridos del trámite que no figuran en él, para que sus filas sigan siendo válidas.
// Si un nombre está en los dos, vale la forma de carga del listado; la del requisito se sigue usando
// cuando el equipo se declara en el origen que lo requiere.
export const tiposDeEquipoDelTramite = (listado, tipologia, requisitos = []) => {
  const vistos = new Set();
  return [...catalogoDeEquipos(listado, tipologia), ...requisitos].filter((e) => {
    const clave = normalizarOrigen(e.equipamiento);
    if (!clave || vistos.has(clave)) return false;
    vistos.add(clave);
    return true;
  });
};

const ALIAS = {
  "UCI (CUIDADOS INTERMEDIOS)": "UNIDAD DE CUIDADOS INTERMEDIOS",
  "UTI (TERAPIA INTENSIVA ADULTOS)": "UNIDAD DE TERAPIA INTENSIVA",
  "DIAGNOSTICO POR IMAGENES": "DIAGNOSTICO X IMAGENES",
  "LABORATORIO DE ANALISIS CLINICOS": "LABORATORIO ANALISIS CLINICOS",
  "KINESIOLOGIA": "KINESIOLOGIA Y FISIOTERAPIA",
  "CAMAS DE INTERNACION GENERAL": "INTERNACION GENERAL",
  "CAMAS DE TERAPIA INTENSIVA (UTI)": "TERAPIA INTENSIVA ADULTOS",
  "CAMAS DE UNIDAD CORONARIA (UCO)": "UNIDAD CORONARIA",
  "CAMAS DE CUIDADOS INTERMEDIOS (UCI)": "UNIDAD CUIDADOS INTERMEDIOS",
  "CAMAS DE OBSERVACION EN GUARDIA": "GUARDIA",
  "QUIROFANOS": "QUIROFANO",
  "SALAS DE PARTO": "SALA DE PARTO",
  "SALA DE PARTOS": "SALA DE PARTO",
  "UNIDADES DE CUIDADOS INTERMEDIOS (UCI)": "UNIDAD DE CUIDADOS INTERMEDIOS",
  "UNIDADES DE CUIDADOS INTERMEDIOS": "UNIDAD DE CUIDADOS INTERMEDIOS",
  "UNIDADES DE TERAPIA INTENSIVA ADULTO (UTI)": "UNIDAD DE TERAPIA INTENSIVA",
  "UNIDADES DE TERAPIA INTENSIVA ADULTO": "UNIDAD DE TERAPIA INTENSIVA",
  "UTI ADULTOS": "UNIDAD DE TERAPIA INTENSIVA",
  "UCO (UNIDAD CORONARIA)": "UNIDAD CORONARIA",
  "UTIP (PEDIATRICA)": "UNIDAD DE TERAPIA INTENSIVA PEDIATRICA",
  "UTIN (NEONATAL)": "UNIDAD DE TERAPIA INTENSIVA NEONATAL",
};
const ALIAS_CANTIDAD = {
  "UNIDADES DE CUIDADOS INTERMEDIOS": "UNIDAD CUIDADOS INTERMEDIOS",
  "UNIDAD DE CUIDADOS INTERMEDIOS": "UNIDAD CUIDADOS INTERMEDIOS",
  "UTI ADULTOS": "TERAPIA INTENSIVA ADULTOS",
};
const nombreCanonico = (nombre, cantidad = false) => {
  const n = normalizarOrigen(nombre);
  return (cantidad && ALIAS_CANTIDAD[n]) || ALIAS[n] || n;
};

// Un índice por catálogo y selección. Se evita el recorrido cúbico que congelaba
// la pantalla al resolver cada opción contra las selecciones anteriores.
const indicesCatalogo = new WeakMap();
const indicesSeleccion = new WeakMap();
const indiceCatalogo = (catalogo) => {
  if (indicesCatalogo.has(catalogo)) return indicesCatalogo.get(catalogo);
  const cantidades = new Map(), servicios = new Map(), cualquiera = new Map(), claves = new Map();
  const frecuencias = new Map();
  catalogo.forEach((o) => { const n = normalizarOrigen(o.nombre); frecuencias.set(n, (frecuencias.get(n) || 0) + 1); });
  catalogo.forEach((o) => {
    const clave = esCantidad(o.categoriaId) && frecuencias.get(normalizarOrigen(o.nombre)) > 1 ? `${o.nombre} (${o.tipo})` : o.nombre;
    claves.set(o.id, clave);
    for (const mapa of [esCantidad(o.categoriaId) ? cantidades : servicios, cualquiera]) {
      for (const valor of [o.id, o.nombre, clave]) {
        const n = normalizarOrigen(valor);
        if (!mapa.has(n)) mapa.set(n, o);
      }
    }
  });
  const indice = { cantidades, servicios, cualquiera, claves };
  indicesCatalogo.set(catalogo, indice);
  return indice;
};

export const claveDeOrigen = (item, catalogo) => {
  return indiceCatalogo(catalogo).claves.get(item.id) || item.nombre;
};

export const resolverOrigen = (nombre, catalogo, cantidad) => {
  const n = normalizarOrigen(nombre);
  const indice = indiceCatalogo(catalogo);
  const mapa = cantidad === undefined ? indice.cualquiera : cantidad ? indice.cantidades : indice.servicios;
  return mapa.get(n) || mapa.get(nombreCanonico(nombre, cantidad));
};

export const claveSeleccionada = (item, seleccion, catalogo) => {
  if (!seleccion) return claveDeOrigen(item, catalogo);
  let porCatalogo = indicesSeleccion.get(seleccion);
  if (!porCatalogo) { porCatalogo = new WeakMap(); indicesSeleccion.set(seleccion, porCatalogo); }
  let mapa = porCatalogo.get(catalogo);
  if (!mapa) {
    mapa = new Map();
    Object.keys(seleccion).forEach((k) => {
      for (const cantidad of [false, true]) {
        const origen = resolverOrigen(k, catalogo, cantidad);
        if (origen && !mapa.has(origen.id)) mapa.set(origen.id, k);
      }
    });
    porCatalogo.set(catalogo, mapa);
  }
  return mapa.get(item.id) || claveDeOrigen(item, catalogo);
};

export const origenesSeleccionados = (servicios = {}, infraestructura = {}, catalogo = []) => {
  const agregar = (clave, cantidad, cuantitativo) => {
    const item = resolverOrigen(clave, catalogo, cuantitativo);
    return {
      id: item?.id || `anterior:${cuantitativo ? "cantidad" : "servicio"}:${normalizarOrigen(clave)}`,
      clave,
      nombre: item ? claveDeOrigen(item, catalogo) : clave,
      nombreBase: item?.nombre || clave,
      tipo: item?.tipo || (cuantitativo ? "INFRAESTRUCTURA" : "SERVICIO"),
      categoriaId: item?.categoriaId || (cuantitativo ? "CAMA" : "SERVICIO"),
      cantidad,
      disponible: !!item,
    };
  };
  return [
    ...Object.entries(servicios).filter(([, v]) => !!v).map(([k]) => agregar(k, 1, false)),
    ...Object.entries(infraestructura).filter(([, v]) => Number(v) > 0).map(([k, v]) => agregar(k, Number(v), true)),
  ];
};

// Base explícita de las reglas del prototipo: el servicio y sus camas son
// orígenes distintos. Nunca se debe sustituir una cantidad ausente por 1.
const BASE_DE_SERVICIO = {
  "UNIDAD CORONARIA": "UNIDAD CORONARIA",
  "UNIDAD DE CUIDADOS INTERMEDIOS": "UNIDAD CUIDADOS INTERMEDIOS",
  "UNIDAD DE TERAPIA INTENSIVA": "TERAPIA INTENSIVA ADULTOS",
  "UNIDAD DE TERAPIA INTENSIVA NEONATAL": "NEONATOLOGIA",
  "UNIDAD DE TERAPIA INTENSIVA PEDIATRICA": "TERAPIA INTENSIVA PEDIATRICA",
  "GUARDIA": "GUARDIA",
};

export const calcularRequisitosEquipamiento = (reglas, origenes, tipologia) => {
  const calculados = reglas.flatMap((regla) => {
  if (regla.tipologia && tipologia && claveTipologia(regla.tipologia) !== claveTipologia(tipologia)) return [];
  const categoria = categoriaDeTipo(regla.tipo);
  const origen = origenes.find((o) => nombreCanonico(o.nombreBase, esCantidad(o.categoriaId)) === nombreCanonico(regla.origen, esCantidad(categoria))
    && (esCantidad(categoria) === esCantidad(o.categoriaId)));
  // El prototipo anterior guardaba estas salas como SERVICIO. La matriz las
  // identifica de forma inequívoca como SALA, no como un servicio adicional.
  const destino = origen || (["QUIROFANO", "SALA DE PARTO"].includes(nombreCanonico(regla.origen))
    ? origenes.find((o) => o.categoriaId === "SALA" && nombreCanonico(o.nombreBase) === nombreCanonico(regla.origen)) : null);
  if (!destino) return [];
  const modo = normalizarOrigen(regla.tipoRegla || "UNICO");
  let baseOrigen = destino;
  let baseEsperada = "";
  if (modo !== "UNICO" && !esCantidad(destino.categoriaId)) {
    const buscado = regla.origenBase || BASE_DE_SERVICIO[nombreCanonico(destino.nombreBase)];
    baseEsperada = buscado || "";
    baseOrigen = buscado ? origenes.find((o) => esCantidad(o.categoriaId)
      && nombreCanonico(o.nombreBase) === nombreCanonico(buscado)) : null;
  }
  const minimo = Number(regla.cantidadMinima) || 1;
  let cantidad = minimo;
  let errorCalculo = "";
  if (modo !== "UNICO" && !baseOrigen) {
    cantidad = 0;
    errorCalculo = baseEsperada
      ? `Debe declarar la infraestructura de base (${baseEsperada}) para calcular ${regla.equipamiento} de ${destino.nombre}.`
      : `Configuración incompleta: falta definir qué camas, puestos o salas utiliza la regla de ${regla.equipamiento} de ${destino.nombre}.`;
  } else if (modo === "PROPORCIONAL") {
    const base = Number(regla.base);
    if (!(base > 0)) { cantidad = 0; errorCalculo = `La regla de ${regla.equipamiento} no tiene una base válida.`; }
    else cantidad = Math.ceil(baseOrigen.cantidad / base) * minimo;
  } else if (modo === "LINEAL") cantidad = baseOrigen.cantidad * minimo;
  return [{ ...regla, origen: destino.clave, origenNombre: destino.nombre, origenTipo: destino.tipo,
    origenId: destino.id, infraestructuraCalculo: baseOrigen?.nombre || "",
    cantidadInfraestructura: baseOrigen?.cantidad ?? null, cantidadFinalCalculada: cantidad, errorCalculo,
    _prioridad: Number(normalizarOrigen(regla.origen) === normalizarOrigen(destino.nombreBase)) * 4
      + Number(esCantidad(categoria) === esCantidad(destino.categoriaId)) * 2
      + Number(!!regla.requiereSerie) }];
  });
  const grupos = new Map();
  for (const regla of calculados) {
    const clave = `${regla.origenId}|${normalizarOrigen(regla.equipamiento)}`;
    const anterior = grupos.get(clave);
    const preferida = !anterior || regla._prioridad > anterior._prioridad ? regla : anterior;
    grupos.set(clave, { ...preferida, idsEquivalentes: [...new Set([...(anterior?.idsEquivalentes || []), regla.id])] });
  }
  return [...grupos.values()].map(({ _prioridad, ...regla }) => regla);
};

export const revisarServicios = (origenes, reglas, tipologia, catalogo) => {
  const errores = [];
  const servicios = origenes.filter((o) => !esCantidad(o.categoriaId));
  if (!servicios.length) errores.push("Debe seleccionar al menos un servicio.");
  if (servicios.length && !servicios.some((o) => ["provincial", "ambos"].includes(catalogo.find((c) => c.id === o.id)?.reconocimiento)))
    errores.push("Debe seleccionar al menos un servicio de reconocimiento Provincial o Nacional y Provincial.");
  for (const origen of origenes) {
    for (const regla of reglas) {
      if (regla.tipologia && claveTipologia(regla.tipologia) !== claveTipologia(tipologia)) continue;
      if (regla.tipo && esCantidad(categoriaDeTipo(regla.tipo)) !== esCantidad(origen.categoriaId)) continue;
      if (nombreCanonico(origen.nombreBase) !== nombreCanonico(regla.origen)) continue;
      const esInfra = esCantidad(categoriaDeTipo(regla.tipoInfra));
      const opcionRequerida = resolverOrigen(regla.requerida, catalogo, esInfra);
      const destino = origenes.find((o) => nombreCanonico(o.nombreBase, esInfra) === nombreCanonico(regla.requerida, esInfra)
        && esCantidad(o.categoriaId) === esInfra);
      const minimo = Number(regla.minimo) || 1;
      if (!destino || destino.cantidad < minimo)
        errores.push(`${origen.nombre} requiere ${esInfra ? `al menos ${minimo} de` : "declarar"} ${opcionRequerida?.nombre || regla.requerida}.`);
    }
  }
  return [...new Set(errores)];
};

export const dependenciasDelOrigen = (origen, equipos = [], rrhh = [], jefes = [], catalogo = []) => {
  const coincide = (r) => {
    const item = resolverOrigen(r.origen, catalogo, esCantidad(origen.categoriaId));
    return item ? item.id === origen.id : normalizarOrigen(r.origen) === normalizarOrigen(origen.clave || origen.nombre);
  };
  const tipos = [];
  if (equipos.some((r) => coincide(r) && (String(r.marca || "").trim() || Number(r.actualQty) > 0))) tipos.push("Equipamientos");
  if (rrhh.some(coincide)) tipos.push("Recursos Humanos");
  if (jefes.some(coincide)) tipos.push("Jefe de Servicio");
  return tipos;
};
