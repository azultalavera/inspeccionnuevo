import React, { useEffect, useRef, useState } from "react";
import {
  Alert,
  Box,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  LinearProgress,
  Link,
  Paper,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TablePagination,
  TableRow,
  Typography,
} from "@mui/material";
import {
  CheckCircleOutlineOutlined as CheckCircleOutlineIcon,
  Download as DownloadIcon,
  ErrorOutlineOutlined as ErrorOutlineIcon,
  HelpOutlineOutlined as HelpOutlineIcon,
  InfoOutlined as InfoOutlinedIcon,
  UploadFile as UploadFileIcon,
  FileUpload as FileUploadIcon,
} from "@mui/icons-material";
import {
  descargarLibro,
  generarArchivoErrores,
  generarInformativo,
  generarPlantilla,
  LIMITES,
  nombresDeArchivo,
  procesarArchivo,
  revisionInventario,
  revisionServicios,
} from "./excelEquipamientos";
import { nuevoBorradorImportacion } from "./borradorImportacion";

const AZUL = "#005596";
const CELESTE = "#25ade6";
const VIOLETA = "#8e24aa";
const FILAS_POR_PAGINA = 10;

const BotonesDescarga = ({ onInformativo, onPlantilla, deshabilitado, descargando }) => (
  <Stack direction="row" spacing={1.5} sx={{ flexWrap: "wrap" }} useFlexGap>
    <Button
      variant="contained"
      size="small"
      onClick={onInformativo}
      disabled={deshabilitado || !!descargando}
      sx={{ bgcolor: VIOLETA, fontWeight: "bold", "&:hover": { bgcolor: "#6a1b9a" } }}
    >
      {descargando === "informativo" ? "Generando…" : "DESCARGAR EXCEL INFORMATIVO"}
    </Button>
    <Button
      variant="contained"
      size="small"
      onClick={onPlantilla}
      disabled={deshabilitado || !!descargando}
      sx={{ bgcolor: AZUL, fontWeight: "bold", "&:hover": { bgcolor: "#00386f" } }}
    >
      {descargando === "plantilla" ? "Generando…" : "DESCARGAR PLANTILLA"}
    </Button>
  </Stack>
);

const SelectorArchivo = ({ inputRef, archivo, onSeleccionar, onImportar, procesando }) => (
  <Stack direction="row" spacing={1.5} sx={{ alignItems: "center", flexWrap: "wrap" }} useFlexGap>
    <input
      ref={inputRef}
      type="file"
      accept=".xlsx"
      hidden
      onChange={(e) => onSeleccionar(e.target.files?.[0] ?? null)}
    />
    <Button
      variant="outlined"
      size="small"
      startIcon={<UploadFileIcon />}
      onClick={() => inputRef.current?.click()}
      disabled={procesando}
      sx={{ fontWeight: "bold", bgcolor: "white" }}
    >
      SELECCIONAR ARCHIVO
    </Button>
    <Typography
      variant="body2"
      sx={{ color: archivo ? "#1e293b" : "#94a3b8", fontStyle: archivo ? "normal" : "italic", minWidth: 160 }}
    >
      {archivo ? archivo.name : "Ningún archivo seleccionado"}
    </Typography>
    <Button
      variant="contained"
      size="small"
      startIcon={<FileUploadIcon />}
      onClick={onImportar}
      disabled={!archivo || procesando}
      sx={{ fontWeight: "bold", bgcolor: "#29b6f6", "&:hover": { bgcolor: "#0288d1" } }}
    >
      IMPORTAR
    </Button>
  </Stack>
);

