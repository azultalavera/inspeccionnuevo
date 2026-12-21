import React, { useState } from "react";
import { TextField, InputAdornment, IconButton, Popover, Box, Typography } from "@mui/material";
import EventIcon from "@mui/icons-material/Event";
import ChevronLeftIcon from "@mui/icons-material/ChevronLeft";
import ChevronRightIcon from "@mui/icons-material/ChevronRight";
import ArrowDropDownIcon from "@mui/icons-material/ArrowDropDown";
import { parsearFecha, formatearFecha, MESES } from "./resolucionStore";

const LETRAS = ["L", "M", "M", "J", "V", "S", "D"];
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);

/**
 * Campo de fecha dd/mm/aaaa con calendario (igual al DatePicker de staging).
 * modo "anio": solo año (YYYY).
 */
export default function FechaInput({ label, value, onChange, soloHabiles = false, disabled = false, modo = "fecha", sx, placeholder }) {
  const [ancla, setAncla] = useState(null);
  const base = parsearFecha(value) || new Date();
  const [mes, setMes] = useState(new Date(base.getFullYear(), base.getMonth(), 1));

  const abrir = (e) => {
    const b = parsearFecha(value) || new Date();
    setMes(new Date(b.getFullYear(), b.getMonth(), 1));
    setAncla(e.currentTarget);
  };

  const dias = [];
  const offset = (mes.getDay() + 6) % 7;
  for (let i = 0; i < offset; i++) dias.push(null);
  const total = new Date(mes.getFullYear(), mes.getMonth() + 1, 0).getDate();
  for (let d = 1; d <= total; d++) dias.push(new Date(mes.getFullYear(), mes.getMonth(), d));
  const sel = parsearFecha(value);

  const anioActual = new Date().getFullYear();
  const anios = Array.from({ length: 12 }, (_, i) => anioActual - 6 + i);

  return (
    <>
      <TextField
        variant="standard"
        label={label}
        placeholder={placeholder ?? (modo === "anio" ? "YYYY" : "DD/MM/YYYY")}
        value={value}
        disabled={disabled}
        onChange={(e) => {
          const limpio = e.target.value.replace(modo === "anio" ? /\D/g : /[^\d/]/g, "");
          onChange(limpio.slice(0, modo === "anio" ? 4 : 10));
        }}
        sx={sx}
        slotProps={{
          inputLabel: { shrink: value ? true : undefined },
          input: {
          endAdornment: (
            <InputAdornment position="end">
              <IconButton size="small" onClick={abrir} disabled={disabled}>
                <EventIcon fontSize="small" />
              </IconButton>
            </InputAdornment>
          ),
        } }}
      />
      <Popover open={!!ancla} anchorEl={ancla} onClose={() => setAncla(null)} anchorOrigin={{ vertical: "top", horizontal: "left" }} transformOrigin={{ vertical: "bottom", horizontal: "left" }}>
        {modo === "anio" ? (
          <Box sx={{ p: 2, width: 240, display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 1 }}>
            {anios.map((a) => (
              <Box
                key={a}
                onClick={() => { onChange(String(a)); setAncla(null); }}
                sx={{ textAlign: "center", py: 0.75, borderRadius: 4, cursor: "pointer", fontSize: 14, bgcolor: String(a) === value ? "#1976d2" : "transparent", color: String(a) === value ? "#fff" : "inherit", "&:hover": { bgcolor: String(a) === value ? "#1976d2" : "rgba(0,0,0,0.04)" } }}
              >
                {a}
              </Box>
            ))}
          </Box>
        ) : (
          <Box sx={{ p: 2, width: 240 }}>
            <Box sx={{ display: "flex", alignItems: "center", justifyContent: "space-between", mb: 1.5 }}>
              <Typography sx={{ fontSize: 14, fontWeight: 500, display: "flex", alignItems: "center" }}>
                {cap(MESES[mes.getMonth()])} {mes.getFullYear()} <ArrowDropDownIcon sx={{ fontSize: 20, color: "#666" }} />
              </Typography>
              <Box>
                <IconButton size="small" onClick={() => setMes(new Date(mes.getFullYear(), mes.getMonth() - 1, 1))}><ChevronLeftIcon fontSize="small" /></IconButton>
                <IconButton size="small" onClick={() => setMes(new Date(mes.getFullYear(), mes.getMonth() + 1, 1))}><ChevronRightIcon fontSize="small" /></IconButton>
              </Box>
            </Box>
            <Box sx={{ display: "grid", gridTemplateColumns: "repeat(7, 1fr)", rowGap: 1, textAlign: "center" }}>
              {LETRAS.map((l, i) => (
                <Typography key={i} sx={{ fontSize: 11, color: "#666" }}>{l}</Typography>
              ))}
              {dias.map((d, i) => {
                if (!d) return <span key={i} />;
                const finde = d.getDay() === 0 || d.getDay() === 6;
                const deshab = soloHabiles && finde;
                const activo = sel && d.getTime() === sel.getTime();
                return (
                  <Box
                    key={i}
                    onClick={() => { if (!deshab) { onChange(formatearFecha(d)); setAncla(null); } }}
                    sx={{
                      fontSize: 11, width: 26, height: 26, lineHeight: "26px", mx: "auto", borderRadius: "50%",
                      cursor: deshab ? "default" : "pointer",
                      color: deshab ? "rgba(0,0,0,0.3)" : activo ? "#fff" : "rgba(0,0,0,0.87)",
                      bgcolor: activo ? "#1976d2" : "transparent",
                      "&:hover": { bgcolor: deshab ? "transparent" : activo ? "#1976d2" : "rgba(0,0,0,0.04)" },
                    }}
                  >
                    {d.getDate()}
                  </Box>
                );
              })}
            </Box>
          </Box>
        )}
      </Popover>
    </>
  );
}
