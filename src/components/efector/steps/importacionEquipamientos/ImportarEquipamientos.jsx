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
  Download as DownloadIcon,
  HelpOutlineOutlined as HelpOutlineIcon,
  InfoOutlined as InfoOutlinedIcon,
  UploadFile as UploadFileIcon,
  FileUpload as FileUploadIcon,
} from "@mui/icons-material";
import {
  descargarLibro,
  generarArchivoNoProcesadas,
  generarInformativo,
  generarPlantilla,
  LIMITES,
  MENSAJES_ARCHIVO,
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

const encabezadoTabla = { "& th": { color: AZUL, fontWeight: "bold", fontSize: "0.75rem", bgcolor: "#f8fafc" } };

/** Tabla paginada de filas del resultado. columnas: [encabezado, campo, { centrado, destacado }]. */
const TablaDeFilas = ({ filas, columnas, color }) => {
  const [pagina, setPagina] = useState(0);
  const visibles = filas.slice(pagina * FILAS_POR_PAGINA, (pagina + 1) * FILAS_POR_PAGINA);
  const celda = { color, fontSize: "0.78rem" };
  return (
    <Box>
      <TableContainer component={Paper} variant="outlined">
        <Table size="small">
          <TableHead>
            <TableRow sx={encabezadoTabla}>
              {columnas.map(([titulo, , op = {}]) => (
                <TableCell key={titulo} align={op.centrado ? "center" : "left"}>{titulo}</TableCell>
              ))}
            </TableRow>
          </TableHead>
          <TableBody>
            {visibles.map((f) => (
              <TableRow key={`${f.hoja}-${f.fila}`}>
                {columnas.map(([titulo, campo, op = {}]) => (
                  <TableCell key={titulo} align={op.centrado ? "center" : "left"} sx={op.destacado ? { ...celda, fontWeight: 600 } : celda}>
                    {f[campo]}
                  </TableCell>
                ))}
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </TableContainer>
      {filas.length > FILAS_POR_PAGINA && (
        <TablePagination
          component="div"
          count={filas.length}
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

const COLUMNAS_FILA = [["HOJA", "hoja"], ["FILA", "fila", { centrado: true }], ["TIPO DE ORIGEN", "tipoOrigen"], ["ORIGEN", "origen"], ["TIPO DE EQUIPO", "tipo"]];
const COLUMNAS_NUEVOS = [...COLUMNAS_FILA, ["MARCA", "marca"], ["MODELO", "modelo"], ["SERIE", "serie"], ["CONDICIÓN", "condicion"],
  ["NÚMERO DE PM", "pm"], ["CANTIDAD", "cantidad", { centrado: true }]];
const COLUMNAS_ERRORES = [...COLUMNAS_FILA, ["SERIE", "serie"], ["CAMPO", "campo"], ["ERROR", "error", { destacado: true }]];
const COLUMNAS_REPETIDOS = [...COLUMNAS_FILA, ["MARCA", "marca"], ["MODELO", "modelo"], ["SERIE", "serie"], ["IGUAL A", "igualA", { destacado: true }]];

export const TablaNuevos = ({ nuevos }) => <TablaDeFilas filas={nuevos} columnas={COLUMNAS_NUEVOS} color="#1b5e20" />;
export const TablaFilasErroneas = ({ errores }) => <TablaDeFilas filas={errores} columnas={COLUMNAS_ERRORES} color="#d32f2f" />;
export const TablaRepetidos = ({ repetidos }) => <TablaDeFilas filas={repetidos} columnas={COLUMNAS_REPETIDOS} color="#6a1b9a" />;

/**
 * Resultado de la importación: cada fila con datos se cargó (nueva), tiene un error o está repetida.
 * Cada recuadro lleva a la solapa con el detalle de esas filas.
 */
export const ResultadoImportacion = ({ resultado, onDescargarNoProcesadas, descargando }) => {
  const { nuevos = [], errores = [], repetidos = [], cambiosServicios } = resultado;
  const solapas = [
    { titulo: "Nuevos", solapa: "NUEVOS", filas: nuevos, color: "#2e7d32", detalle: "Filas que se cargaron como equipos nuevos",
      vacio: "No se cargó ningún equipo nuevo.", tabla: <TablaNuevos nuevos={nuevos} /> },
    { titulo: "Con errores", solapa: "CON ERRORES", filas: errores, color: "#c62828", detalle: "Filas que no se cargaron por un error",
      vacio: "No hay filas con errores.", tabla: <TablaFilasErroneas errores={errores} /> },
    { titulo: "Repetidos", solapa: "REPETIDOS", filas: repetidos, color: "#6a1b9a", detalle: "Filas iguales a un equipo ya cargado o a otra fila del archivo",
      vacio: "No hay filas repetidas.", tabla: <TablaRepetidos repetidos={repetidos} /> },
  ];
  const [solapa, setSolapa] = useState(errores.length ? 1 : repetidos.length ? 2 : 0);
  const botonNoProcesadas = (
    <Button color="inherit" size="small" startIcon={<DownloadIcon />} onClick={onDescargarNoProcesadas} disabled={!!descargando}
      sx={{ fontWeight: "bold", whiteSpace: "nowrap" }}>
      {descargando === "noProcesadas" ? "Generando…" : "DESCARGAR FILAS NO PROCESADAS"}
    </Button>
  );
  return (
    <Stack spacing={1.5}>
      <Typography sx={{ color: AZUL, fontWeight: 700 }}>Resultado de la última importación</Typography>
      <Stack direction="row" sx={{ flexWrap: "wrap" }} useFlexGap spacing={1}>
        {solapas.map(({ titulo, filas, color, detalle }, i) => (
          <Paper
            key={titulo}
            variant="outlined"
            role="button"
            tabIndex={0}
            aria-pressed={solapa === i}
            onClick={() => setSolapa(i)}
            onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); setSolapa(i); } }}
            sx={{
              p: 1.5, minWidth: 130, flex: "1 1 130px", borderColor: color, cursor: "pointer",
              borderWidth: solapa === i ? 2 : 1, bgcolor: solapa === i ? `${color}0d` : "white",
              "&:hover": { bgcolor: `${color}14` },
            }}
          >
            <Typography sx={{ color, fontSize: "1.4rem", fontWeight: 700 }}>{filas.length}</Typography>
            <Typography variant="body2" sx={{ fontWeight: 600 }}>{titulo}</Typography>
            <Typography variant="caption" sx={{ color: "text.secondary", display: "block", lineHeight: 1.3 }}>{detalle}</Typography>
          </Paper>
        ))}
      </Stack>
      {cambiosServicios && (
        <Alert severity="info">
          Los servicios cambiaron desde que descargó la plantilla: {textoCambiosServicios(cambiosServicios)}.
          Las filas de orígenes que ya no están declarados no se cargaron. Para tener las listas al día, descargue una plantilla nueva.
        </Alert>
      )}
      {/* Un solo aviso con qué hacer (HU 7.6, criterio 13); los números están en los recuadros. */}
      {errores.length || repetidos.length ? (
        <Alert severity="warning" action={botonNoProcesadas}>
          Hay filas con errores o repetidas que no se cargaron. Descargue las filas no procesadas: trae solo esas filas, con el
          motivo de cada una en la columna MOTIVO. Corríjalas e importe ese archivo.
        </Alert>
      ) : (
        <Alert severity="success">Se cargaron todas las filas con datos. En el panel ORÍGENES puede ver qué falta completar.</Alert>
      )}

      <Box sx={{ mt: 1 }}>
        <Typography align="center" sx={{ fontWeight: "bold", fontSize: "1.05rem", my: 1, color: "#1e293b" }}>
          Resumen de equipos
        </Typography>
        <Tabs value={solapa} onChange={(_, v) => setSolapa(v)} sx={{ mb: 1.5, borderBottom: 1, borderColor: "divider" }}>
          {solapas.map((s) => <Tab key={s.solapa} label={`${s.solapa} (${s.filas.length})`} sx={{ fontWeight: "bold" }} />)}
        </Tabs>
        {solapas[solapa].filas.length
          ? solapas[solapa].tabla
          : <Typography variant="body2" sx={{ color: "#475569" }}>{solapas[solapa].vacio}</Typography>}
      </Box>
    </Stack>
  );
};

const DialogoAyuda = ({ open, onClose }) => (
  <Dialog open={open} onClose={onClose} maxWidth="sm" fullWidth>
    <DialogTitle sx={{ bgcolor: AZUL, color: "white", fontWeight: "bold", textAlign: "center" }}>
      AYUDA: IMPORTAR EQUIPAMIENTO
    </DialogTitle>
    <DialogContent sx={{ pt: "16px !important" }}>
      <Stack component="ol" spacing={1} sx={{ pl: 2.5, m: 0, "& li": { fontSize: "0.9rem" } }}>
        <li>Descargue el <b>Excel informativo</b> para ver qué equipamiento pide el trámite en cada origen.</li>
        <li>
          Descargue la <b>plantilla</b>: viene precargada con los equipos requeridos que todavía le faltan cargar. No incluye
          los equipos que ya cargó.
        </li>
        <li>
          Complete la hoja <b>MARCA_MODELO_SERIE</b> (una fila por unidad) y la hoja <b>SOLO_EXISTENCIA</b> (una fila por
          equipo, con la cantidad). También puede agregar filas para equipos no requeridos.
        </li>
        <li>
          Guarde el archivo como .xlsx (hasta {LIMITES.maxBytes / 1024 / 1024} MB y {LIMITES.maxFilas} registros), presione{" "}
          <b>SELECCIONAR ARCHIVO</b>, elíjalo y presione <b>IMPORTAR</b>.
        </li>
        <li>Los equipos nuevos quedan guardados en el trámite al importar. Las filas vacías no se importan ni se cuentan.</li>
        <li>
          La importación solo agrega equipos: no modifica ni elimina los ya cargados. Para corregir o eliminar un equipo, use
          la pestaña <b>CARGA MANUAL</b>.
        </li>
        <li>
          Una fila igual a un equipo ya cargado se informa como <b>repetida</b>. Una fila con el mismo número de serie que otro
          equipo, pero con otros datos, se informa como <b>error</b>.
        </li>
        <li>
          Si hay filas que no se cargaron, presione <b>DESCARGAR FILAS NO PROCESADAS</b>: trae solo esas filas, con el motivo
          en la columna MOTIVO. Corríjalas y vuelva a importar ese archivo.
        </li>
        <li>En el panel <b>ORÍGENES</b> puede ver qué falta completar. Para avanzar, todos los orígenes deben estar <b>COMPLETOS</b>.</li>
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
      if (tipo === "noProcesadas") await descargarLibro(await generarArchivoNoProcesadas(contexto, resultado), nombres.noProcesadas);
    } catch (err) {
      console.error(err);
      setAvisoDescarga("No se pudo generar el archivo. Intente nuevamente; no hace falta volver a importar.");
    } finally {
      setDescargando(null);
    }
  };

  // Mensaje de archivo rechazado (HU 7.6, criterio 6): identifica el archivo y el motivo, y nombra el que se conserva.
  const mensajeRechazo = (nombre, motivo, conservado) =>
    `${nombre}: ${motivo.replace(/\.$/, "")}. No se procesó ninguna fila.${conservado ? ` Se conserva el archivo seleccionado anteriormente (${conservado.name}).` : ""}`;

  const seleccionar = (file) => {
    if (!file) return;
    const motivo = !file.name.toLowerCase().endsWith(".xlsx") ? MENSAJES_ARCHIVO.A2 : file.size > LIMITES.maxBytes ? MENSAJES_ARCHIVO.A3 : null;
    if (motivo) {
      setErrorArchivo(mensajeRechazo(file.name, motivo, archivo));
      return;
    }
    setAvisoDescarga(null);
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
          errorArchivo: mensajeRechazo(archivo.name, r.errorArchivo, archivoAnterior),
        });
      } else {
        if (hayCambiosSinGuardar) onGuardarPendientes();
        onImportado(r.equiposCargados);
        const { equiposCargados: equipos, ...resumen } = r;
        // "id" solo distingue una importación de la siguiente (para reiniciar las solapas); no se muestra.
        actualizar({ resultado: { ...resumen, id: Date.now() }, archivoAnterior: null, errorArchivo: null });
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
          <ResultadoImportacion key={resultado.id} resultado={resultado}
            onDescargarNoProcesadas={() => descargar("noProcesadas")} descargando={descargando} />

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


      <DialogoAyuda open={ayudaAbierta} onClose={() => setAyudaAbierta(false)} />
    </Box>
  );
};

export default ImportarEquipamientos;
