import { useCallback, useEffect, useRef, useState } from "react";
import { nuevoBorradorImportacion, guardarBorradorImportacion, recuperarBorradorImportacion } from "./borradorImportacion";

export interface BorradorImportacion {
  archivo: File | null;
  resultado: any;
  errorArchivo: string | null;
  pestana: number;
  guardadoEn: string | null;
  reimportaciones: Record<string, string>;
  procesandoImportacion: boolean;
}

export function useBorradorImportacion(idTramite: string) {
  const [estado, setEstado] = useState<BorradorImportacion>(() => nuevoBorradorImportacion());
  const actual = useRef(estado);
  const [cargando, setCargando] = useState(true);
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const claveHistorial = `efector_reimportaciones_${idTramite}`;

  useEffect(() => {
    let activo = true;
    setCargando(true); setError(null);
    actual.current = nuevoBorradorImportacion(); setEstado(actual.current);
    recuperarBorradorImportacion(idTramite).then((borrador) => {
      if (!activo) return;
      let reimportaciones = {};
      try {
        const recuperado = JSON.parse(localStorage.getItem(claveHistorial) || "{}");
        if (recuperado && typeof recuperado === "object" && !Array.isArray(recuperado)) reimportaciones = recuperado;
      } catch {}
      actual.current = { ...borrador, reimportaciones };
      setEstado(actual.current);
    }).catch(() => {
      if (activo) setError("No se pudo recuperar el archivo del borrador. Puede volver a seleccionarlo sin perder los equipos ya declarados.");
    }).finally(() => { if (activo) setCargando(false); });
    return () => { activo = false; };
  }, [idTramite, claveHistorial]);

  const actualizar = useCallback((cambios: Partial<BorradorImportacion>) => {
    const siguiente = { ...actual.current, ...cambios };
    actual.current = siguiente;
    setEstado(siguiente);
    if (cambios.reimportaciones) {
      try { localStorage.setItem(claveHistorial, JSON.stringify(cambios.reimportaciones)); }
      catch { setError("No se pudo conservar el historial de importación. Descargue una plantilla nueva antes de volver a importar."); }
    }
  }, [claveHistorial]);

  const guardar = useCallback(async () => {
    if (cargando) throw new Error("Espere a que termine de recuperarse el borrador.");
    setGuardando(true); setError(null);
    try {
      const guardadoEn = await guardarBorradorImportacion(idTramite, actual.current);
      actualizar({ guardadoEn });
    } finally { setGuardando(false); }
  }, [idTramite, cargando, actualizar]);

  return { estado, actualizar, guardar, cargando, guardando, error };
}
