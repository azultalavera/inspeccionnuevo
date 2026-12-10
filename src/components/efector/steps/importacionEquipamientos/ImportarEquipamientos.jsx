import React, { useEffect, useMemo, useRef, useState } from "react";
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
  Tab,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TablePagination,
  TableRow,
  Tabs,
  Typography,
} from "@mui/material";
import {
  CheckCircleOutlineOutlined as CheckCircleOutlineIcon,
  DeleteOutlineOutlined as DeleteOutlineIcon,
  Download as DownloadIcon,
  ErrorOutlineOutlined as ErrorOutlineIcon,
  HelpOutlineOutlined as HelpOutlineIcon,
  InfoOutlined as InfoOutlinedIcon,
  UploadFile as UploadFileIcon,
  FileUpload as FileUploadIcon,
} from "@mui/icons-material";
import {
  archivosImportados,
  quitarImportacion,
  descargarLibro,
  generarArchivoNoProcesados,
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

// Aviso de servicios que cambiaron desde que se descargó la plantilla.
const textoCambiosServicios = ({ agregados = [], quitados = [], cantidades = [] }) => [
  agregados.length ? `se agregó ${agregados.join(", ")}` : null,
  quitados.length ? `se quitó ${quitados.join(", ")}` : null,
  ...cantidades.map((c) => `${c.nombre} pasó de ${c.antes} a ${c.ahora}`),
].filter(Boolean).join("; ");

const SelectorArchivo = ({ inputRef, archivo, onSeleccionar, onImportar, procesando }) => (
  <Stack direction="row" spacing={1.5} sx={{ alignItems: "center", flexWrap: "wrap" }} useFlexGap>
    <input
      ref={inputRef}
      type="file"
      accept=".xlsx"
      hidden
      onChange={(e) => { onSeleccionar(e.target.files?.[0] ?? null); e.target.value = ""; }}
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

export const ResultadoImportacion = ({ resultado, onIrACargaManual, onDescargarNoProcesados, descargando }) => {
  const { nuevos, actualizados, sinCambios, errores, repetidos = [], cambiosServicios } = resultado;
  // Cada recuadro dice qué cuenta: así se entiende cuándo una fila es un equipo nuevo y cuándo actualiza uno cargado.
  const contadores = [
    ["Nuevos", nuevos, "#2e7d32", "Filas que se cargaron como equipos nuevos"],
    ["Actualizados", actualizados, AZUL, "Filas de equipos ya cargados que usted modificó"],
    ["Sin cambios", sinCambios, "#475569", "Filas de equipos ya cargados que no cambiaron"],
    ["Con errores", errores.length, "#c62828", "Filas que no se cargaron por un error"],
    ["Repetidos", repetidos.length, "#6a1b9a", "Filas iguales a otro equipo: no se cargaron"],
  ];
  const hayNoProcesados = errores.length + repetidos.length > 0;
  return (
    <Stack spacing={1.5}>
      <Typography sx={{ color: AZUL, fontWeight: 700 }}>Resultado de la última importación</Typography>
      {resultado.importadoEn && <Typography variant="caption">{new Date(resultado.importadoEn).toLocaleString("es-AR")}</Typography>}
      <Stack direction="row" sx={{ flexWrap: "wrap" }} useFlexGap spacing={1}>
        {contadores.map(([titulo, cantidad, color, detalle]) => (
          <Paper key={titulo} variant="outlined" sx={{ p: 1.5, minWidth: 130, flex: "1 1 130px", borderColor: color }}>
            <Typography sx={{ color, fontSize: "1.4rem", fontWeight: 700 }}>{cantidad}</Typography>
            <Typography variant="body2" sx={{ fontWeight: 600 }}>{titulo}</Typography>
            <Typography variant="caption" sx={{ color: "text.secondary", display: "block", lineHeight: 1.3 }}>{detalle}</Typography>
          </Paper>
        ))}
      </Stack>
      {cambiosServicios && (
        <Alert severity="info">
          Los servicios cambiaron desde que descargó la plantilla: {textoCambiosServicios(cambiosServicios)}.
          Las filas de orígenes que ya no están declarados no se cargaron. Para tener las filas precargadas al día, descargue una plantilla nueva.
        </Alert>
      )}
      {/* Un solo mensaje con qué hacer; los números están en los recuadros. */}
      {hayNoProcesados ? (
        <Alert
          severity="warning"
          action={(
            <Button color="inherit" size="small" startIcon={<DownloadIcon />} onClick={onDescargarNoProcesados} disabled={!!descargando} sx={{ fontWeight: "bold", whiteSpace: "nowrap" }}>
              {descargando === "noProcesados" ? "Generando…" : "DESCARGAR FILAS NO PROCESADAS"}
            </Button>
          )}
        >
          Hay filas que no se cargaron. Descárguelas, corríjalas según la columna MOTIVO y vuelva a importar ese archivo.
          Lo que ya se cargó se conserva.
        </Alert>
      ) : (
        <Alert severity="success">Se cargaron todas las filas con datos. En el panel ORÍGENES puede ver qué falta completar.</Alert>
      )}
      <Link component="button" variant="body2" onClick={onIrACargaManual} sx={{ fontWeight: 600, alignSelf: "flex-start" }}>Ver el equipamiento y los faltantes en CARGA MANUAL</Link>
    </Stack>
  );
};

const encabezadoTabla = { "& th": { color: AZUL, fontWeight: "bold", fontSize: "0.75rem", bgcolor: "#f8fafc" } };

export const TablaRepetidos = ({ repetidos }) => {
  const [pagina, setPagina] = useState(0);
  const visibles = repetidos.slice(pagina * FILAS_POR_PAGINA, (pagina + 1) * FILAS_POR_PAGINA);
  const celda = { color: "#6a1b9a", fontSize: "0.78rem" };
  return (
    <Box>
      <TableContainer component={Paper} variant="outlined">
        <Table size="small">
          <TableHead>
            <TableRow sx={encabezadoTabla}>
              <TableCell>HOJA</TableCell>
              <TableCell align="center">FILA</TableCell>
              <TableCell>ORIGEN</TableCell>
              <TableCell>TIPO DE EQUIPO</TableCell>
              <TableCell>MARCA</TableCell>
              <TableCell>MODELO</TableCell>
              <TableCell>SERIE</TableCell>
              <TableCell>IGUAL A</TableCell>
            </TableRow>
          </TableHead>
          <TableBody>
            {visibles.map((r) => (
              <TableRow key={`${r.hoja}-${r.fila}`}>
                <TableCell sx={celda}>{r.hoja}</TableCell>
                <TableCell align="center" sx={celda}>{r.fila}</TableCell>
                <TableCell sx={celda}>{r.origen}</TableCell>
                <TableCell sx={celda}>{r.tipo}</TableCell>
                <TableCell sx={celda}>{r.marca}</TableCell>
                <TableCell sx={celda}>{r.modelo}</TableCell>
                <TableCell sx={celda}>{r.serie}</TableCell>
                <TableCell sx={{ ...celda, fontWeight: 600 }}>{r.igualA}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </TableContainer>
      {repetidos.length > FILAS_POR_PAGINA && (
        <TablePagination
          component="div"
          count={repetidos.length}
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

/** Solapas del resultado: equipos con errores y equipos repetidos. Ninguno de los dos se cargó. */
export const SolapasNoCargados = ({ errores, repetidos = [] }) => {
  const [solapa, setSolapa] = useState(errores.length ? 0 : 1);
  if (!errores.length && !repetidos.length) return null;
  return (
    <Box sx={{ mt: 1 }}>
      <Typography align="center" sx={{ fontWeight: "bold", fontSize: "1.05rem", my: 1, color: "#1e293b" }}>
        Equipos que no se cargaron
      </Typography>
      <Tabs value={solapa} onChange={(_, v) => setSolapa(v)} sx={{ mb: 1.5, borderBottom: 1, borderColor: "divider" }}>
        <Tab label={`CON ERRORES (${errores.length})`} sx={{ fontWeight: "bold" }} />
        <Tab label={`REPETIDOS (${repetidos.length})`} sx={{ fontWeight: "bold" }} />
      </Tabs>
      {solapa === 0 && (errores.length
        ? <TablaFilasErroneas errores={errores} />
        : <Typography variant="body2" sx={{ color: "#475569" }}>No hay equipos con errores.</Typography>)}
      {solapa === 1 && (repetidos.length
        ? <TablaRepetidos repetidos={repetidos} />
        : <Typography variant="body2" sx={{ color: "#475569" }}>No hay equipos repetidos.</Typography>)}
    </Box>
  );
};

export const TablaFilasErroneas = ({ errores }) => {
  const [pagina, setPagina] = useState(0);
  const visibles = errores.slice(pagina * FILAS_POR_PAGINA, (pagina + 1) * FILAS_POR_PAGINA);
  const celdaError = { color: "#d32f2f", fontSize: "0.78rem" };

  return (
    <Box>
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
        <li>Guarde el archivo como .xlsx, presione <b>SELECCIONAR ARCHIVO</b>, elíjalo y presione <b>IMPORTAR</b>.</li>
        <li>
          Si hay filas que no se cargaron (con error o repetidas), presione <b>DESCARGAR FILAS NO PROCESADAS</b>: es un
          Excel con solo esas filas y la columna MOTIVO al final. Corríjalas y vuelva a importar ese archivo.
        </li>
        <li>Las filas vacías no se importan ni se cuentan. Lo que falte cargar se ve en el panel ORÍGENES.</li>
        <li>
          Cada fila es un equipo. Si edita la fila de un equipo ya cargado, al importar se <b>actualiza</b> ese equipo; si
          completa una fila vacía o agrega una fila, se carga como equipo <b>nuevo</b>. Para corregir un equipo, edite su fila;
          no la copie.
        </li>
        <li>La importación no elimina equipos. Para eliminar un equipo, use la pestaña CARGA MANUAL.</li>
        <li>
          Si se equivocó de archivo, presione <b>BORRAR</b> en la lista <b>ARCHIVOS IMPORTADOS</b>: se borran los equipos
          que se cargaron con ese archivo. Los que ya estaban cargados y el archivo modificó no vuelven a sus datos anteriores.
        </li>
        <li>La guía paso a paso completa está en la hoja INSTRUCCIONES de la plantilla y del Excel informativo.</li>
        <li>GUARDAR BORRADOR conserva los equipos ya importados, pero no el archivo seleccionado ni el último resultado: al volver al trámite, seleccione el Excel otra vez para importarlo.</li>
      </Stack>
    </DialogContent>
    <DialogActions>
      <Button onClick={onClose} variant="contained" sx={{ bgcolor: AZUL }}>
        ENTENDIDO
      </Button>
    </DialogActions>
  </Dialog>
);

const fechaHora = (iso) => (iso ? new Date(iso).toLocaleString("es-AR", { dateStyle: "short", timeStyle: "short" }) : "—");
const equiposTexto = (n) => `${n} ${n === 1 ? "equipo" : "equipos"}`;
const porOrigenTexto = (unidades) => Object.entries(unidades.reduce((acc, u) => ({ ...acc, [u.origen]: (acc[u.origen] || 0) + 1 }), {}))
  .map(([origen, n]) => `${origen}: ${n}`).join(" · ");

/** Archivos con equipos cargados en el trámite; cada uno se puede borrar junto con sus equipos. */
const ArchivosImportados = ({ archivos, onBorrar, deshabilitado }) => (
  <Paper variant="outlined" sx={{ p: 2 }}>
    <Typography variant="subtitle2" sx={{ fontWeight: "bold", color: AZUL, mb: 0.5 }}>ARCHIVOS IMPORTADOS</Typography>
    <Typography variant="body2" sx={{ color: "text.secondary", mb: 1 }}>
      Si se equivocó de archivo, bórrelo: se borran los equipos que se cargaron con él.
    </Typography>
    <TableContainer>
      <Table size="small">
        <TableHead>
          <TableRow>
            {["ARCHIVO", "IMPORTADO EL", "EQUIPOS CARGADOS", ""].map((t) => (
              <TableCell key={t} sx={{ fontWeight: "bold", fontSize: "0.75rem", color: AZUL }}>{t}</TableCell>
            ))}
          </TableRow>
        </TableHead>
        <TableBody>
          {archivos.map((a) => (
            <TableRow key={a.id} data-importacion={a.id}>
              <TableCell sx={{ fontSize: "0.8rem" }}>{a.archivo}</TableCell>
              <TableCell sx={{ fontSize: "0.8rem", whiteSpace: "nowrap" }}>{fechaHora(a.fecha)}</TableCell>
              <TableCell sx={{ fontSize: "0.8rem" }}>
                {equiposTexto(a.equipos)}
                <Typography variant="caption" component="div" sx={{ color: "text.secondary" }}>{porOrigenTexto(a.unidades)}</Typography>
              </TableCell>
              <TableCell align="right">
                <Button size="small" color="error" variant="outlined" startIcon={<DeleteOutlineIcon fontSize="small" />}
                  disabled={deshabilitado} onClick={() => onBorrar(a)} sx={{ fontWeight: "bold", fontSize: "0.72rem" }}>
                  BORRAR
                </Button>
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </TableContainer>
  </Paper>
);

const DialogoBorrarArchivo = ({ archivo, onCancelar, onConfirmar }) => (
  <Dialog open={!!archivo} onClose={onCancelar} maxWidth="sm" fullWidth>
    <DialogTitle sx={{ fontWeight: "bold", color: "#c62828" }}>¿Borrar el archivo importado?</DialogTitle>
    {archivo && (
      <DialogContent sx={{ display: "flex", flexDirection: "column", gap: 1.5 }}>
        <Typography variant="body2">
          {archivo.fecha ? (
            <>Se borrarán los <b>{equiposTexto(archivo.equipos)}</b> que se cargaron con <b>{archivo.archivo}</b> (importado el{" "}
            {fechaHora(archivo.fecha)}), incluidos los que después se editaron en CARGA MANUAL.</>
          ) : (
            <>Se borrarán los <b>{equiposTexto(archivo.equipos)}</b> que se importaron antes de que el sistema registrara de qué
            archivo viene cada equipo. Los equipos cargados en CARGA MANUAL no se borran.</>
          )}
        </Typography>
        <Typography variant="body2" sx={{ color: "text.secondary" }}>{porOrigenTexto(archivo.unidades)}</Typography>
        <Typography variant="body2">
          Los equipos que ya estaban cargados y este archivo modificó no se borran ni vuelven a sus datos anteriores.
        </Typography>
        <Alert severity="warning" sx={{ py: 0 }}>
          Esta acción no se puede deshacer. Para volver a cargar esos equipos, importe el archivo otra vez.
        </Alert>
      </DialogContent>
    )}
    <DialogActions>
      <Button onClick={onCancelar}>CANCELAR</Button>
      <Button onClick={onConfirmar} variant="contained" color="error" startIcon={<DeleteOutlineIcon />}>BORRAR</Button>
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
  const { archivo, archivoAnterior, errorArchivo, resultado } = estado;
  const setErrorArchivo = (valor) => actualizar({ errorArchivo: valor });

  const [procesando, setProcesando] = useState(false);
  useEffect(() => {
    onActualizarBorrador?.({ procesandoImportacion: procesando });
    return () => onActualizarBorrador?.({ procesandoImportacion: false });
  }, [procesando, onActualizarBorrador]);
  const [descargando, setDescargando] = useState(null);
  const [ayudaAbierta, setAyudaAbierta] = useState(false);
  const [avisoDescarga, setAvisoDescarga] = useState(null);
  const [archivoABorrar, setArchivoABorrar] = useState(null);
  const [avisoBorrado, setAvisoBorrado] = useState(null);
  const importados = useMemo(() => archivosImportados(equiposCargados), [equiposCargados]);

  const borrarArchivo = () => {
    const a = archivoABorrar;
    setArchivoABorrar(null);
    if (!a || contexto.permiteEditar === false) return;
    if (hayCambiosSinGuardar) onGuardarPendientes();
    onImportado(quitarImportacion(equiposCargados, a.id));
    // Si es el archivo seleccionado o el de la última importación, también se quitan el archivo y su resultado.
    if (resultado?.importacion?.id === a.id || (a.fecha && archivo?.name === a.archivo))
      actualizar({ resultado: null, archivo: null, archivoAnterior: null, errorArchivo: null });
    setAvisoBorrado(`Se borró el archivo ${a.archivo} y los ${equiposTexto(a.equipos)} que se cargaron con él.`);
  };
  const activo = useRef(true);
  const inventarioActual = useRef(equiposCargados);
  inventarioActual.current = equiposCargados;
  const contextoActual = useRef(contexto);
  contextoActual.current = contexto;
  useEffect(() => { activo.current = true; return () => { activo.current = false; }; }, []);

  const nombres = nombresDeArchivo(contexto.numeroTramite);

  const descargar = async (tipo) => {
    setDescargando(tipo);
    setAvisoDescarga(null);
    try {
      if (tipo === "informativo") await descargarLibro(await generarInformativo(contexto), nombres.informativo);
      if (tipo === "plantilla") await descargarLibro(await generarPlantilla(contexto, equiposCargados), nombres.plantilla);
      if (tipo === "noProcesados") await descargarLibro(await generarArchivoNoProcesados(contexto, resultado), nombres.noProcesados);
    } catch (err) {
      console.error(err);
      setAvisoDescarga("No se pudo generar el archivo. Intente nuevamente; no hace falta volver a importar.");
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
    setAvisoDescarga(null);
    setAvisoBorrado(null);
    // Se recuerda el archivo anterior: si el nuevo se rechaza entero, se vuelve a ese.
    actualizar({ archivo: file, archivoAnterior: archivo || null, errorArchivo: null, resultado: null });
  };

  const importar = async () => {
    if (!archivo) { setErrorArchivo("Seleccione un archivo Excel para importar equipamientos."); return; }
    setProcesando(true);
    setErrorArchivo(null);
    const revisionInicial = revisionInventario(equiposCargados);
    const serviciosIniciales = revisionServicios(contexto);
    try {
      const r = await procesarArchivo(archivo, contexto, equiposCargados);
      if (!activo.current) return;
      if (contextoActual.current.permiteEditar === false || revisionServicios(contextoActual.current) !== serviciosIniciales) {
        setErrorArchivo("Los servicios o los permisos del trámite cambiaron durante la importación. No se aplicó el archivo. Vuelva a importarlo.");
        return;
      }
      if (revisionInventario(inventarioActual.current) !== revisionInicial) {
        setErrorArchivo("El equipamiento cambió durante la importación. No se aplicó el archivo. Vuelva a importarlo.");
        return;
      }
      if (r.errorArchivo) {
        actualizar({
          resultado: null,
          archivo: archivoAnterior || archivo,
          archivoAnterior: null,
          errorArchivo: `${archivo.name}: ${r.errorArchivo.replace(/\.$/, "")}. No se procesó ninguna fila del archivo.${archivoAnterior ? ` Se conserva el archivo seleccionado anteriormente (${archivoAnterior.name}).` : ""}`,
        });
      } else {
        if (hayCambiosSinGuardar) onGuardarPendientes();
        onImportado(r.equiposCargados);
        const { equiposCargados: equipos, ...resumen } = r;
        actualizar({ resultado: { ...resumen, importadoEn: new Date().toISOString() }, archivoAnterior: null, errorArchivo: null });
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

      {avisoDescarga && <Alert severity="warning">{avisoDescarga}</Alert>}
      {avisoBorrado && <Alert severity="success" onClose={() => setAvisoBorrado(null)}>{avisoBorrado}</Alert>}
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
          <ResultadoImportacion resultado={resultado} onIrACargaManual={onIrACargaManual}
            onDescargarNoProcesados={() => descargar("noProcesados")} descargando={descargando} />
          <SolapasNoCargados key={resultado.importadoEn} errores={resultado.errores} repetidos={resultado.repetidos} />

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
            <Stack direction="row" spacing={1.5} sx={{ alignItems: "center" }}>
              <InfoOutlinedIcon sx={{ color: AZUL }} />
              <BotonesDescarga {...propsDescargas} />
            </Stack>
            <Stack direction="row" spacing={1.5} sx={{ alignItems: "center", flexWrap: "wrap" }} useFlexGap>
              <SelectorArchivo {...propsSelector} />
            </Stack>
          </Box>
        </Paper>
      )}

      {importados.length > 0 && (
        <ArchivosImportados archivos={importados} onBorrar={setArchivoABorrar}
          deshabilitado={procesando || recuperandoBorrador || guardandoBorrador || contexto.permiteEditar === false} />
      )}
      <DialogoBorrarArchivo archivo={archivoABorrar} onCancelar={() => setArchivoABorrar(null)} onConfirmar={borrarArchivo} />

      <DialogoAyuda open={ayudaAbierta} onClose={() => setAyudaAbierta(false)} />
    </Box>
  );
};

export default ImportarEquipamientos;
