import React, { useState, useEffect, useMemo } from "react";
import {
  Box,
  Typography,
  Paper,
  Tabs,
  Tab,
  TextField,
  InputAdornment,
  Stack,
  IconButton,
  CircularProgress,
  Checkbox,
  Switch,
  Button,
  Grid,
  Chip,
  Divider,
  FormControlLabel,
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
  Autocomplete,
  Alert,
} from "@mui/material";
import listadoOrigenes from "../../../data/listadoOrigenes.json";
import masterDb from "../../../data/masterDb.json";
import {
  catalogoDeTipologia, esCantidad, claveSeleccionada, origenesSeleccionados,
  revisarServicios, dependenciasDelOrigen, normalizarOrigen,
} from "./serviciosEquipamiento";

// Listado mock de centros de diálisis habilitados
const CENTROS_DIALISIS = [
  "CENTRO DE DIÁLISIS ABC",
  "CENTRO DE DIÁLISIS BCD",
  "CENTRO DE DIÁLISIS CDE",
  "CENTRO DE DIÁLISIS DEL SUR",
  "CENTRO DE DIÁLISIS NORTE",
  "INSTITUTO NEFROLÓGICO CENTRAL",
];

import {
  Search as SearchIcon,
  Add as AddIcon,
  Remove as RemoveIcon,
  WarningAmber as WarningAmberIcon,
  FactCheck as FactCheckIcon,
  CheckCircle as CheckCircleIcon,
  ShoppingCart as ShoppingCartIcon,
  Close as CloseIcon,
} from "@mui/icons-material";


const QuantitySelector = ({ value, onChange, readOnly = false, label }) => {
  const hasValue = value > 0;
  return (
    <Box sx={{ display: "flex", alignItems: "center", ml: 1 }}>
      <Box
        sx={{
          display: "flex",
          alignItems: "center",
          border: `1px solid ${hasValue ? "#005596" : "#ccc"}`,
          borderRadius: "4px",
          height: "28px",
          bgcolor: "white",
        }}
      >
        <IconButton
          size="small"
          onClick={() => onChange(Math.max(0, value - 1))}
          disabled={readOnly || value === 0}
          aria-label={`Quitar uno de ${label}`}
          sx={{ borderRadius: 0, p: 0.2, borderRight: "1px solid #ccc" }}
        >
          <RemoveIcon fontSize="inherit" />
        </IconButton>
        <Typography
          sx={{
            width: "30px",
            textAlign: "center",
            fontSize: "0.75rem",
            fontWeight: hasValue ? "bold" : "normal",
          }}
        >
          {value}
        </Typography>
        <IconButton
          size="small"
          onClick={() => onChange(value + 1)}
          disabled={readOnly}
          aria-label={`Agregar uno de ${label}`}
          sx={{ borderRadius: 0, p: 0.2, borderLeft: "1px solid #ccc" }}
        >
          <AddIcon fontSize="inherit" />
        </IconButton>
      </Box>
    </Box>
  );
};

const getRecognitionColor = (type) => {
  switch (type) {
    case "nacional":
      return "#2196f3";
    case "provincial":
      return "#4caf50";
    case "ambos":
      return "#ff9800";
    default:
      return "#005596";
  }
};

/**
 * @param {{ selectedServices: Record<string, any>, setSelectedServices: Function,
 * infraSelection: Record<string, any>, setInfraSelection: Function,
 * onValidationChange?: Function, tipologia?: string, equiposCargados?: any[],
 * rrhhCargado?: any[], jefesCargados?: any[], readOnly?: boolean }} props
 */