export const ResultadoImportacion = ({ resultado, onIrACargaManual }) => {
  const { nuevos, actualizados, sinCambios, pendientesOmitidos, errores } = resultado;
  const contadores = [
    ["Nuevos", nuevos, "#2e7d32"], ["Actualizados", actualizados, AZUL],
    ["Sin cambios", sinCambios, "#475569"], ["Pendientes omitidos", pendientesOmitidos, "#9a6700"],
    ["Registros con error", errores.length, "#c62828"],
  ];
  return (
    <Stack spacing={1.5}>
      <Typography sx={{ color: AZUL, fontWeight: 700 }}>Resultado de la última importación</Typography>
      {resultado.importadoEn && <Typography variant="caption">{new Date(resultado.importadoEn).toLocaleString("es-AR")}</Typography>}
      <Stack direction="row" sx={{ flexWrap: "wrap" }} useFlexGap spacing={1}>
        {contadores.map(([titulo, cantidad, color]) => (
          <Paper key={titulo} variant="outlined" sx={{ p: 1.5, minWidth: 130, flex: "1 1 130px", borderColor: color }}>
            <Typography sx={{ color, fontSize: "1.4rem", fontWeight: 700 }}>{cantidad}</Typography>
            <Typography variant="body2">{titulo}</Typography>
          </Paper>
        ))}
      </Stack>
      {!!pendientesOmitidos && <Alert severity="warning">Se omitieron {pendientesOmitidos} filas precargadas sin completar. Los equipos obligatorios de esas filas siguen pendientes: revise los faltantes para poder avanzar.</Alert>}
      {!!sinCambios && <Typography variant="body2">{sinCambios} registros ya coincidían con lo declarado y se conservaron.</Typography>}
      {!!errores.length && <Alert severity="error">No se aplicaron los registros con error. Revise los campos indicados; puede descargar esas filas, corregirlas y volver a importarlas.</Alert>}
      <Typography variant="body2" sx={{ color: "#475569" }}>
        Los contadores corresponden a filas del Excel; una fila de Solo existencia puede declarar varias unidades.
      </Typography>
      <Link component="button" variant="body2" onClick={onIrACargaManual} sx={{ fontWeight: 600, alignSelf: "flex-start" }}>Ver el equipamiento y los faltantes en CARGA MANUAL</Link>
    </Stack>
  );
};

