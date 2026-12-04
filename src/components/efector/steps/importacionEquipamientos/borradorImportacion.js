// El archivo se guarda como copia local en IndexedDB, no en localStorage:
// un Excel de 5 MB puede superar la cuota de localStorage al convertirse a texto.
import { LIMITES } from "./excelEquipamientos.js";
const BASE = "clicsalud-borradores-equipamiento";
const TABLA = "archivos";

const abrir = () => new Promise((resolve, reject) => {
  if (!globalThis.indexedDB) { reject(new Error("El navegador no permite guardar archivos del borrador.")); return; }
  const solicitud = indexedDB.open(BASE, 1);
  solicitud.onupgradeneeded = () => {
    if (!solicitud.result.objectStoreNames.contains(TABLA)) solicitud.result.createObjectStore(TABLA, { keyPath: "idTramite" });
  };
  solicitud.onerror = () => reject(solicitud.error);
  solicitud.onblocked = () => reject(new Error("Cierre otras pestañas del prototipo y vuelva a guardar."));
  solicitud.onsuccess = () => resolve(solicitud.result);
});

export const almacenArchivos = {
  async leer(idTramite) {
    const db = await abrir();
    try {
      return await new Promise((resolve, reject) => {
        const solicitud = db.transaction(TABLA, "readonly").objectStore(TABLA).get(String(idTramite));
        solicitud.onsuccess = () => resolve(solicitud.result || null);
        solicitud.onerror = () => reject(solicitud.error);
      });
    } finally { db.close(); }
  },
  async guardar(registro) {
    const db = await abrir();
    try {
      await new Promise((resolve, reject) => {
        const transaccion = db.transaction(TABLA, "readwrite");
        // put reemplaza solamente el archivo de este trámite, de forma atómica.
        transaccion.objectStore(TABLA).put(registro);
        transaccion.oncomplete = () => resolve();
        transaccion.onerror = () => reject(transaccion.error);
        transaccion.onabort = () => reject(transaccion.error || new Error("No se pudo guardar el archivo."));
      });
    } finally { db.close(); }
  },
};

export const nuevoBorradorImportacion = () => ({ archivo: null, resultado: null, errorArchivo: null, pestana: 0, guardadoEn: null, reimportaciones: {}, procesandoImportacion: false });

export const guardarBorradorImportacion = async (idTramite, estado, almacen = almacenArchivos) => {
  const archivo = estado.archivo;
  if (archivo && (!archivo.name.toLowerCase().endsWith(".xlsx") || archivo.size > LIMITES.maxBytes))
    throw new Error("El archivo del borrador debe ser .xlsx y no superar 5 MB.");
  const guardadoEn = new Date().toISOString();
  const { equiposCargados, ...resultado } = estado.resultado || {};
  const registro = {
    idTramite: String(idTramite), guardadoEn, pestana: estado.pestana,
    resultado: estado.resultado ? resultado : null, errorArchivo: estado.errorArchivo,
    archivo: archivo ? { nombre: archivo.name, tipo: archivo.type, ultimaModificacion: archivo.lastModified, contenido: await archivo.arrayBuffer() } : null,
  };
  await almacen.guardar(registro);
  return guardadoEn;
};

export const recuperarBorradorImportacion = async (idTramite, almacen = almacenArchivos) => {
  const registro = await almacen.leer(String(idTramite));
  if (!registro) return nuevoBorradorImportacion();
  const archivo = registro.archivo;
  return {
    ...nuevoBorradorImportacion(), ...registro,
    archivo: archivo ? new File([archivo.contenido], archivo.nombre, { type: archivo.tipo, lastModified: archivo.ultimaModificacion }) : null,
  };
};

export const registrarReimportacion = (historial = {}, control) => {
  if (!control) return historial;
  const entradas = Object.entries(historial).filter(([clave]) => clave !== control.clave);
  entradas.push([control.clave, control.revision]);
  return Object.fromEntries(entradas.slice(-30));
};
