import React, { useRef, useState } from "react";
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
} from "./excelEquipamientos";

const AZUL = "#005596";
const CELESTE = "#25ade6";
const VIOLETA = "#8e24aa";
const FILAS_POR_PAGINA = 10;

const BotonesDescarga = ({ onInformativo, onPlantilla, deshabilitado, descargando }) => (
  <Stack direction="row" spacing={1.5} flexWrap="wrap" useFlexGap>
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
  <Stack direction="row" spacing={1.5} alignItems="center" flexWrap="wrap" useFlexGap>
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

const ResultadoImportacion = ({ resultado, onIrACargaManual }) => {
  const { importados, omitidos, errores } = resultado;
  const sinCambios = importados === 0 && errores.length === 0;

  const cajaVerde = (texto) => (
    <Alert icon={<CheckCircleOutlineIcon />} severity="success" sx={{ flex: 1, alignItems: "center" }}>
      {texto}
    </Alert>
  );
  const cajaRoja = (texto) => (
    <Alert icon={<ErrorOutlineIcon />} severity="error" sx={{ flex: 1, alignItems: "center" }}>
      {texto}
    </Alert>
  );

  return (
    <Stack spacing={1}>
      <Stack direction={{ xs: "column", md: "row" }} spacing={1.5}>
        {sinCambios && (
          <Alert severity="info" sx={{ flex: 1 }}>
            El archivo no tiene cambios respecto de lo ya cargado en el trámite.
          </Alert>
        )}
        {!sinCambios &&
          errores.length === 0 &&
          cajaVerde(`Se importaron correctamente todos los registros de equipamiento (${importados})`)}
        {importados > 0 && errores.length > 0 && cajaVerde(`Se importaron correctamente ${importados} registros de equipamiento`)}
        {errores.length > 0 && cajaRoja(`No se pudieron importar ${errores.length} registros de equipamiento`)}
      </Stack>
      <Typography variant="body2" sx={{ color: "#475569", display: "flex", alignItems: "center", gap: 0.75 }}>
        <InfoOutlinedIcon fontSize="small" sx={{ color: "#64748b" }} />
        <span>
          {omitidos > 0 && `Se omitieron ${omitidos} filas sin completar o sin cambios. `}
          {importados > 0 && "Los registros importados ya quedaron guardados en el trámite. "}
          <Link component="button" variant="body2" onClick={onIrACargaManual} sx={{ fontWeight: 600, verticalAlign: "baseline" }}>
            Ver el equipamiento en CARGA MANUAL
          </Link>
        </span>
      </Typography>
    </Stack>
  );
};

const TablaFilasErroneas = ({ errores }) => {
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
      <Typography variant="caption" sx={{ color: "#94a3b8", display: "block", mb: 1.5 }}>
        Texto provisorio: lo define el cliente (P7).
      </Typography>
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
}) => {
  const inputRef = useRef(null);
  const [archivo, setArchivo] = useState(null);
  const [procesando, setProcesando] = useState(false);
  const [descargando, setDescargando] = useState(null);
  const [errorArchivo, setErrorArchivo] = useState(null);
  const [resultado, setResultado] = useState(null);
  const [ayudaAbierta, setAyudaAbierta] = useState(false);

  const nombres = nombresDeArchivo(contexto.numeroTramite);

  const descargar = async (tipo) => {
    setDescargando(tipo);
    try {
      if (tipo === "informativo") await descargarLibro(await generarInformativo(contexto), nombres.informativo);
      if (tipo === "plantilla") await descargarLibro(await generarPlantilla(contexto, equiposCargados), nombres.plantilla);
      if (tipo === "errores") await descargarLibro(await generarArchivoErrores(contexto, resultado.errores), nombres.errores);
    } finally {
      setDescargando(null);
    }
  };

  const seleccionar = (file) => {
    setArchivo(file);
    setErrorArchivo(null);
  };

  const importar = async () => {
    if (!archivo) return;
    setProcesando(true);
    setErrorArchivo(null);
    try {
      if (hayCambiosSinGuardar) onGuardarPendientes();
      // Pequeña pausa para que se vea "Procesando archivo…" en el prototipo
      await new Promise((r) => setTimeout(r, 400));
      const r = await procesarArchivo(archivo, contexto, equiposCargados);
      if (r.errorArchivo) {
        setErrorArchivo(r.errorArchivo);
      } else {
        onImportado(r.equiposCargados);
        setResultado(r);
        setArchivo(null);
      }
    } catch (err) {
      console.error(err);
      setErrorArchivo("No se pudo procesar el archivo. Intente nuevamente o comuníquese con soporte");
    } finally {
      setProcesando(false);
      if (inputRef.current) inputRef.current.value = "";
    }
  };

  const propsSelector = { inputRef, archivo, onSeleccionar: seleccionar, onImportar: importar, procesando };
  const propsDescargas = {
    onInformativo: () => descargar("informativo"),
    onPlantilla: () => descargar("plantilla"),
    deshabilitado: procesando || !requisitosListos,
    descargando,
  };

  return (
    <Box sx={{ display: "flex", flexDirection: "column", gap: 2 }}>
      <Stack direction="row" alignItems="center" spacing={1}>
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

      {hayCambiosSinGuardar && (
        <Alert severity="warning">Tiene cambios sin guardar. Se guardarán antes de importar el archivo.</Alert>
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
