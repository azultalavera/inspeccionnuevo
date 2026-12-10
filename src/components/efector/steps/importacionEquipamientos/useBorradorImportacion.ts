import { useCallback, useEffect, useRef, useState } from "react";
import { nuevoBorradorImportacion, descartarArchivosGuardados } from "./borradorImportacion";

export interface BorradorImportacion {
  archivo: File | null;
  resultado: any;
  errorArchivo: string | null;
  pestana: number;
  procesandoImportacion: boolean;
}

// Estado de IMPORTAR ARCHIVO del trámite. Vive mientras se trabaja: no se guarda con el borrador,
// así que al volver a entrar no hay un Excel precargado.
export function useBorradorImportacion(idTramite: string) {
  const [estado, setEstado] = useState<BorradorImportacion>(() => nuevoBorradorImportacion());
  const actual = useRef(estado);

  useEffect(() => {
    actual.current = nuevoBorradorImportacion();
    setEstado(actual.current);
    descartarArchivosGuardados();
  }, [idTramite]);

  const actualizar = useCallback((cambios: Partial<BorradorImportacion>) => {
    const siguiente = { ...actual.current, ...cambios };
    actual.current = siguiente;
    setEstado(siguiente);
  }, []);

  // GUARDAR BORRADOR no guarda el Excel ni el resultado de la importación.
  const guardar = useCallback(async () => {}, []);

  return { estado, actualizar, guardar, cargando: false, guardando: false, error: null as string | null };
}
