// Reglas compartidas por la carga manual y el Excel de equipamiento general.
// Los campos técnicos de Radiofísica tienen su propia configuración.
const texto = (valor) => String(valor ?? "").trim();
const normalizar = (valor) => texto(valor).toUpperCase();

export const validarDatosUnidad = (datos) => {
  const errores = [];
  const faltantes = [
    ["Marca", datos.marca], ["Modelo", datos.modelo],
    ["Serie", datos.serie], ["Condición", datos.condicion],
  ].filter(([, valor]) => !texto(valor) || texto(valor) === "-").map(([nombre]) => nombre);
  if (faltantes.length) errores.push(`Falta completar: ${faltantes.join(", ")}`);
  if (texto(datos.condicion) && !["PROPIO", "TERCERIZADO"].includes(normalizar(datos.condicion)))
    errores.push("La condición debe ser PROPIO o TERCERIZADO");
  const pm = texto(datos.numeroPM ?? datos.pm);
  if (pm && !/^[A-Za-z0-9]{1,6}$/.test(pm))
    errores.push("El número de PM admite hasta 6 caracteres alfanuméricos");
  return errores;
};

export const ordenarEquipamientos = (equipos) => [...equipos].sort((a, b) =>
  Number(!!a.isExtra) - Number(!!b.isExtra)
  || Number(!!b.soloExistencia) - Number(!!a.soloExistencia)
  || a.equipamiento.localeCompare(b.equipamiento, "es", { sensitivity: "base" }));
