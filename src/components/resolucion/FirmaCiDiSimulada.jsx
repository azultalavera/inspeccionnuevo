import React, { useState } from "react";
import { Dialog, Box, Typography, TextField, Button, IconButton } from "@mui/material";
import CloseIcon from "@mui/icons-material/Close";
import LockOutlinedIcon from "@mui/icons-material/LockOutlined";
import DescriptionOutlinedIcon from "@mui/icons-material/DescriptionOutlined";
import DrawOutlinedIcon from "@mui/icons-material/DrawOutlined";

/**
 * Representa la pestaña de FirmaCiDi donde el firmante se identifica y confirma.
 * En el sistema real es un sitio externo que se abre en otra pestaña
 * (urlCompletitudCreacion). El mecanismo de autenticación está pendiente de
 * confirmar con FirmaCiDi: acá se simula con un código de 6 dígitos.
 * onTerminar(accion): "FIRMADO" | "RECHAZADO" | null (cerró sin terminar).
 */
export default function FirmaCiDiSimulada({ open, url, documento, firmante, cuil, onTerminar }) {
  const [codigo, setCodigo] = useState("");
  const cerrar = (accion) => { setCodigo(""); onTerminar(accion); };

  return (
    <Dialog open={open} onClose={() => cerrar(null)} maxWidth={false} slotProps={{ paper: { sx: { width: 720, borderRadius: "10px", overflow: "hidden" } } }}>
      {/* Barra de navegador simulada */}
      <Box sx={{ bgcolor: "#dee1e6", px: 1.5, pt: 1, pb: 1 }}>
        <Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
          <Box sx={{ bgcolor: "#fff", borderRadius: "8px 8px 0 0", px: 1.5, py: 0.5, fontSize: 12, display: "flex", alignItems: "center", gap: 1 }}>
            FirmaCiDi
            <IconButton size="small" onClick={() => cerrar(null)} sx={{ p: 0.25 }}><CloseIcon sx={{ fontSize: 14 }} /></IconButton>
          </Box>
        </Box>
        <Box sx={{ bgcolor: "#fff", borderRadius: 4, px: 1.5, py: 0.5, mt: 0.75, fontSize: 12, color: "#5f6368", display: "flex", alignItems: "center", gap: 0.75 }}>
          <LockOutlinedIcon sx={{ fontSize: 14 }} /> {url}
        </Box>
      </Box>
      <Box sx={{ bgcolor: "#fff8e1", color: "#795548", fontSize: 11.5, px: 2, py: 0.75, borderBottom: "1px solid #ffe082" }}>
        Simulación del prototipo: en el sistema real esta pantalla pertenece a FirmaCiDi y se abre en otra pestaña del navegador.
      </Box>

      {/* Contenido de FirmaCiDi */}
      <Box sx={{ bgcolor: "#00695c", color: "#fff", px: 3, py: 2 }}>
        <Typography sx={{ fontSize: 20, fontWeight: 700 }}>FirmaCiDi</Typography>
        <Typography sx={{ fontSize: 12, opacity: 0.85 }}>Solicitud de firma digital</Typography>
      </Box>
      <Box sx={{ px: 3, py: 2.5 }}>
        <Box sx={{ display: "flex", gap: 1.5, alignItems: "center", border: "1px solid #e0e0e0", borderRadius: 2, p: 1.5 }}>
          <DescriptionOutlinedIcon sx={{ color: "#00695c", fontSize: 32 }} />
          <Box>
            <Typography sx={{ fontSize: 14, fontWeight: 600 }}>{documento}</Typography>
            <Typography sx={{ fontSize: 12, color: "#616161" }}>Solicitado por: ClicSalud - Ministerio de Salud</Typography>
          </Box>
        </Box>
        <Typography sx={{ fontSize: 13, mt: 2 }}>
          Firmante: <strong>{firmante}</strong> · CUIL {cuil}
        </Typography>
        <Typography sx={{ fontSize: 13, mt: 2, fontWeight: 600 }}>Autenticación del firmante</Typography>
        <Typography sx={{ fontSize: 12, color: "#616161", mb: 1 }}>
          Ingrese el código de verificación para confirmar su firma. (Mecanismo a confirmar con FirmaCiDi; en el prototipo sirve cualquier código de 6 dígitos.)
        </Typography>
        <TextField size="small" label="Código de verificación" value={codigo} onChange={(e) => setCodigo(e.target.value.replace(/\D/g, "").slice(0, 6))} sx={{ width: 220 }} />
        <Box sx={{ display: "flex", justifyContent: "flex-end", gap: 1.5, mt: 3 }}>
          <Button variant="outlined" color="error" onClick={() => cerrar("RECHAZADO")}>Rechazar</Button>
          <Button variant="contained" startIcon={<DrawOutlinedIcon />} disabled={codigo.length !== 6} onClick={() => cerrar("FIRMADO")} sx={{ bgcolor: "#00695c", "&:hover": { bgcolor: "#004d40" } }}>
            Firmar
          </Button>
        </Box>
      </Box>
    </Dialog>
  );
}