export const TablaFilasErroneas = ({ errores }) => {
  const [pagina, setPagina] = useState(0);
  const visibles = errores.slice(pagina * FILAS_POR_PAGINA, (pagina + 1) * FILAS_POR_PAGINA);
  const celdaError = { color: "#d32f2f", fontSize: "0.78rem" };

  return (
    <Box>
      <Typography align="center" sx={{ fontWeight: "bold", fontSize: "1.05rem", my: 1.5, color: "#1e293b" }}>
        Filas erróneas
      </Typography>
      <TableContainer component={Paper} variant="outlined">
        <Table size="small">
          <TableHead>
            <TableRow sx={{ "& th": { color: AZUL, fontWeight: "bold", fontSize: "0.75rem", bgcolor: "#f8fafc" } }}>
              <TableCell>HOJA</TableCell>
              <TableCell align="center">FILA</TableCell>
              <TableCell>ORIGEN</TableCell>
              <TableCell>TIPO DE EQUIPO</TableCell>
              <TableCell>SERIE</TableCell>
              <TableCell>CAMPO</TableCell>
              <TableCell>ERROR</TableCell>
            </TableRow>
          </TableHead>
          <TableBody>
            {visibles.map((e) => (
              <TableRow key={`${e.hoja}-${e.fila}`}>
                <TableCell sx={celdaError}>{e.hoja}</TableCell>
                <TableCell align="center" sx={celdaError}>
                  {e.fila}
                </TableCell>
                <TableCell sx={celdaError}>{e.origen}</TableCell>
                <TableCell sx={celdaError}>{e.tipo}</TableCell>
                <TableCell sx={celdaError}>{e.serie}</TableCell>
                <TableCell sx={celdaError}>{e.campo}</TableCell>
                <TableCell sx={{ ...celdaError, fontWeight: 600 }}>{e.error}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </TableContainer>
      {errores.length > FILAS_POR_PAGINA && (
        <TablePagination
          component="div"
          count={errores.length}
          page={pagina}
          onPageChange={(_, p) => setPagina(p)}
          rowsPerPage={FILAS_POR_PAGINA}
          rowsPerPageOptions={[FILAS_POR_PAGINA]}
          labelDisplayedRows={({ from, to, count }) => `${from}–${to} de ${count}`}
        />
      )}
    </Box>
  );
};

const DialogoAyuda = ({ open, onClose }) => (
  <Dialog open={open} onClose={onClose} maxWidth="sm" fullWidth>
    <DialogTitle sx={{ bgcolor: AZUL, color: "white", fontWeight: "bold", textAlign: "center" }}>
      AYUDA: IMPORTAR EQUIPAMIENTO
    </DialogTitle>
    <DialogContent sx={{ pt: "16px !important" }}>
      <Stack component="ol" spacing={1} sx={{ pl: 2.5, m: 0, "& li": { fontSize: "0.9rem" } }}>
        <li>
          Descargue el <b>Excel informativo</b> para ver qué equipamiento pide el trámite en cada origen.
        </li>
        <li>
          Descargue la <b>plantilla</b>: viene precargada con los equipos requeridos y con lo que ya cargó.
        </li>
        <li>
          Complete la hoja <b>MARCA_MODELO_SERIE</b> (una fila por unidad) y la hoja <b>SOLO_EXISTENCIA</b> (una fila por
          equipo, con la cantidad).
        </li>
        <li>
          Seleccione el archivo y presione <b>IMPORTAR</b>. Si hay filas con error, descárguelas, corríjalas y vuelva a
          importar el mismo archivo.
        </li>
        <li>La importación no elimina equipos. Para eliminar, use la pestaña CARGA MANUAL.</li>
        <li>Si modifica Servicios o el equipamiento después de descargar la plantilla, descargue una nueva antes de importar.</li>
        <li>Las filas sin empezar se omiten y los requisitos siguen pendientes. Las filas empezadas deben tener completos los campos obligatorios; PM es opcional.</li>
        <li>GUARDAR BORRADOR conserva una copia del archivo seleccionado y el último resultado. Si edita el Excel fuera de la página, vuelva a seleccionarlo para cargar esa versión.</li>
      </Stack>
    </DialogContent>
    <DialogActions>
      <Button onClick={onClose} variant="contained" sx={{ bgcolor: AZUL }}>
        ENTENDIDO
      </Button>
    </DialogActions>
  </Dialog>
);

/**
 * Pestaña IMPORTAR ARCHIVO del paso Equipamientos (prototipo).
 */
const ImportarEquipamientos = ({
  contexto,
  equiposCargados,
  requisitosListos,
  hayCambiosSinGuardar,
  onGuardarPendientes,
  onImportado,
  onIrACargaManual,
  borrador,
  onActualizarBorrador,
  recuperandoBorrador = false,
  errorBorrador = null,
  guardandoBorrador = false,
}) => {
  const inputRef = useRef(null);
  const [borradorLocal, setBorradorLocal] = useState(nuevoBorradorImportacion);
  const estado = borrador || borradorLocal;
  const actualizar = (cambios) => onActualizarBorrador ? onActualizarBorrador(cambios) : setBorradorLocal((anterior) => ({ ...anterior, ...cambios }));
  const { archivo, errorArchivo, resultado } = estado;
  const setErrorArchivo = (valor) => actualizar({ errorArchivo: valor });
  const setResultado = (valor) => actualizar({ resultado: valor });
  const [procesando, setProcesando] = useState(false);
  useEffect(() => {
    onActualizarBorrador?.({ procesandoImportacion: procesando });
    return () => onActualizarBorrador?.({ procesandoImportacion: false });
  }, [procesando, onActualizarBorrador]);
  const [descargando, setDescargando] = useState(null);
  const [ayudaAbierta, setAyudaAbierta] = useState(false);
  const activo = useRef(true);
  const inventarioActual = useRef(equiposCargados);
  inventarioActual.current = equiposCargados;
  const contextoActual = useRef(contexto);
  contextoActual.current = contexto;
  useEffect(() => { activo.current = true; return () => { activo.current = false; }; }, []);

  const nombres = nombresDeArchivo(contexto.numeroTramite);

  const descargar = async (tipo) => {
    setDescargando(tipo);
    try {
      if (tipo === "informativo") await descargarLibro(await generarInformativo(contexto), nombres.informativo);
      if (tipo === "plantilla") await descargarLibro(await generarPlantilla(contexto, equiposCargados), nombres.plantilla);
      if (tipo === "errores") await descargarLibro(await generarArchivoErrores(contexto, resultado.errores, equiposCargados), nombres.errores);
    } finally {
      setDescargando(null);
    }
  };

  const seleccionar = (file) => {
    if (!file) return;
    if (!file.name.toLowerCase().endsWith(".xlsx") || file.size > LIMITES.maxBytes) {
      setErrorArchivo(`Seleccione un archivo .xlsx de hasta ${LIMITES.maxBytes / 1024 / 1024} MB. Se conserva el archivo anterior.`);
      return;
    }
    actualizar({ archivo: file, errorArchivo: null, resultado: null, guardadoEn: null });
  };

  const importar = async () => {
    if (!archivo) return;
    setProcesando(true);
    setErrorArchivo(null);
    const revisionInicial = revisionInventario(equiposCargados);
    const serviciosIniciales = revisionServicios(contexto);
    try {
      const r = await procesarArchivo(archivo, contexto, equiposCargados);
      if (!activo.current) return;
      if (contextoActual.current.permiteEditar === false || revisionServicios(contextoActual.current) !== serviciosIniciales) {
        setErrorArchivo("Los servicios o los permisos del trámite cambiaron durante la importación. No se aplicó el archivo. Descargue una plantilla actualizada.");
        return;
      }
      if (revisionInventario(inventarioActual.current) !== revisionInicial) {
        setErrorArchivo("El equipamiento cambió durante la importación. No se aplicó el archivo. Descargue una plantilla actualizada.");
        return;
      }
      if (r.errorArchivo) {
        setResultado(null);
        setErrorArchivo(r.errorArchivo);
      } else {
        if (hayCambiosSinGuardar) onGuardarPendientes();
        onImportado(r.equiposCargados, r.controlReimportacion);
        const { equiposCargados: equipos, controlReimportacion: control, ...resumen } = r;
        actualizar({ resultado: { ...resumen, importadoEn: new Date().toISOString() }, errorArchivo: null, guardadoEn: null });
      }
    } catch (err) {
      console.error(err);
      setErrorArchivo("No se pudo procesar el archivo. Intente nuevamente o comuníquese con soporte");
    } finally {
      setProcesando(false);
      if (inputRef.current) inputRef.current.value = "";
    }
  };

  const propsSelector = { inputRef, archivo, onSeleccionar: seleccionar, onImportar: importar, procesando: procesando || recuperandoBorrador || guardandoBorrador };
  const propsDescargas = {
    onInformativo: () => descargar("informativo"),
    onPlantilla: () => descargar("plantilla"),
    deshabilitado: procesando || recuperandoBorrador || !requisitosListos,
    descargando,
  };

  return (
    <Box sx={{ display: "flex", flexDirection: "column", gap: 2 }}>
      <Stack direction="row" sx={{ alignItems: "center" }} spacing={1}>
        <Typography variant="h6" sx={{ fontWeight: "bold", color: CELESTE }}>
          IMPORTAR EQUIPAMIENTO DESDE UN ARCHIVO
        </Typography>
        <Button
          size="small"
          startIcon={<HelpOutlineIcon fontSize="small" />}
          onClick={() => setAyudaAbierta(true)}
          sx={{ fontWeight: "bold", fontSize: "0.75rem" }}
        >
          AYUDA
        </Button>
      </Stack>

      {recuperandoBorrador && <Alert severity="info">Recuperando el archivo y la última importación del borrador…</Alert>}
      {errorBorrador && <Alert severity="warning">{errorBorrador}</Alert>}
      {archivo && !recuperandoBorrador && <Alert severity="info">
        <Typography variant="body2"><b>Archivo del borrador:</b> {archivo.name}</Typography>
        <Typography variant="body2">{estado.guardadoEn ? `Guardado el ${new Date(estado.guardadoEn).toLocaleString("es-AR")}. Puede volver a importarlo sin seleccionarlo de nuevo.` : "Presione GUARDAR BORRADOR para conservar este archivo y el resultado al salir."}</Typography>
        <Typography variant="body2">Si selecciona otro Excel y guarda el borrador, ese archivo reemplaza al anterior. Seleccionarlo no importa ni elimina equipos.</Typography>
        <Typography variant="body2">Se conserva una copia del archivo seleccionado. Si lo modifica en Excel, vuelva a seleccionarlo para cargar esa versión.</Typography>
        <Link component="button" variant="body2" onClick={() => {
          const url = URL.createObjectURL(archivo);
          const enlace = document.createElement("a"); enlace.href = url; enlace.download = archivo.name; enlace.click();
          setTimeout(() => URL.revokeObjectURL(url), 1000);
        }}>Descargar este archivo</Link>
      </Alert>}

      {hayCambiosSinGuardar && (
        <Alert severity="warning">Tiene cambios manuales. Descargue una plantilla actualizada: si utiliza una anterior a esos cambios, no se importará.</Alert>
      )}

      {!resultado && (
        <Paper variant="outlined" sx={{ p: 3, display: "flex", flexDirection: "column", gap: 2.5, alignItems: "center" }}>
          <Box sx={{ width: "100%", bgcolor: "#e3f2fd", border: "1px solid #90caf9", borderRadius: 1.5, p: 2 }}>
            <Typography variant="body2" sx={{ color: "#0d47a1", display: "flex", alignItems: "center", gap: 1, mb: 2 }}>
              <InfoOutlinedIcon fontSize="small" />
              Recuerde que el archivo Excel debe respetar el formato de la plantilla, que puede descargar a continuación.
            </Typography>
            <Box sx={{ display: "flex", justifyContent: "center" }}>
              <BotonesDescarga {...propsDescargas} />
            </Box>
          </Box>

          <Alert severity="info" icon={<InfoOutlinedIcon fontSize="small" />} sx={{ py: 0 }}>
            Solo se aceptan archivos con extensión .xlsx (máximo {LIMITES.maxBytes / 1024 / 1024} MB y {LIMITES.maxFilas}{" "}
            registros).
          </Alert>
          <SelectorArchivo {...propsSelector} />
        </Paper>
      )}

      {procesando && (
        <Box>
          <Typography variant="body2" sx={{ color: AZUL, fontWeight: 600, mb: 0.5 }}>
            Procesando archivo…
          </Typography>
          <LinearProgress />
        </Box>
      )}

      {errorArchivo && <Alert severity="error">{errorArchivo}</Alert>}

      {resultado && (
        <Paper variant="outlined" sx={{ p: 2.5, display: "flex", flexDirection: "column", gap: 1 }}>
          <ResultadoImportacion resultado={resultado} onIrACargaManual={onIrACargaManual} />
          {resultado.errores.length > 0 && <TablaFilasErroneas key={resultado.errores.length} errores={resultado.errores} />}

          {/* Barra de botones (Documento de estilo, "Importación de recursos") */}
          <Box
            sx={{
              mt: 2,
              p: 1.5,
              bgcolor: "#e1f5fe",
              borderRadius: 1.5,
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 2,
              flexWrap: "wrap",
            }}
          >
            <Stack direction="row" spacing={1.5} alignItems="center">
              <InfoOutlinedIcon sx={{ color: AZUL }} />
              <BotonesDescarga {...propsDescargas} />
            </Stack>
            <Stack direction="row" spacing={1.5} alignItems="center" flexWrap="wrap" useFlexGap>
              <SelectorArchivo {...propsSelector} />
              {resultado.errores.length > 0 && (
                <Stack alignItems="center" spacing={0.25}>
                  <Typography variant="caption" sx={{ color: AZUL, display: "flex", alignItems: "center", gap: 0.5 }}>
                    <DownloadIcon sx={{ fontSize: 16 }} /> Descargar registros con error
                  </Typography>
                  <Button
                    variant="contained"
                    size="small"
                    onClick={() => descargar("errores")}
                    disabled={procesando || !!descargando}
                    sx={{ fontWeight: "bold", bgcolor: "#1976d2" }}
                  >
                    {descargando === "errores" ? "Generando…" : "DESCARGAR"}
                  </Button>
                </Stack>
              )}
            </Stack>
          </Box>
        </Paper>
      )}

      <DialogoAyuda open={ayudaAbierta} onClose={() => setAyudaAbierta(false)} />
    </Box>
  );
};

export default ImportarEquipamientos;