const ServicesStep = ({
  selectedServices,
  setSelectedServices,
  infraSelection,
  setInfraSelection,
  onValidationChange,
  tipologia = "CLÍNICA, SANATORIO U HOSPITAL PRIVADO",
  equiposCargados = [],
  rrhhCargado = [],
  jefesCargados = [],
  readOnly = false,
}) => {
  const [activeTab, setActiveTab] = useState(0);
  const [searchTerm, setSearchTerm] = useState("");
  const [loading, setLoading] = useState(false);

  const catalogo = useMemo(() => catalogoDeTipologia(listadoOrigenes.origenes, tipologia), [tipologia]);
  const categorias = useMemo(() => [
    { key: "DIFERENCIADO", label: "Servicios diferenciados" },
    { key: "SERVICIO", label: "Servicio" },
    { key: "COMPLEMENTARIO", label: "Servicios complementarios" },
    { key: "INTERNACION", label: "Servicios con internación" },
    { key: "CONSULTORIO", label: "Tipos de consultorios" },
    { key: "SALA", label: "Sala" },
    { key: "CAMA", label: "Camas - Puestos" },
  ].filter((c) => catalogo.some((o) => o.categoriaId === c.key)), [catalogo]);
  const masterData = useMemo(() => Object.fromEntries(categorias.map((c) => [c.key,
    catalogo.filter((o) => o.categoriaId === c.key).sort((a, b) => a.nombre.localeCompare(b.nombre, "es")),
  ])), [catalogo, categorias]);
  const origenes = useMemo(() => origenesSeleccionados(selectedServices, infraSelection, catalogo), [selectedServices, infraSelection, catalogo]);
  const [anexoI, setAnexoI] = useState(masterDb.infraestructura);
  const [bloqueo, setBloqueo] = useState("");
  const [validationErrors, setValidationErrors] = useState([]);
  const [isReviewed, setIsReviewed] = useState(false);

  // Modal de tercerizado
  const [tercerizadoModal, setTercerizadoModal] = useState({ open: false, serviceName: null });
  const [centroSeleccionado, setCentroSeleccionado] = useState(null);

  const handleToggleTercerizado = (name, checked) => {
    if (checked) {
      setSelectedServices((prev) => ({
        ...prev,
        [name]: { ...prev[name], thirdParty: true },
      }));
      setCentroSeleccionado(selectedServices[name]?.centro || null);
      setTercerizadoModal({ open: true, serviceName: name });
    } else {
      setSelectedServices((prev) => ({
        ...prev,
        [name]: { ...prev[name], thirdParty: false, centro: null },
      }));
    }
  };

  const handleCancelTercerizado = () => {
    const name = tercerizadoModal.serviceName;
    setSelectedServices((prev) =>
      prev[name]
        ? { ...prev, [name]: { ...prev[name], thirdParty: false, centro: null } }
        : prev,
    );
    setTercerizadoModal({ open: false, serviceName: null });
    setCentroSeleccionado(null);
  };

  const handleAcceptTercerizado = () => {
    const name = tercerizadoModal.serviceName;
    setSelectedServices((prev) => ({
      ...prev,
      [name]: { ...prev[name], thirdParty: true, centro: centroSeleccionado },
    }));
    setTercerizadoModal({ open: false, serviceName: null });
    setCentroSeleccionado(null);
  };

  useEffect(() => {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 1500);
    fetch("http://localhost:3001/infraestructura", { signal: controller.signal })
      .then((r) => { if (!r.ok) throw new Error("Configuración no disponible"); return r.json(); })
      .then((rules) => { if (Array.isArray(rules)) setAnexoI(rules); })
      .catch(() => setAnexoI(masterDb.infraestructura))
      .finally(() => { clearTimeout(timeout); setLoading(false); });
    return () => { controller.abort(); clearTimeout(timeout); };
  }, []);

  useEffect(() => {
    setIsReviewed(false);
    setValidationErrors([]);
    onValidationChange?.(false);
  }, [selectedServices, infraSelection, tipologia]);

  const puedeQuitar = (name) => {
    if (readOnly) return false;
    const origen = origenes.find((o) => o.clave === name);
    const dependencias = origen ? dependenciasDelOrigen(origen, equiposCargados, rrhhCargado, jefesCargados, catalogo) : [];
    if (dependencias.length) {
      setBloqueo(`No puede quitar ${origen.nombre}: tiene registros asociados en ${dependencias.join(", ")}. Primero quite esas relaciones en el paso correspondiente.`);
      return false;
    }
    setBloqueo("");
    return true;
  };

  const cambiarCantidad = (name, value) => {
    if (readOnly || (value === 0 && !puedeQuitar(name))) return;
    setInfraSelection((prev) => ({ ...prev, [name]: value }));
  };

  // Función para eliminar desde el resumen
  const handleRemoveFromSummary = (name, key) => {
    if (!puedeQuitar(name)) return;
    setIsReviewed(false);
    setValidationErrors([]);
    if (onValidationChange) onValidationChange(false);

    if (esCantidad(key)) {
      setInfraSelection((prev) => ({ ...prev, [name]: 0 }));
    } else {
      setSelectedServices((prev) => {
        const newState = { ...prev };
        delete newState[name];
        return newState;
      });
    }
  };

  const cartCategories = useMemo(() => categorias.map((c) => ({ ...c,
    items: origenes.filter((o) => o.categoriaId === c.key).map((o) => ({
      name: o.clave, label: o.nombreBase, qty: esCantidad(o.categoriaId) ? o.cantidad : null, key: c.key,
    })),
  })).filter((c) => c.items.length), [categorias, origenes]);

  const tercerizados = Object.entries(selectedServices).filter(([, data]) => data?.thirdParty && data?.centro);
  const currentCategory = categorias[activeTab]?.key;

  const groupedData = useMemo(() => {
    const list = masterData[currentCategory] || [];
    const filtered = list.filter((item) =>
      normalizarOrigen(item.nombre).includes(normalizarOrigen(searchTerm)),
    );
    return filtered.reduce((groups, item) => {
      const letter = item.nombre[0].toUpperCase();
      if (!groups[letter]) groups[letter] = [];
      groups[letter].push(item);
      return groups;
    }, {});
  }, [currentCategory, masterData, searchTerm]);

  const toggleService = (name) => {
    if (readOnly || (selectedServices[name] && !puedeQuitar(name))) return;
    setIsReviewed(false);
    setValidationErrors([]);
    if (onValidationChange) onValidationChange(false);
    setSelectedServices((prev) => {
      const newState = { ...prev };
      if (newState[name]) delete newState[name];
      else newState[name] = { thirdParty: false };
      return newState;
    });
  };

  const handleReview = () => {
    const errors = revisarServicios(origenes, anexoI, tipologia, catalogo);
    Object.entries(selectedServices).forEach(([name, data]) => {
      if (data?.thirdParty && !data.centro) errors.push(`Debe asociar un establecimiento para ${name}.`);
    });
    setValidationErrors(errors);
    setIsReviewed(true);
    onValidationChange?.(errors.length === 0);
  };

  if (loading)
    return (
      <Box sx={{ display: "flex", justifyContent: "center", p: 5 }}>
        <CircularProgress />
      </Box>
    );

  return (
    <Box sx={{ display: "flex", flexDirection: "column", gap: 2 }}>
      <Typography variant="h6" sx={{ fontWeight: "bold", color: "#25ade6" }}>
        SERVICIOS
      </Typography>

      {bloqueo && <Alert severity="warning" onClose={() => setBloqueo("")}>{bloqueo}</Alert>}
      <Box
        sx={{
          display: "flex",
          flexDirection: { xs: "column", lg: "row" },
          gap: 3,
        }}
      >
        <Box sx={{ flex: 1, display: "flex", flexDirection: "column" }}>
          {/* REFERENCIAS */}
          <Paper
            variant="outlined"
            sx={{
              p: 1.5,
              mb: 2,
              bgcolor: "#ffffff",
              display: "flex",
              alignItems: "center",
              gap: 3,
            }}
          >
            <Typography
              variant="caption"
              sx={{
                fontWeight: "bold",
                color: "#666",
                textTransform: "uppercase",
              }}
            >
              Reconocimiento:
            </Typography>
            <Stack direction="row" spacing={2}>
              <Box sx={{ display: "flex", alignItems: "center", gap: 0.5 }}>
                <Chip
                  label="Nacional"
                  size="small"
                  sx={{
                    bgcolor: "#2196f3",
                    color: "white",
                    fontSize: "0.65rem",
                    height: 20,
                  }}
                />
              </Box>
              <Box sx={{ display: "flex", alignItems: "center", gap: 0.5 }}>
                <Chip
                  label="Provincial"
                  size="small"
                  sx={{
                    bgcolor: "#4caf50",
                    color: "white",
                    fontSize: "0.65rem",
                    height: 20,
                  }}
                />
              </Box>
              <Box sx={{ display: "flex", alignItems: "center", gap: 0.5 }}>
                <Chip
                  label="Nacional y Provincial"
                  size="small"
                  sx={{
                    bgcolor: "#ff9800",
                    color: "white",
                    fontSize: "0.65rem",
                    height: 20,
                  }}
                />
              </Box>
            </Stack>
          </Paper>

          <Tabs
            value={activeTab}
            onChange={(e, v) => {
              setActiveTab(v);
              setSearchTerm("");
            }}
            variant="scrollable"
            scrollButtons="auto"
            sx={{ mb: 2, borderBottom: 1, borderColor: "divider" }}
          >
            {categorias.map((c) => <Tab key={c.key} label={c.label} />)}
          </Tabs>

          <TextField
            fullWidth
            size="small"
            placeholder="Buscar por nombre..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            sx={{ mb: 2, bgcolor: "white" }}
            slotProps={{ input: {
              startAdornment: (
                <InputAdornment position="start">
                  <SearchIcon />
                </InputAdornment>
              ),
            } }}
          />

          <Box sx={{ maxHeight: "550px", overflowY: "auto", pr: 1 }}>
            {Object.keys(groupedData)
              .sort()
              .map((letter) => (
                <Box key={letter} sx={{ mb: 3 }}>
                  <Typography
                    variant="subtitle2"
                    sx={{
                      bgcolor: "#f5f5f5",
                      px: 2,
                      py: 0.5,
                      mb: 1,
                      borderRadius: "4px",
                      fontWeight: "bold",
                      color: "#777",
                    }}
                  >
                    {letter}
                  </Typography>
                  <Box sx={{ display: "grid", gridTemplateColumns: { xs: "1fr", md: "repeat(2, minmax(0, 1fr))", xl: "repeat(3, minmax(0, 1fr))" }, gap: 1 }}>
                    {groupedData[letter].map((item) => {
                      const quantity = esCantidad(currentCategory);
                      const selectionKey = claveSeleccionada(item, quantity ? infraSelection : selectedServices, catalogo);
                      const isSelected = quantity ? infraSelection[selectionKey] > 0 : !!selectedServices[selectionKey];
                      return (
                        <Box key={item.id}>
                          <Box
                            sx={{
                              display: "flex",
                              alignItems: "center",
                              p: 0.5,
                              borderRadius: "4px",
                              backgroundColor: "transparent",
                            }}
                          >
                            <Box
                              sx={{
                                display: "flex",
                                alignItems: "center",
                                flex: 1,
                                minWidth: 0,
                              }}
                            >
                              {!esCantidad(currentCategory) && (
                                <Checkbox
                                  size="small"
                                  checked={isSelected}
                                  onChange={() => toggleService(selectionKey)}
                                  disabled={readOnly}
                                  sx={{
                                    color: getRecognitionColor(item.reconocimiento),
                                    "&.Mui-checked": {
                                      color: getRecognitionColor(
                                        item.reconocimiento,
                                      ),
                                    },
                                  }}
                                />
                              )}
                              <Typography
                                variant="body2"
                                noWrap
                                sx={{
                                  fontWeight: isSelected ? "bold" : "normal",
                                  fontSize: "0.7rem",
                                  ml: esCantidad(currentCategory) ? 1 : 0,
                                }}
                              >
                                {item.nombre}
                              </Typography>
                              {["COMPLEMENTARIO", "INTERNACION"].includes(currentCategory) && isSelected && (
                                <FormControlLabel
                                  sx={{ ml: 1, mr: 0, flexShrink: 0 }}
                                  control={
                                    <Switch
                                      size="small"
                                      checked={!!selectedServices[selectionKey]?.thirdParty}
                                      onChange={(e) =>
                                        handleToggleTercerizado(selectionKey, e.target.checked)
                                      }
                                    />
                                  }
                                  label={
                                    <Typography sx={{ fontSize: "0.65rem" }}>
                                      Tercerizado
                                    </Typography>
                                  }
                                />
                              )}
                            </Box>
                            {esCantidad(currentCategory) && (
                              <QuantitySelector
                                value={infraSelection[selectionKey] || 0}
                                onChange={(val) => cambiarCantidad(selectionKey, val)}
                                readOnly={readOnly}
                                label={item.nombre}
                              />
                            )}
                          </Box>
                        </Box>
                      );
                    })}
                  </Box>
                </Box>
              ))}
          </Box>
        </Box>

        <Box
          sx={{
            width: { xs: "100%", lg: "350px" },
            display: "flex",
            flexDirection: "column",
            gap: 2,
          }}
        >
          {/* RESUMEN DE SELECCIÓN (CARRITO) */}
          <Paper
            elevation={0}
            sx={{
              border: "2px solid #005596",
              borderRadius: "4px",
              overflow: "hidden",
              bgcolor: "white",
            }}
          >
            <Box sx={{ p: 1.5, backgroundColor: "#005596", color: "white" }}>
              <Typography variant="subtitle2" sx={{ fontWeight: "bold" }}>
                RESUMEN DE SELECCIÓN
              </Typography>
            </Box>
            <Box sx={{ p: 1, maxHeight: "350px", overflowY: "auto" }}>
              {cartCategories.length === 0 ? (
                <Typography
                  variant="caption"
                  sx={{
                    p: 2,
                    display: "block",
                    textAlign: "center",
                    color: "#999",
                  }}
                >
                  No hay selecciones
                </Typography>
              ) : (
                cartCategories.map((cat) => (
                  <Box key={cat.key} sx={{ mb: 2 }}>
                    <Typography
                      variant="caption"
                      sx={{
                        fontWeight: "bold",
                        color: "#005596",
                        textTransform: "uppercase",
                        fontSize: "0.65rem",
                        mb: 1,
                        display: "block",
                        px: 0.5,
                      }}
                    >
                      {cat.label}
                    </Typography>
                    <Stack spacing={0.5}>
                      {cat.items.map((item, idx) => (
                        <Box
                          key={idx}
                          sx={{
                            display: "flex",
                            justifyContent: "space-between",
                            alignItems: "center",
                            p: "4px 8px",
                            bgcolor: "white",
                            borderRadius: "4px",
                            border: `1px solid #ccc`,
                          }}
                        >
                          <Typography
                            variant="caption"
                            sx={{
                              fontSize: "0.68rem",
                              fontWeight: 500,
                              color: "#333",
                              maxWidth: "70%",
                            }}
                            noWrap
                          >
                            {item.label || item.name}{" "}
                            {item.qty !== null ? `(x${item.qty})` : ""}
                          </Typography>
                          {/* BOTÓN ELIMINAR DESDE CARRITO */}
                          <IconButton
                            size="small"
                            onClick={() =>
                              handleRemoveFromSummary(item.name, item.key)
                            }
                            sx={{ p: 0, color: "#d32f2f" }}
                          >
                            <CloseIcon sx={{ fontSize: "14px" }} />
                          </IconButton>
                        </Box>
                      ))}
                    </Stack>
                  </Box>
                ))
              )}
            </Box>
          </Paper>

          {/* RESUMEN DE ESTABLECIMIENTOS TERCERIZADOS */}
          <Paper
            elevation={0}
            sx={{
              border: "2px solid #005596",
              borderRadius: "4px",
              overflow: "hidden",
              bgcolor: "white",
            }}
          >
            <Box sx={{ p: 1.5, backgroundColor: "#005596", color: "white" }}>
              <Typography variant="subtitle2" sx={{ fontWeight: "bold" }}>
                RESUMEN DE ESTABLECIMIENTOS TERCERIZADOS
              </Typography>
            </Box>
            <Box sx={{ p: 1, maxHeight: "250px", overflowY: "auto" }}>
              {tercerizados.length === 0 ? (
                <Typography
                  variant="caption"
                  sx={{ p: 2, display: "block", textAlign: "center", color: "#999" }}
                >
                  No hay establecimientos tercerizados
                </Typography>
              ) : (
                <Stack spacing={1}>
                  {tercerizados.map(([name, data]) => (
                    <Box
                      key={name}
                      sx={{
                        p: "6px 8px",
                        borderRadius: "4px",
                        border: "1px solid #ccc",
                      }}
                    >
                      <Typography
                        variant="caption"
                        sx={{
                          display: "block",
                          fontWeight: "bold",
                          color: "#005596",
                          textTransform: "uppercase",
                          fontSize: "0.65rem",
                        }}
                      >
                        {name}
                      </Typography>
                      <Typography
                        variant="caption"
                        sx={{ display: "block", fontSize: "0.68rem", color: "#333" }}
                      >
                        {data.centro}
                      </Typography>
                    </Box>
                  ))}
                </Stack>
              )}
            </Box>
          </Paper>

          {/* PANEL DE REVISIÓN */}
          <Paper
            elevation={0}
            sx={{
              border: "2px solid #005596",
              borderRadius: "4px",
              position: "sticky",
              top: 20,
            }}
          >
            <Box sx={{ p: 1.5, backgroundColor: "#005596", color: "white" }}>
              <Typography variant="subtitle2" sx={{ fontWeight: "bold" }}>
                REVISIÓN DE DATOS CARGADOS
              </Typography>
            </Box>
            <Box sx={{ p: 2 }}>
              {isReviewed && validationErrors.length === 0 && (
                <Box
                  sx={{
                    mb: 2,
                    p: 1,
                    bgcolor: "#e8f5e9",
                    border: "1px solid #4caf50",
                    borderRadius: "4px",
                    textAlign: "center",
                  }}
                >
                  <CheckCircleIcon sx={{ color: "#4caf50", fontSize: 20 }} />
                  <Typography
                    variant="caption"
                    display="block"
                    sx={{ fontWeight: "bold", color: "#2e7d32" }}
                  >
                    LISTO PARA AVANZAR
                  </Typography>
                </Box>
              )}
              {validationErrors.length > 0 && (
                <Box
                  sx={{
                    mb: 2,
                    p: 1,
                    bgcolor: "#fff3e0",
                    border: "1px solid #ff9800",
                    borderRadius: "4px",
                  }}
                >
                  <Typography
                    variant="caption"
                    sx={{
                      fontWeight: "bold",
                      color: "#e65100",
                      display: "flex",
                      alignItems: "center",
                      gap: 0.5,
                      mb: 1,
                    }}
                  >
                    <WarningAmberIcon fontSize="inherit" /> FALTANTES:
                  </Typography>
                  {validationErrors.map((err, i) => (
                    <Typography
                      key={i}
                      variant="caption"
                      display="block"
                      sx={{ fontSize: "0.62rem", mb: 0.5 }}
                    >
                      • {err}
                    </Typography>
                  ))}
                </Box>
              )}
              <Button
                fullWidth
                variant="contained"
                startIcon={<FactCheckIcon />}
                onClick={handleReview}
                sx={{ bgcolor: "#005596", fontWeight: "bold" }}
              >
                REVISAR DATOS
              </Button>
            </Box>
          </Paper>
        </Box>
      </Box>

      <Dialog
        open={tercerizadoModal.open}
        onClose={handleCancelTercerizado}
        fullWidth
        maxWidth="sm"
      >
        <DialogTitle sx={{ fontWeight: "bold", color: "#005596" }}>
          Asociar centro de diálisis tercerizado
        </DialogTitle>
        <DialogContent>
          <Typography variant="body2" sx={{ mb: 2, mt: 1 }}>
            Ingrese el centro de diálisis tercerizado que brinda el servicio de diálisis
          </Typography>
          <Autocomplete
            options={CENTROS_DIALISIS}
            value={centroSeleccionado}
            onChange={(e, val) => setCentroSeleccionado(val)}
            noOptionsText="No se encontraron centros"
            renderInput={(params) => (
              <TextField
                {...params}
                size="small"
                placeholder="Buscar centro habilitado..."
              />
            )}
          />
        </DialogContent>
        <DialogActions sx={{ px: 3, pb: 2 }}>
          <Button onClick={handleCancelTercerizado} color="inherit">
            Cancelar
          </Button>
          <Button
            variant="contained"
            onClick={handleAcceptTercerizado}
            disabled={!centroSeleccionado}
            sx={{ bgcolor: "#005596" }}
          >
            Aceptar
          </Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
};

export default ServicesStep;
