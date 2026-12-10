// Estado de la pestaña IMPORTAR ARCHIVO mientras se trabaja en el trámite: el Excel seleccionado,
// el resultado de la última importación y la pestaña activa. No se guarda con el borrador:
// al volver a entrar al trámite, IMPORTAR ARCHIVO arranca vacío (los equipos importados sí quedan).
export const nuevoBorradorImportacion = () => ({ archivo: null, resultado: null, errorArchivo: null, pestana: 0, procesandoImportacion: false });

// Versiones anteriores del prototipo guardaban el Excel del borrador en IndexedDB.
// Se borra para que ese archivo no vuelva a aparecer precargado.
const BASE_ANTERIOR = "clicsalud-borradores-equipamiento";
export const descartarArchivosGuardados = () => new Promise((resolve) => {
  if (!globalThis.indexedDB) { resolve(false); return; }
  try {
    const solicitud = indexedDB.deleteDatabase(BASE_ANTERIOR);
    solicitud.onsuccess = () => resolve(true);
    solicitud.onerror = () => resolve(false);
    solicitud.onblocked = () => resolve(false);
  } catch {
    resolve(false);
  }
});
