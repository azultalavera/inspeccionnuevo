import React, { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import Quill from "quill";
import "quill/dist/quill.snow.css";
import {
  Box, Button, Dialog, DialogContent, Typography, TextField, Paper, IconButton,
  ToggleButton, ToggleButtonGroup, Table, TableHead, TableRow, TableCell, TableBody,
} from "@mui/material";
import EditIcon from "@mui/icons-material/Edit";
import ArrowBackIcon from "@mui/icons-material/ArrowBack";
import DescriptionIcon from "@mui/icons-material/Description";
import CancelPresentationIcon from "@mui/icons-material/DisabledByDefault";
import CheckIcon from "@mui/icons-material/Check";
import SaveIcon from "@mui/icons-material/Save";
import KeyboardArrowUpIcon from "@mui/icons-material/KeyboardArrowUp";
import KeyboardArrowDownIcon from "@mui/icons-material/KeyboardArrowDown";
import EventIcon from "@mui/icons-material/Event";
import NoteAddOutlinedIcon from "@mui/icons-material/NoteAddOutlined";
import FileDownloadOutlinedIcon from "@mui/icons-material/FileDownloadOutlined";
import CloseIcon from "@mui/icons-material/Close";
import SendIcon from "@mui/icons-material/Send";
import VisibilityIcon from "@mui/icons-material/Visibility";
import MenuIcon from "@mui/icons-material/Menu";
import RemoveIcon from "@mui/icons-material/Remove";
import AddIcon from "@mui/icons-material/Add";
import PrintOutlinedIcon from "@mui/icons-material/PrintOutlined";
import MoreVertIcon from "@mui/icons-material/MoreVert";
import RotateLeftIcon from "@mui/icons-material/RotateLeft";
import UndoIcon from "@mui/icons-material/Undo";
import RedoIcon from "@mui/icons-material/Redo";
import TextFieldsIcon from "@mui/icons-material/TextFields";
import GestureIcon from "@mui/icons-material/Gesture";
import FitScreenOutlinedIcon from "@mui/icons-material/InsertDriveFileOutlined";
import AddToDriveOutlinedIcon from "@mui/icons-material/AddToDriveOutlined";
import { useApp } from "../../context/AppContext";
import { useAuth } from "../../context/AuthContext";
import FechaInput from "./FechaInput";
import { crearDocumento, firmarConPin, obtenerContenidoDocumento } from "./firmaDigitalService";
import { Alert, CircularProgress, Chip } from "@mui/material";
import DrawOutlinedIcon from "@mui/icons-material/DrawOutlined";
import VerifiedIcon from "@mui/icons-material/Verified";
import {
  leerResolucion, guardarResolucion, datosDelTramite, bloquesIniciales, completarVariables,
  parsearFecha, fechaLarga, formatearFecha, uuid,
} from "./resolucionStore";

// ── Colores tomados de staging ───────────────────────────────────
const AZUL = "#01539d";
const CELESTE = "#29abe2";
const PRIMARIO = "#1976d2";
const ROJO = "#e53935";

const TOOLBAR = [
  [{ header: [1, 2, 3, false] }, { font: [] }, { size: ["small", false, "large", "huge"] }],
  ["bold", "italic", "underline", "strike"],
  [{ color: [] }, { background: [] }],
  [{ script: "sub" }, { script: "super" }],
  [{ list: "ordered" }, { list: "bullet" }, { list: "check" }],
  [{ indent: "-1" }, { indent: "+1" }],
  [{ align: [] }],
  ["blockquote", "code-block"],
  ["link"],
  ["clean"],
];

const btnSx = { fontSize: 12, fontWeight: 500, px: 1.5, py: 0.6, borderRadius: "4px", boxShadow: "none", minWidth: 0 };

// ── Editor Quill de un bloque ─────────────────────────────────────
function BloqueEditor({ html, readOnly, onChange }) {
  const ref = useRef(null);
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;
  useEffect(() => {
    const cont = ref.current;
    cont.innerHTML = "";
    const div = document.createElement("div");
    cont.appendChild(div);
    const q = new Quill(div, { theme: "snow", modules: { toolbar: TOOLBAR }, placeholder: "Escriba aquí..." });
    q.clipboard.dangerouslyPasteHTML(html || "");
    q.enable(!readOnly);
    q.on("text-change", () => onChangeRef.current?.(q.getLength() <= 1 ? "" : q.root.innerHTML));
    return () => { cont.innerHTML = ""; };
    // se remonta con la key del bloque (RESTABLECER)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return <Box ref={ref} className="resolucion-quill" />;
}

// ── Contenido de la resolución (vista de solo lectura) ────────────
function HtmlResolucion({ html, sx }) {
  return <Box className="ql-editor" sx={{ p: 0, height: "auto", overflow: "visible", fontFamily: "Roboto, sans-serif", fontSize: 12.5, lineHeight: 1.45, color: "#212121", ...sx }} dangerouslySetInnerHTML={{ __html: html }} />;
}

// ── Pestañas superiores ───────────────────────────────────────────
const TABS = ["VER TRÁMITE", "GESTIÓN DE TRÁMITE", "ACTA DE INSPECCIÓN", "RESOLUCIÓN", "OBSERVACIONES"];

function Encabezado() {
  return (
    <>
      <Box sx={{ display: "flex", bgcolor: "#fff", borderBottom: "1px solid #e0e0e0", px: 1 }}>
        {TABS.map((t) => (
          <Box key={t} sx={{ px: 1.5, py: 1.25, fontSize: 12, fontWeight: 500, color: t === "RESOLUCIÓN" ? PRIMARIO : "#424242", borderBottom: t === "RESOLUCIÓN" ? `2px solid ${PRIMARIO}` : "2px solid transparent", cursor: "default", letterSpacing: 0.2 }}>
            {t}
          </Box>
        ))}
      </Box>
      <Box sx={{ mx: 1.5, mt: 1.5, bgcolor: AZUL, color: "#fff", borderRadius: "6px 6px 0 0", py: 1.6, display: "flex", justifyContent: "center", alignItems: "center", gap: 1 }}>
        <EditIcon sx={{ fontSize: 22 }} />
        <Typography sx={{ fontSize: 19, fontWeight: 700 }}>Resolución</Typography>
      </Box>
    </>
  );
}

function TituloModal({ children }) {
  return <Box sx={{ bgcolor: AZUL, color: "#fff", px: 2.25, py: 2, fontSize: 15, fontWeight: 700 }}>{children}</Box>;
}

function BotonCancelar({ onClick, children = "CANCELAR", sx, disabled }) {
  return (
    <Button variant="outlined" onClick={onClick} disabled={disabled} startIcon={<CancelPresentationIcon sx={{ color: ROJO }} />} sx={{ ...btnSx, color: ROJO, borderColor: "#ef9a9a", "&:hover": { borderColor: ROJO, bgcolor: "#fff5f5" }, ...sx }}>
      {children}
    </Button>
  );
}

function BotonVolver({ onClick }) {
  return (
    <Button variant="outlined" onClick={onClick} startIcon={<ArrowBackIcon sx={{ fontSize: 16 }} />} sx={{ ...btnSx, color: CELESTE, borderColor: CELESTE }}>
      VOLVER
    </Button>
  );
}

const campoLectura = { "& .MuiInput-underline:before": { borderBottomStyle: "dotted" }, "& .MuiInputBase-input.Mui-disabled": { WebkitTextFillColor: "#757575", fontSize: 13 }, "& .MuiInputLabel-root": { fontSize: 13 } };

function Lectura({ label, value }) {
  return <TextField variant="standard" label={label} value={value} disabled fullWidth slotProps={{ inputLabel: { shrink: true } }} sx={campoLectura} />;
}

function Seccion({ titulo, children }) {
  return (
    <Paper elevation={1} sx={{ p: 1.5, mb: 1.5 }}>
      <Typography sx={{ color: CELESTE, fontWeight: 700, fontSize: 15, mb: children ? 0.5 : 0 }}>{titulo}</Typography>
      {children}
    </Paper>
  );
}

// ── Visor del PDF (como el visor del navegador en staging) ────────
function HojaPdf({ res, t }) {
  const html = completarVariables(res.bloques.map((b) => b.html).join(""), {
    fecha: fechaLarga(parsearFecha(res.pdf.fecha)),
    nro: res.pdf.nro,
    iniciales: res.pdf.iniciales,
  });
  return (
    <Box id="hoja-resolucion" sx={{ bgcolor: "#fff", width: 595, mx: "auto", px: 2.5, pt: 3, pb: 4, fontFamily: "Verdana, 'DejaVu Sans', sans-serif" }}>
      <Box sx={{ display: "flex", alignItems: "center", justifyContent: "space-between", px: 1, mb: 4 }}>
        <Box sx={{ lineHeight: 1 }}>
          <Typography sx={{ fontSize: 7, color: "#1e4a8c", fontWeight: 600 }}>Dirección General de</Typography>
          <Typography sx={{ fontSize: 10, color: "#1e4a8c", fontWeight: 800, borderBottom: "2px solid #f2b705" }}>REGULACIÓN SANITARIA</Typography>
        </Box>
        <Box sx={{ lineHeight: 1 }}>
          <Typography sx={{ fontSize: 8, color: "#1e4a8c" }}>MINISTERIO DE</Typography>
          <Typography sx={{ fontSize: 12, color: "#1e4a8c", fontWeight: 800 }}>SALUD</Typography>
        </Box>
        <Typography sx={{ fontSize: 18, color: "#1e4a8c", fontWeight: 900, letterSpacing: -0.5 }}>Córdoba <Box component="span" sx={{ fontSize: 9, color: "#e5007d", fontWeight: 800 }}>Hacer para crecer</Box></Typography>
      </Box>
      <HtmlResolucion html={html} sx={{ fontFamily: "inherit", fontSize: 12.5, lineHeight: 1.35, "& p": { mb: 0 } }} />
      {res.firmaDigital && (
        <Box sx={{ mt: 3, ml: "auto", width: 300, border: "1px solid #2e7d32", borderRadius: 1, p: 1, display: "flex", gap: 1, alignItems: "flex-start" }}>
          <VerifiedIcon sx={{ color: "#2e7d32", fontSize: 22 }} />
          <Box sx={{ fontSize: 10, lineHeight: 1.4, color: "#1b5e20" }}>
            <strong>Firmado digitalmente por:</strong> {res.firmaDigital.firmante}<br />
            CUIL {res.firmaDigital.cuil}<br />
            Fecha: {res.firmaDigital.fecha} {res.firmaDigital.hora} hs.<br />
            FirmaCiDi · Documento {res.firmaDigital.uuidDocumento.slice(0, 8)}
          </Box>
        </Box>
      )}
      {t && null}
    </Box>
  );
}

function VisorPdf({ res, t }) {
  const [zoom, setZoom] = useState(75);
  const icono = { color: "#fff", fontSize: 20 };
  return (
    <Box sx={{ bgcolor: "#525659", border: "1px solid #3c3c3c" }}>
      <Box sx={{ bgcolor: "#323639", color: "#fff", height: 56, display: "flex", alignItems: "center", px: 2, gap: 2 }}>
        <MenuIcon sx={icono} />
        <Typography sx={{ fontSize: 14, fontWeight: 500, flex: 1 }}>{res.pdf.uuid}</Typography>
        <Box sx={{ display: "flex", alignItems: "center", gap: 1.5, flex: 1.4 }}>
          <Box sx={{ bgcolor: "#191b1c", px: 1, fontSize: 13 }}>1</Box><Typography sx={{ fontSize: 13 }}>/ 1</Typography>
          <Box sx={{ width: "1px", height: 20, bgcolor: "#666" }} />
          <IconButton size="small" onClick={() => setZoom((z) => Math.max(50, z - 25))}><RemoveIcon sx={icono} /></IconButton>
          <Box sx={{ bgcolor: "#191b1c", px: 1, fontSize: 13 }}>{zoom}%</Box>
          <IconButton size="small" onClick={() => setZoom((z) => Math.min(150, z + 25))}><AddIcon sx={icono} /></IconButton>
          <Box sx={{ width: "1px", height: 20, bgcolor: "#666" }} />
          <FitScreenOutlinedIcon sx={icono} /><RotateLeftIcon sx={icono} />
          <Box sx={{ width: "1px", height: 20, bgcolor: "#666" }} />
          <TextFieldsIcon sx={icono} /><GestureIcon sx={icono} />
          <Box sx={{ width: "1px", height: 20, bgcolor: "#666" }} />
          <UndoIcon sx={{ ...icono, color: "#888" }} /><RedoIcon sx={{ ...icono, color: "#888" }} />
        </Box>
        <Box sx={{ display: "flex", gap: 2 }}>
          <AddToDriveOutlinedIcon sx={icono} />
          <IconButton size="small" onClick={() => imprimirResolucion(res)}><FileDownloadOutlinedIcon sx={icono} /></IconButton>
          <IconButton size="small" onClick={() => imprimirResolucion(res)}><PrintOutlinedIcon sx={icono} /></IconButton>
          <MoreVertIcon sx={icono} />
        </Box>
      </Box>
      <Box sx={{ height: 392, overflowY: "auto", py: 0.5 }}>
        <Box sx={{ zoom: zoom / 75 }}>
          <HojaPdf res={res} t={t} />
        </Box>
      </Box>
    </Box>
  );
}

function imprimirResolucion(res) {
  const hoja = document.getElementById("hoja-resolucion");
  if (!hoja) return;
  const w = window.open("", "_blank");
  if (!w) return;
  const estilos = [...document.querySelectorAll("style, link[rel=stylesheet]")].map((n) => n.outerHTML).join("");
  w.document.write(`<!DOCTYPE html><html><head><title>Resolución ${res.pdf.nro}-${res.pdf.anio}</title>${estilos}<style>body{background:#fff;margin:0}#hoja-resolucion{margin:0 auto}</style></head><body>${hoja.outerHTML}</body></html>`);
  w.document.close();
  w.focus();
  setTimeout(() => w.print(), 400);
}

// ══════════════════════════════════════════════════════════════════
export default function ResolucionPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { tramites, actualizarEstadoTramite } = useApp();
  const { user } = useAuth();
  const t = tramites.find((x) => x.id === id);
  const esProtocolizador = user?.rol === "PROTOCOLIZADOR";
  const rutaBandeja = esProtocolizador ? "/protocolizador/bandeja" : "/auditor/bandeja";

  const [res, setRes] = useState(() => leerResolucion(id));
  const actualizar = (nuevo) => { setRes(nuevo); guardarResolucion(id, nuevo); };

  // Modales
  const [modalDatos, setModalDatos] = useState(false);
  const [tipo, setTipo] = useState("HABILITACION");
  const [fechaFin, setFechaFin] = useState("");
  const [errorFechaFin, setErrorFechaFin] = useState(false);

  const [modalPdf, setModalPdf] = useState(false);
  const [pdfFecha, setPdfFecha] = useState("");
  const [pdfNro, setPdfNro] = useState("");
  const [pdfAnio, setPdfAnio] = useState("");

  const [modalProto, setModalProto] = useState(false);
  const [protoFecha, setProtoFecha] = useState("");
  const [archivos, setArchivos] = useState([]);
  const [errorArchivo, setErrorArchivo] = useState("");
  const [confirmar, setConfirmar] = useState(false);
  const inputArchivo = useRef(null);
  const [verProtocolizada, setVerProtocolizada] = useState(false);
  // Firma digital (FirmaCiDi)
  const [firma, setFirma] = useState(null); // { estado: FIRMANDO | FIRMADO, uuidDocumento, firmaDigital }
  const [modalPin, setModalPin] = useState(false);
  const [pin, setPin] = useState("");
  const [errorPin, setErrorPin] = useState("");
  const resRef = useRef(res);
  resRef.current = res;

  const datos = useMemo(() => (t ? datosDelTramite(t) : null), [t]);

  if (!t) {
    return <Box sx={{ p: 4 }}>No se encontró el trámite.</Box>;
  }

  const fase = res?.fase || null;
  const nombreUsuario = `${user?.nombre ?? ""} ${user?.apellido ?? ""}`.trim();
  const usuarioEmision = `${user?.apellido ?? ""} ${user?.nombre ?? ""}`.trim();
  const iniciales = nombreUsuario.split(/\s+/).filter(Boolean).map((p) => p[0].toUpperCase()).join("");

  // ── Acciones del auditor ──
  const aceptarDatos = () => {
    if (!parsearFecha(fechaFin)) { setErrorFechaFin(true); return; }
    actualizar({ fase: "EDICION", tipo, fechaFin, bloques: bloquesIniciales(t, datos, fechaFin) });
    actualizarEstadoTramite(t.id, "EN_PROTOCOLIZACION");
    setModalDatos(false);
  };

  const setBloque = (bid, cambios) => actualizar({ ...res, bloques: res.bloques.map((b) => (b.id === bid ? { ...b, ...cambios } : b)) });
  const quitarBloque = (bid) => actualizar({ ...res, bloques: res.bloques.filter((b) => b.id !== bid) });
  const agregarBloque = () => {
    const ultimo = res.bloques.length - 1; // se agrega antes del cierre (RESOLUCIÓN DGRS N°)
    const nuevo = { id: uuid(), tipo: "agregado", html: "", original: "" };
    actualizar({ ...res, bloques: [...res.bloques.slice(0, ultimo), nuevo, res.bloques[ultimo]] });
  };
  const restablecerTodo = () => actualizar({ ...res, bloques: bloquesIniciales(t, datos, res.fechaFin) });

  const mover = (idx, dir) => {
    const b = [...res.bloques];
    [b[idx], b[idx + dir]] = [b[idx + dir], b[idx]];
    actualizar({ ...res, bloques: b });
  };

  // ── Acciones del protocolizador ──
  const confirmarPdf = () => {
    const ahora = new Date();
    actualizar({
      ...res,
      fase: "PDF",
      pdf: {
        fecha: pdfFecha, nro: pdfNro, anio: pdfAnio, iniciales, uuid: uuid(),
        emitidaPor: usuarioEmision,
        emitidaEl: formatearFecha(ahora),
        emitidaHora: ahora.toLocaleTimeString("es-AR", { hour12: false }),
      },
    });
    setModalPdf(false);
  };

  const seleccionarArchivos = (e) => {
    const lista = [...(e.target.files || [])];
    e.target.value = "";
    setErrorArchivo("");
    const nuevos = [];
    for (const f of lista) {
      if (!/\.pdf$/i.test(f.name)) { setErrorArchivo("Solo se admiten archivos .pdf"); continue; }
      if (f.size > 5 * 1024 * 1024) { setErrorArchivo("El archivo supera el tamaño máximo de 5MB"); continue; }
      nuevos.push({ id: uuid(), nombre: `${uuid()}.pdf`, fecha: formatearFecha(new Date()), url: URL.createObjectURL(f) });
    }
    const total = [...archivos, ...nuevos];
    if (total.length > 10) setErrorArchivo("Puede adjuntar como máximo 10 documentos");
    setArchivos(total.slice(0, 10));
  };

  // ── Firma digital remota (FirmaCiDi) ──
  const cuilUsuario = user?.cuil ?? "";
  const nombreDocumento = `Resolución DGRS N° ${res?.pdf?.nro ?? ""}-${res?.pdf?.anio ?? ""}`;
  const firmaEnCurso = firma?.estado === "FIRMANDO";
  const yaFirmada = archivos.some((a) => a.firmado);

  // FIRMAR DIGITALMENTE abre el modal que pide el PIN de seguridad de CiDi Nivel 2.
  const abrirModalPin = () => {
    setPin("");
    setErrorPin("");
    setModalPin(true);
  };

  // ENVIAR: se crea el documento, se firma con el PIN y vuelve el documento firmado, que se agrega a la lista.
  const firmarConPinCidi = async () => {
    if (pin.length !== 4) { setErrorPin("Ingrese los 4 caracteres del PIN de seguridad."); return; }
    setErrorPin("");
    setFirma({ estado: "FIRMANDO" });
    try {
      // Backend: crearDocumento (PDF de la resolución) + firma con el PIN de CiDi + obtenerContenidoDocumento
      const doc = await crearDocumento({ nombreDocumento, cuilCreador: cuilUsuario });
      const firmaCidi = await firmarConPin({ uuidDocumento: doc.uuidDocumento, cuilFirmante: cuilUsuario, pin });
      await obtenerContenidoDocumento({ uuidDocumento: doc.uuidDocumento });
      const d = new Date(firmaCidi.FechaFirma);
      const firmaDigital = {
        uuidDocumento: doc.uuidDocumento, firmante: nombreUsuario, cuil: cuilUsuario,
        fecha: formatearFecha(d), hora: d.toLocaleTimeString("es-AR", { hour12: false }),
      };
      actualizar({ ...resRef.current, firmaDigital });
      setArchivos((prev) => [...prev, { id: uuid(), nombre: `${doc.uuidDocumento}.pdf`, fecha: formatearFecha(d), firmado: firmaDigital }]);
      setFirma({ estado: "FIRMADO", uuidDocumento: doc.uuidDocumento, firmaDigital });
      setModalPin(false);
      setPin("");
    } catch (e) {
      setFirma(null);
      setErrorPin(e?.message || "No se pudo firmar el documento. Intente nuevamente.");
    }
  };

  const quitarArchivo = (a) => {
    setArchivos(archivos.filter((x) => x.id !== a.id));
    if (a.firmado) {
      const { firmaDigital, ...resto } = resRef.current;
      actualizar(resto);
      setFirma(null);
    }
  };

  const protocolizar = () => {
    actualizar({
      ...res,
      fase: "PROTOCOLIZADA",
      protocolo: {
        fecha: protoFecha,
        usuario: nombreUsuario,
        archivos: archivos.map((a) => ({ nombre: a.nombre, fechaSubida: a.fecha, firmado: !!a.firmado })),
      },
    });
    actualizarEstadoTramite(t.id, "FINALIZADO");
    setConfirmar(false);
    setModalProto(false);
  };


  // ════ PANTALLAS ════
  let contenido;

  if (!fase || (esProtocolizador && (fase === "EDICION" || fase === "ORDEN"))) {
    // Sin resolución
    contenido = (
      <Box sx={{ mx: 1.5 }}>
        <Paper elevation={1} sx={{ mx: 1.5, mt: 1.5, py: 3.5, textAlign: "center" }}>
          <Typography sx={{ fontSize: 13, color: "#212121" }}>NO EXISTE RESOLUCIÓN, YA QUE EL TRÁMITE SE ENCUENTRA EN CURSO</Typography>
        </Paper>
        <Box sx={{ display: "flex", justifyContent: "space-between", mx: 1.5, mt: 2.5 }}>
          <BotonVolver onClick={() => navigate(rutaBandeja)} />
          {!esProtocolizador && (
            <Button variant="contained" startIcon={<DescriptionIcon />} onClick={() => setModalDatos(true)} sx={{ ...btnSx, bgcolor: CELESTE, "&:hover": { bgcolor: "#1d97cc" } }}>
              EMITIR RESOLUCIÓN
            </Button>
          )}
        </Box>
      </Box>
    );
  } else if (fase === "EDICION") {
    const ultimo = res.bloques.length - 1;
    contenido = (
      <Paper elevation={0} sx={{ mx: 1.5, p: 2, bgcolor: "#fff", borderRadius: 0 }}>
        {res.bloques.map((b, i) => {
          const fijo = b.tipo === "fijo";
          const puedeQuitar = b.tipo === "articulo" || b.tipo === "agregado";
          return (
            <Box key={b.id + (b.rev || 0)} sx={{ mb: 1.5 }}>
              <BloqueEditor html={b.html} readOnly={fijo} onChange={(html) => setBloque(b.id, { html, guardado: false })} />
              <Box sx={{ display: "flex", gap: 1.5, mt: 1.25 }}>
                <Button variant="outlined" disabled={!puedeQuitar} onClick={() => quitarBloque(b.id)} sx={{ ...btnSx, color: ROJO, borderColor: "#ef9a9a" }}>QUITAR BLOQUE</Button>
                <Button variant="contained" disabled={fijo} onClick={() => setBloque(b.id, { html: b.original, rev: (b.rev || 0) + 1 })} sx={{ ...btnSx, bgcolor: PRIMARIO }}>RESTABLECER</Button>
                <Button variant="outlined" disabled={fijo || !b.html} startIcon={<SaveIcon sx={{ fontSize: 16 }} />} onClick={() => { setBloque(b.id, { guardado: true }); }} sx={{ ...btnSx, color: CELESTE, borderColor: CELESTE }}>
                  GUARDAR
                </Button>
              </Box>
              {i === ultimo && null}
            </Box>
          );
        })}
        <Box sx={{ display: "flex", justifyContent: "space-between", alignItems: "center", mt: 3 }}>
          <BotonVolver onClick={() => navigate(rutaBandeja)} />
          <Box sx={{ display: "flex", gap: 1.5 }}>
            <Button variant="outlined" onClick={agregarBloque} sx={{ ...btnSx, color: CELESTE, borderColor: CELESTE }}>AGREGAR BLOQUE</Button>
            <Button variant="outlined" onClick={restablecerTodo} sx={{ ...btnSx, color: CELESTE, borderColor: CELESTE }}>RESTABLECER TODO</Button>
            <Button variant="contained" onClick={() => actualizar({ ...res, bloques: res.bloques.filter((b) => b.tipo !== "agregado" || b.html), fase: "ORDEN" })} sx={{ ...btnSx, bgcolor: PRIMARIO }}>GUARDAR Y AVANZAR</Button>
          </Box>
        </Box>
      </Paper>
    );
  } else if (fase === "ORDEN") {
    const movibles = res.bloques.map((b, i) => (b.tipo === "articulo" || b.tipo === "agregado" ? i : -1)).filter((i) => i >= 0);
    const primero = movibles[0];
    const ultimoMov = movibles[movibles.length - 1];
    contenido = (
      <Paper elevation={0} sx={{ mx: 1.5, p: 2, bgcolor: "#fff", borderRadius: 0 }}>
        {res.bloques.map((b, i) => {
          const movible = b.tipo === "articulo" || b.tipo === "agregado";
          return (
            <Box key={b.id} sx={{ display: "flex", alignItems: "center", mb: 2 }}>
              <Box sx={{ width: 140, display: "flex", flexDirection: "column", alignItems: "center", flexShrink: 0 }}>
                {movible && (
                  <>
                    <IconButton size="small" disabled={i === primero} onClick={() => mover(i, -1)}><KeyboardArrowUpIcon sx={{ fontSize: 18 }} /></IconButton>
                    <Typography sx={{ fontSize: 13 }}>{i + 1}</Typography>
                    <IconButton size="small" disabled={i === ultimoMov} onClick={() => mover(i, 1)}><KeyboardArrowDownIcon sx={{ fontSize: 18 }} /></IconButton>
                  </>
                )}
              </Box>
              <Paper elevation={1} sx={{ flex: 1, bgcolor: "#f5f5f5", px: 1.5, py: 1.5, minHeight: 48 }}>
                <HtmlResolucion html={b.html} />
              </Paper>
            </Box>
          );
        })}
        <Box sx={{ display: "flex", justifyContent: "space-between", mt: 3 }}>
          <BotonVolver onClick={() => actualizar({ ...res, fase: "EDICION" })} />
          <Button variant="contained" onClick={() => actualizar({ ...res, fase: "PREVIA" })} sx={{ ...btnSx, bgcolor: PRIMARIO }}>GUARDAR Y AVANZAR</Button>
        </Box>
      </Paper>
    );
  } else if (fase === "PREVIA") {
    contenido = (
      <Paper elevation={0} sx={{ mx: 1.5, p: 2, bgcolor: "#fff", borderRadius: 0 }}>
        <Paper elevation={1} sx={{ px: 1.5, py: 1.5 }}>
          {res.bloques.map((b) => (
            <Box key={b.id} sx={{ mb: b.tipo === "articulo" ? 3 : 1.5, "&:last-child": { mb: 0 } }}>
              <HtmlResolucion html={b.html} />
            </Box>
          ))}
        </Paper>
        <Box sx={{ display: "flex", justifyContent: "space-between", mt: 3 }}>
          <BotonVolver onClick={() => (esProtocolizador ? navigate(rutaBandeja) : actualizar({ ...res, fase: "ORDEN" }))} />
          {esProtocolizador && (
            <Button variant="contained" onClick={() => { setPdfFecha(""); setPdfNro(""); setPdfAnio(""); setModalPdf(true); }} sx={{ ...btnSx, bgcolor: PRIMARIO }}>GENERAR PDF</Button>
          )}
        </Box>
      </Paper>
    );
  } else if (fase === "PDF" || (fase === "PROTOCOLIZADA" && verProtocolizada)) {
    contenido = (
      <>
        <Paper elevation={1} sx={{ mx: 1.5, p: 1.5, pb: 2, borderRadius: 0 }}>
          <Box sx={{ display: "flex", justifyContent: "flex-end", mb: 1.5 }}>
            <Button variant="contained" onClick={() => imprimirResolucion(res)} sx={{ ...btnSx, bgcolor: PRIMARIO }}>DESCARGAR RESOLUCIÓN</Button>
          </Box>
          <VisorPdf res={res} t={t} />
          <Typography sx={{ textAlign: "center", fontSize: 11.5, mt: 1.5, color: "#212121" }}>
            Resolución emitida por {res.pdf.emitidaPor}, el día {res.pdf.emitidaEl} a las {res.pdf.emitidaHora} hs.
          </Typography>
        </Paper>
        <Box sx={{ display: "flex", justifyContent: "space-between", mx: 3.5, mt: 4 }}>
          <BotonVolver onClick={() => (fase === "PROTOCOLIZADA" ? setVerProtocolizada(false) : navigate(rutaBandeja))} />
          {esProtocolizador && fase === "PDF" && (
            <Button variant="contained" onClick={() => { setProtoFecha(""); setArchivos([]); setErrorArchivo(""); setFirma(null); if (res.firmaDigital) { const { firmaDigital, ...resto } = res; actualizar(resto); } setModalProto(true); }} sx={{ ...btnSx, bgcolor: CELESTE, "&:hover": { bgcolor: "#1d97cc" } }}>PROTOCOLIZAR</Button>
          )}
        </Box>
      </>
    );
  } else {
    // PROTOCOLIZADA
    const cab = { color: AZUL, fontWeight: 700, fontSize: 13, textAlign: "center", py: 0.75 };
    const cel = { fontSize: 12, textAlign: "center", py: 1.25 };
    contenido = (
      <Box sx={{ mx: 1.5, px: 1.5 }}>
        <Typography sx={{ color: CELESTE, fontWeight: 700, fontSize: 19, mt: 1.5, mb: 1 }}>Resoluciones</Typography>
        <Paper elevation={1}>
          <Table size="small">
            <TableHead>
              <TableRow>
                <TableCell sx={cab}>Nombre</TableCell>
                <TableCell sx={cab}>Fecha de protocolización</TableCell>
                <TableCell sx={cab}>Fecha de subida</TableCell>
                <TableCell sx={cab}>Usuario</TableCell>
                <TableCell sx={cab}>Acciones</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {res.protocolo.archivos.map((a) => (
                <TableRow key={a.nombre}>
                  <TableCell sx={cel}>
                    {a.nombre}
                    {a.firmado && <Chip size="small" icon={<VerifiedIcon />} label="Firmado digitalmente" color="success" variant="outlined" sx={{ ml: 1, height: 20, fontSize: 10.5 }} />}
                  </TableCell>
                  <TableCell sx={cel}>{res.protocolo.fecha}</TableCell>
                  <TableCell sx={cel}>{a.fechaSubida}</TableCell>
                  <TableCell sx={cel}>{res.protocolo.usuario}</TableCell>
                  <TableCell sx={cel}>
                    <IconButton size="small" onClick={() => setVerProtocolizada(true)}><VisibilityIcon sx={{ color: AZUL, fontSize: 20 }} /></IconButton>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </Paper>
      </Box>
    );
  }

  return (
    <Box sx={{ minHeight: "100%", bgcolor: "#eceff1", pb: 4 }}>
      <Encabezado />
      {contenido}

      {/* ── Modal: Datos para la emisión de la Resolución ── */}
      <Dialog open={modalDatos} onClose={() => setModalDatos(false)} maxWidth={false} slotProps={{ paper: { sx: { width: 1150, maxWidth: "95vw", borderRadius: "2px" } } }}>
        <TituloModal>Datos para la emisión de la Resolución</TituloModal>
        <DialogContent sx={{ px: 2, pt: 2, pb: 1.5 }}>
          <Typography sx={{ textAlign: "center", color: CELESTE, fontWeight: 700, fontSize: 19, mb: 1.5 }}>
            Expediente N° {t.nroExpediente}
          </Typography>
          <Seccion titulo="Tipo de resolución / habilitación *">
            <ToggleButtonGroup exclusive value={tipo} onChange={(_, v) => v && setTipo(v)} size="small" sx={{ mt: 1, border: "1px solid #e0e0e0", p: 0.25 }}>
              {[["HABILITACION", "HABILITACIÓN"], ["AUTORIZACION_TRANSITORIA", "AUTORIZACIÓN TRANSITORIA"]].map(([v, l]) => (
                <ToggleButton key={v} value={v} sx={{ fontSize: 10.5, fontWeight: 700, px: 1.75, border: "none", "&.Mui-selected": { bgcolor: PRIMARIO, color: "#fff", "&:hover": { bgcolor: PRIMARIO } } }}>{l}</ToggleButton>
              ))}
            </ToggleButtonGroup>
          </Seccion>
          <Seccion titulo="Establecimiento">
            <Box sx={{ display: "grid", gridTemplateColumns: "2fr 1fr", gap: 1.5, mb: 1 }}>
              <Lectura label="Razón Social" value={datos.razonSocial} />
              <Lectura label="CUIT" value={datos.cuit} />
            </Box>
            <Box sx={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 1.5 }}>
              <Lectura label="Calle" value={datos.calle} />
              <Lectura label="Número" value={datos.numero} />
              <Lectura label="Localidad" value={datos.localidad} />
            </Box>
          </Seccion>
          <Seccion titulo="Director técnico">
            <Box sx={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 1.5, mb: 1 }}>
              <Lectura label="Nombre" value={datos.dtNombre} />
              <Lectura label="Apellido" value={datos.dtApellido} />
              <span />
              <Lectura label="CUIL" value={datos.dtCuil} />
              <Lectura label="N° Matrícula" value={datos.dtMatricula} />
            </Box>
          </Seccion>
          <Seccion titulo="Cantidad de camas - puestos" />
          <Seccion titulo="Fin de habilitación">
            <FechaInput
              label="Fecha fin de habilitación *"
              value={fechaFin}
              soloHabiles
              onChange={(v) => { setFechaFin(v); setErrorFechaFin(false); }}
              sx={{ width: 275, mt: 0.5 }}
            />
            {errorFechaFin && <Typography sx={{ color: ROJO, fontSize: 12, mt: 0.5 }}>Ingrese una fecha válida (dd/mm/aaaa).</Typography>}
          </Seccion>
          <Box sx={{ display: "flex", justifyContent: "center", gap: 2, mt: 2.5 }}>
            <BotonCancelar onClick={() => setModalDatos(false)} sx={{ textTransform: "none" }}>Cancelar</BotonCancelar>
            <Button variant="contained" startIcon={<CheckIcon />} onClick={aceptarDatos} sx={{ ...btnSx, bgcolor: "#0d4b91", textTransform: "none", fontWeight: 600 }}>Aceptar</Button>
          </Box>
        </DialogContent>
      </Dialog>

      {/* ── Modal: Generar PDF ── */}
      <Dialog open={modalPdf} onClose={() => setModalPdf(false)} slotProps={{ paper: { sx: { width: 450, borderRadius: "8px" } } }}>
        <TituloModal>Generar PDF</TituloModal>
        <DialogContent sx={{ px: 2, pt: 2.5, pb: 2 }}>
          <Box sx={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 1.5 }}>
            <FechaInput label={pdfFecha ? "DD/MM/YYYY" : undefined} value={pdfFecha} onChange={setPdfFecha} />
            <TextField variant="standard" label="N° Resolución *" value={pdfNro} onChange={(e) => setPdfNro(e.target.value.replace(/\D/g, "").slice(0, 8))} />
            <FechaInput modo="anio" label={pdfAnio ? "YYYY" : undefined} value={pdfAnio} onChange={setPdfAnio} />
          </Box>
          <Box sx={{ display: "flex", justifyContent: "center", gap: 1, mt: 3 }}>
            <BotonCancelar onClick={() => setModalPdf(false)} sx={{ px: 4 }} />
            <Button variant="contained" startIcon={<EventIcon />} disabled={!parsearFecha(pdfFecha) || !pdfNro || !/^\d{4}$/.test(pdfAnio)} onClick={confirmarPdf} sx={{ ...btnSx, px: 2, bgcolor: PRIMARIO }}>CONFIRMAR</Button>
          </Box>
        </DialogContent>
      </Dialog>

      {/* ── Modal: Protocolizar ── */}
      <Dialog open={modalProto} onClose={() => setModalProto(false)} maxWidth={false} slotProps={{ paper: { sx: { width: 675, borderRadius: "2px" } } }}>
        <TituloModal>Protocolizar</TituloModal>
        <DialogContent sx={{ px: 3.5, pt: 2, pb: 1.5 }}>
          <Box sx={{ display: "grid", gridTemplateColumns: "1fr 1.2fr 1fr", gap: 5, alignItems: "end" }}>
            <FechaInput label="Fecha de protocolización *" value={protoFecha} onChange={setProtoFecha} />
            <TextField variant="standard" label="N° Resolución *" value={res?.pdf?.nro ?? ""} disabled slotProps={{ inputLabel: { shrink: true } }} sx={campoLectura} />
            <FechaInput modo="anio" label="Año Resolución *" value={res?.pdf?.anio ?? ""} onChange={() => {}} disabled sx={campoLectura} />
          </Box>
          <Typography sx={{ color: CELESTE, fontWeight: 700, fontSize: 19, mt: 3.5 }}>Resolución</Typography>
          <Typography sx={{ fontWeight: 500, fontSize: 15, mt: 2.5 }}>Firme digitalmente la resolución o adjunte el escaneo de la resolución protocolizada</Typography>
          <Typography sx={{ fontSize: 11, color: "#616161" }}>Para firmar digitalmente se solicita el PIN de seguridad de CiDi Nivel 2. Para adjuntar, las extensiones soportadas son .pdf (hasta 5MB). Máximo 10 documentos</Typography>
          <input ref={inputArchivo} type="file" accept=".pdf,application/pdf" multiple hidden onChange={seleccionarArchivos} />
          <Box sx={{ display: "flex", gap: 1.5, mt: 3 }}>
            <Button variant="contained" startIcon={<DrawOutlinedIcon sx={{ fontSize: 16 }} />} disabled={firmaEnCurso || yaFirmada} onClick={abrirModalPin} sx={{ ...btnSx, bgcolor: PRIMARIO }}>
              FIRMAR DIGITALMENTE
            </Button>
            <Button variant="outlined" startIcon={<NoteAddOutlinedIcon sx={{ fontSize: 16 }} />} disabled={firmaEnCurso} onClick={() => inputArchivo.current?.click()} sx={{ ...btnSx, textTransform: "none", color: PRIMARIO, borderColor: "#90caf9" }}>
              Seleccionar archivo
            </Button>
          </Box>
          {errorArchivo && <Typography sx={{ color: ROJO, fontSize: 12, mt: 1 }}>{errorArchivo}</Typography>}
          {firma?.estado === "FIRMADO" && (
            <Alert severity="success" sx={{ mt: 2, fontSize: 12.5 }}>
              Resolución firmada digitalmente por {firma.firmaDigital.firmante} (CUIL {firma.firmaDigital.cuil}) el {firma.firmaDigital.fecha} a las {firma.firmaDigital.hora} hs. El documento firmado se agregó a la lista.
            </Alert>
          )}
          {archivos.length > 0 && (
            <Table size="small" sx={{ mt: 2.5 }}>
              <TableHead>
                <TableRow>
                  <TableCell sx={{ fontSize: 12, fontWeight: 500, textAlign: "center", width: "60%" }}>Nombre</TableCell>
                  <TableCell sx={{ fontSize: 12, fontWeight: 500, textAlign: "center" }}>Fecha y Hora</TableCell>
                  <TableCell sx={{ fontSize: 12, fontWeight: 500, textAlign: "center" }}>Acciones</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {archivos.map((a) => (
                  <TableRow key={a.id}>
                    <TableCell sx={{ fontSize: 12, textAlign: "center", py: 2 }}>
                      {a.nombre}
                      {a.firmado && <Box><Chip size="small" icon={<VerifiedIcon />} label="Firmado digitalmente" color="success" variant="outlined" sx={{ mt: 0.5, height: 20, fontSize: 10.5 }} /></Box>}
                    </TableCell>
                    <TableCell sx={{ fontSize: 12, textAlign: "center" }}>{a.fecha}</TableCell>
                    <TableCell sx={{ textAlign: "center" }}>
                      {a.firmado
                        ? <IconButton size="small" onClick={() => imprimirResolucion(res)}><FileDownloadOutlinedIcon sx={{ fontSize: 18, color: PRIMARIO }} /></IconButton>
                        : <IconButton size="small" component="a" href={a.url} download={a.nombre}><FileDownloadOutlinedIcon sx={{ fontSize: 18, color: PRIMARIO }} /></IconButton>}
                      <IconButton size="small" onClick={() => quitarArchivo(a)}><CloseIcon sx={{ fontSize: 18, color: ROJO }} /></IconButton>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
          <Box sx={{ display: "flex", justifyContent: "center", gap: 1, mt: 3.5 }}>
            <BotonCancelar onClick={() => setModalProto(false)} />
            <Button variant="contained" startIcon={<CheckIcon />} disabled={!parsearFecha(protoFecha) || archivos.length === 0 || firmaEnCurso} onClick={() => setConfirmar(true)} sx={{ ...btnSx, bgcolor: "#0d4b91" }}>ACEPTAR</Button>
          </Box>
        </DialogContent>
      </Dialog>

      {/* ── Firma digital: PIN de seguridad de CiDi Nivel 2 ── */}
      <Dialog open={modalPin} onClose={() => !firmaEnCurso && setModalPin(false)} maxWidth={false} slotProps={{ paper: { sx: { width: 460, borderRadius: "2px" } } }}>
        <TituloModal>Firma digital</TituloModal>
        <DialogContent sx={{ px: 3.5, pt: 2, pb: 1.5 }}>
          <Typography sx={{ fontSize: 14, color: "#212121" }}>
            Para firmar digitalmente la <b>{nombreDocumento}</b>, ingrese su PIN de seguridad de CiDi Nivel 2.
          </Typography>
          <Box component="form" onSubmit={(e) => { e.preventDefault(); if (!firmaEnCurso) firmarConPinCidi(); }} sx={{ display: "flex", justifyContent: "center", mt: 3 }}>
            <TextField
              variant="standard" type="password" label="PIN de seguridad *" autoFocus autoComplete="off"
              value={pin} disabled={firmaEnCurso}
              onChange={(e) => { setPin(e.target.value.slice(0, 4)); setErrorPin(""); }}
              error={!!errorPin} helperText={errorPin || "4 caracteres"}
              slotProps={{ inputLabel: { shrink: true }, htmlInput: { maxLength: 4, style: { letterSpacing: 12, textAlign: "center", fontSize: 20 } } }}
              sx={{ width: 200 }}
            />
          </Box>
          {firmaEnCurso && (
            <Alert severity="info" icon={<CircularProgress size={18} />} sx={{ mt: 2.5, fontSize: 12.5 }}>Firmando la resolución...</Alert>
          )}
          <Box sx={{ display: "flex", justifyContent: "center", gap: 1, mt: 3 }}>
            <BotonCancelar onClick={() => setModalPin(false)} disabled={firmaEnCurso} />
            <Button variant="contained" endIcon={<SendIcon />} disabled={pin.length !== 4 || firmaEnCurso} onClick={firmarConPinCidi} sx={{ ...btnSx, bgcolor: PRIMARIO }}>ENVIAR</Button>
          </Box>
        </DialogContent>
      </Dialog>

      {/* ── Confirmación requerida ── */}
      <Dialog open={confirmar} onClose={() => setConfirmar(false)} maxWidth={false} slotProps={{ paper: { sx: { width: 830, borderRadius: "2px" } } }}>
        <TituloModal>Confirmación requerida</TituloModal>
        <DialogContent sx={{ px: 1.5, pt: 1.5, pb: 1.5 }}>
          <Typography sx={{ fontSize: 15, fontWeight: 500, color: "#212121" }}>
            ¿Está seguro de realizar esta acción? Esta operación no se puede deshacer y provocará que el trámite pase al estado “Finalizado”, generando cambios en la habilitación y/o en la información del establecimiento.
          </Typography>
          <Box sx={{ display: "flex", justifyContent: "space-between", mt: 2.5 }}>
            <BotonCancelar onClick={() => setConfirmar(false)} />
            <Button variant="contained" endIcon={<SendIcon />} onClick={protocolizar} sx={{ ...btnSx, bgcolor: PRIMARIO }}>CONFIRMAR</Button>
          </Box>
        </DialogContent>
      </Dialog>

      <style>{`
        .resolucion-quill .ql-toolbar.ql-snow { padding: 6px 8px; background: #fff; }
        .resolucion-quill .ql-container.ql-snow { font-family: Roboto, sans-serif; font-size: 11px; background: #fff; }
        .resolucion-quill .ql-editor { min-height: 32px; padding: 10px 12px; }
        .resolucion-quill .ql-editor.ql-blank::before { font-style: italic; font-size: 11px; }
      `}</style>
    </Box>
  );
}
