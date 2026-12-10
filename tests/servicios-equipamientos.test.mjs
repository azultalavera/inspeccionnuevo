import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  catalogoDeTipologia, claveDeOrigen, claveSeleccionada, origenesSeleccionados,
  calcularRequisitosEquipamiento, revisarServicios, dependenciasDelOrigen,
} from '../src/components/efector/steps/serviciosEquipamiento.js';
import { catalogoDeEquipos, tiposDeEquipoDelTramite, claveTipologia } from '../src/components/efector/steps/serviciosEquipamiento.js';
import { archivosImportados, quitarImportacion } from '../src/components/efector/steps/importacionEquipamientos/excelEquipamientos.js';
import { construirContexto, generarPlantilla, generarInformativo, generarArchivoNoProcesados, procesarArchivo } from '../src/components/efector/steps/importacionEquipamientos/excelEquipamientos.js';
import { validarDatosUnidad, ordenarEquipamientos, camposRequeridos, esDatoVacio, validarEquipamientosRegistrados } from '../src/components/efector/steps/validacionEquipamiento.js';

const leer = (ruta) => JSON.parse(readFileSync(new URL(ruta, import.meta.url), 'utf8'));
const listado = leer('../src/data/listadoOrigenes.json').origenes;
const db = leer('../src/data/masterDb.json');
const tipologia = 'CLÍNICA, SANATORIO U HOSPITAL PRIVADO';
const catalogo = catalogoDeTipologia(listado, tipologia);
const contexto = (servicios, infra) => {
  const origenes = origenesSeleccionados(servicios, infra, catalogo);
  const requisitos = calcularRequisitosEquipamiento(db.equipamientos, origenes, tipologia);
  return construirContexto({ serviceNames: origenes.map((o) => o.clave), selectedServices: servicios,
    infraSelection: infra, origenesDetalle: origenes, requisitos, catalogoDB: db.equipamientos,
    numeroTramite: '2026-PRUEBA', idTramite: 'ID-PRUEBA' });
};
const archivo = async (libro) => {
  const bytes = await libro.xlsx.writeBuffer();
  return { name: 'plantilla.xlsx', size: bytes.byteLength, arrayBuffer: async () => bytes };
};

test('el catálogo respeta las marcas de CSH y distingue servicio de camas', () => {
  assert.equal(catalogo.length, 164);
  const coronarias = catalogo.filter((o) => o.nombre === 'UNIDAD CORONARIA');
  assert.equal(coronarias.length, 2);
  assert.notEqual(claveDeOrigen(coronarias[0], catalogo), claveDeOrigen(coronarias[1], catalogo));
  assert.ok(catalogo.some((o) => o.categoriaId === 'DIFERENCIADO'));
  assert.ok(!catalogoDeTipologia(listado, 'CENTRO DE DIÁLISIS').some((o) => o.categoriaId === 'DIFERENCIADO'));
});

test('las cantidades anteriores siguen visibles en el selector del catálogo', () => {
  const item = catalogo.find((o) => o.nombre === 'UNIDAD CORONARIA' && o.categoriaId === 'CAMA');
  assert.equal(claveSeleccionada(item, { 'Camas de Unidad Coronaria (UCO)': 6 }, catalogo), 'Camas de Unidad Coronaria (UCO)');
});

test('la regla proporcional de UCO usa seis camas, no un servicio', () => {
  const ctx = contexto({ 'UNIDAD CORONARIA': {} }, { 'Camas de Unidad Coronaria (UCO)': 6 });
  const bomba = ctx.origenes.flatMap((o) => o.requisitos).find((r) => r.id === '43');
  assert.equal(bomba.cantidadRequerida, 4);
  assert.equal(bomba.cantidadInfraestructura, 6);
  const ctxNuevo = contexto({ 'UNIDAD CORONARIA': {} }, { 'Camas de Unidad Coronaria (UCO)': 9 });
  assert.equal(ctxNuevo.origenes.flatMap((o) => o.requisitos).find((r) => r.id === '43').cantidadRequerida, 6);
});

test('no inventa una cantidad de infraestructura cuando falta la base', () => {
  const ctx = contexto({ 'UNIDAD CORONARIA': {} }, {});
  const bomba = ctx.origenes.flatMap((o) => o.requisitos).find((r) => r.id === '43');
  assert.match(bomba.errorCalculo, /infraestructura de base/);
});

test('la revisión de Servicios detecta infraestructura faltante', () => {
  let origenes = origenesSeleccionados({ GUARDIA: {} }, {}, catalogo);
  assert.ok(revisarServicios(origenes, db.infraestructura, tipologia, catalogo).some((e) => e.includes('SHOCK ROOM')));
  origenes = origenesSeleccionados({ GUARDIA: {} }, { 'SHOCK ROOM': 1, 'USO TRANSITORIO (Guardia, Onco, CA Quirurg)': 1 }, catalogo);
  assert.deepEqual(revisarServicios(origenes, db.infraestructura, tipologia, catalogo), []);
});

test('la eliminación de un origen reconoce sus equipos y RRHH', () => {
  const origen = origenesSeleccionados({ GUARDIA: {} }, {}, catalogo)[0];
  const bloqueos = dependenciasDelOrigen(origen, [{ origen: 'GUARDIA', marca: 'MARCA' }], [{ origen: 'GUARDIA' }], [], catalogo);
  assert.deepEqual(bloqueos, ['Equipamientos', 'Recursos Humanos']);
});

test('la plantilla y el informativo se regeneran con la cantidad actual', async () => {
  const ctx = contexto({ 'UNIDAD CORONARIA': {} }, { 'Camas de Unidad Coronaria (UCO)': 6 });
  const plantilla = await generarPlantilla(ctx, []);
  const filas = plantilla.getWorksheet('MARCA_MODELO_SERIE').getRows(2, 10);
  assert.equal(filas.filter((r) => r.getCell(2).value === 'BOMBA DE INFUSIÓN').length, 4);
  const informativo = await generarInformativo(ctx);
  const hoja = informativo.getWorksheet('REQUISITOS_POR_ORIGEN');
  let fila;
  hoja.eachRow((r) => { if (r.getCell(2).value === 'BOMBA DE INFUSIÓN') fila = r; });
  assert.equal(fila.getCell(7).value, 4);
  assert.equal(fila.getCell(9).value, 6);
});

test('la importación rechaza otro trámite, pero no una plantilla anterior al cambio de camas', async () => {
  const ctx = contexto({ 'UNIDAD CORONARIA': {} }, { 'Camas de Unidad Coronaria (UCO)': 6 });
  const libro = await generarPlantilla(ctx, []);
  const fila = libro.getWorksheet('MARCA_MODELO_SERIE').getRow(2);
  fila.getCell(5).value = 'ABC'; fila.getCell(6).value = 'M1'; fila.getCell(7).value = 'UCO-1'; fila.getCell(8).value = 'PROPIO';
  const file = await archivo(libro);
  let resultado = await procesarArchivo(file, { ...ctx, idTramite: 'OTRO' }, []);
  assert.match(resultado.errorArchivo, /otro trámite/);
  resultado = await procesarArchivo(file, contexto({ 'UNIDAD CORONARIA': {} }, { 'Camas de Unidad Coronaria (UCO)': 9 }), []);
  assert.equal(resultado.errorArchivo, undefined);
});

test('una fila con sólo Condición se omite: es vacía si no tiene marca, modelo ni serie', async () => {
  const ctx = contexto({ GUARDIA: {} }, {});
  const libro = await generarPlantilla(ctx, []);
  const hoja = libro.getWorksheet('MARCA_MODELO_SERIE');
  hoja.getRow(2).getCell(8).value = 'PROPIO';
  completarFila(hoja.getRow(3), 'ELECTROCARDIÓGRAFO', 'SN-1');
  const resultado = await procesarArchivo(await archivo(libro), ctx, []);
  assert.equal(resultado.errorArchivo, undefined);
  assert.equal(resultado.errores.length, 0);
  assert.equal(resultado.nuevos, 1);
  assert.ok(resultado.pendientesOmitidos > 0);
});

test('carga manual y Excel usan los mismos campos obligatorios y PM opcional', async () => {
  const datos = { marca: 'MARCA', modelo: '', serie: '-', condicion: 'Propio', numeroPM: '' };
  assert.match(validarDatosUnidad(datos).join(' '), /Modelo, Serie/);
  assert.deepEqual(validarDatosUnidad({ ...datos, modelo: 'MODELO', serie: '123' }), []);
  assert.ok(validarDatosUnidad({ ...datos, modelo: 'MODELO', serie: '123', condicion: 'No declarado' }).length > 0);
  const ctx = contexto({ GUARDIA: {} }, {});
  const libro = await generarPlantilla(ctx, []);
  const fila = libro.getWorksheet('MARCA_MODELO_SERIE').getRow(2);
  fila.getCell(5).value = datos.marca;
  fila.getCell(6).value = datos.modelo;
  fila.getCell(7).value = datos.serie;
  fila.getCell(8).value = datos.condicion;
  const resultado = await procesarArchivo(await archivo(libro), ctx, []);
  assert.equal(resultado.errores[0].error, validarDatosUnidad(datos).join(' · '));
});

test('la grilla ordena requeridos, extras, forma de carga y nombre', () => {
  const ordenados = ordenarEquipamientos([
    { equipamiento: 'A extra', isExtra: true },
    { equipamiento: 'Z requerido', soloExistencia: false },
    { equipamiento: 'B requerido', soloExistencia: true },
    { equipamiento: 'A requerido', soloExistencia: true },
    { equipamiento: 'B extra', soloExistencia: true, isExtra: true },
  ]);
  assert.deepEqual(ordenados.map((e) => e.equipamiento), ['A requerido', 'B requerido', 'Z requerido', 'B extra', 'A extra']);
});

test('resolver las 101 opciones de Servicios no vuelve a congelar la pantalla', () => {
  const seleccion = { GUARDIA: {}, 'UCI (CUIDADOS INTERMEDIOS)': {}, 'UTI (TERAPIA INTENSIVA ADULTOS)': {}, 'UNIDAD CORONARIA': {} };
  const inicio = performance.now();
  for (const item of catalogo.filter((o) => o.categoriaId === 'SERVICIO')) claveSeleccionada(item, seleccion, catalogo);
  assert.ok(performance.now() - inicio < 1000, 'la resolución de opciones debe quedar por debajo de un segundo');
});

test('todas las reglas locales se vinculan al catálogo y los duplicados se agrupan', () => {
  const servicios = Object.fromEntries(catalogo.filter((o) => !['CAMA','SALA','CONSULTORIO','DIFERENCIADO'].includes(o.categoriaId)).map((o) => [claveDeOrigen(o,catalogo),{}]));
  const infra = Object.fromEntries(catalogo.filter((o) => ['CAMA','SALA','CONSULTORIO','DIFERENCIADO'].includes(o.categoriaId)).map((o) => [claveDeOrigen(o,catalogo),6]));
  const reglas = calcularRequisitosEquipamiento(db.equipamientos, origenesSeleccionados(servicios,infra,catalogo),tipologia);
  const ids = new Set(reglas.flatMap((r) => r.idsEquivalentes));
  assert.ok(db.equipamientos.every((r) => ids.has(r.id)));
  assert.equal(reglas.filter((r) => r.origen === 'GUARDIA' && r.equipamiento === 'CARDIODESFIBRILADOR').length,1);
  assert.equal(reglas.find((r) => r.id === '39').soloExistencia,false);
  assert.equal(reglas.find((r) => r.id === '22').cantidadFinalCalculada,6);
});

const unidad = (serie='EXISTENTE-1',tipo='CARDIODESFIBRILADOR') => ({id:tipo==='CARDIODESFIBRILADOR'?'1':'2',subId:serie,origen:'GUARDIA',equipamiento:tipo,marca:'ABC',modelo:'M1',serie,condicion:'Propio',numeroPM:'',soloExistencia:false});
const completarFila = (fila, tipo, serie, modelo='M1') => {
  fila.getCell(1).value='GUARDIA'; fila.getCell(2).value=tipo;
  fila.getCell(5).value='ABC';fila.getCell(6).value=modelo;fila.getCell(7).value=serie;fila.getCell(8).value='PROPIO';
};

test('una plantilla anterior a cambios manuales se importa y no borra lo cargado a mano', async () => {
  const ctx=contexto({GUARDIA:{}},{}), anterior=[unidad()];
  const libro=await generarPlantilla(ctx,anterior);
  completarFila(libro.getWorksheet('MARCA_MODELO_SERIE').getRow(60),'ELECTROCARDIÓGRAFO','DESDE-EXCEL');
  const file=await archivo(libro);
  for(const actual of [[],[{...anterior[0],modelo:'CORREGIDO'}],[...anterior,unidad('MANUAL-2','ELECTROCARDIÓGRAFO')]]) {
    const copia=structuredClone(actual);
    const r=await procesarArchivo(file,ctx,actual);
    assert.equal(r.errorArchivo,undefined);
    assert.deepEqual(actual,copia);
    assert.ok(r.equiposCargados.some((u)=>u.serie==='DESDE-EXCEL'));
    for(const u of actual) assert.ok(r.equiposCargados.some((c)=>c.serie===u.serie), 'la importación nunca borra');
  }
  // Regla vigente: una serie ya cargada en el mismo origen y tipo se actualiza con los datos del Excel.
  const r=await procesarArchivo(file,ctx,[{...anterior[0],modelo:'CORREGIDO'}]);
  assert.equal(r.equiposCargados.find((u)=>u.serie==='EXISTENTE-1').modelo,'M1');
});

test('una plantilla anterior informa por fila los orígenes que ya no están declarados', async () => {
  const anterior=contexto({GUARDIA:{}},{});
  const libro=await generarPlantilla(anterior,[]);
  completarFila(libro.getWorksheet('MARCA_MODELO_SERIE').getRow(2),'CARDIODESFIBRILADOR','QUITADO-1');
  const actual=contexto({ 'UNIDAD CORONARIA': {} }, { 'Camas de Unidad Coronaria (UCO)': 6 });
  const r=await procesarArchivo(await archivo(libro),actual,[]);
  assert.equal(r.errorArchivo,undefined);
  assert.ok(r.errores.some((e)=>e.fila===2&&/no corresponde a los declarados/.test(e.error)));
});

test('separar filas pendientes, nuevas, actualizadas, sin cambios y errores', async () => {
  const ctx=contexto({GUARDIA:{}},{}), actuales=[unidad(),unidad('EXISTENTE-2','ELECTROCARDIÓGRAFO')];
  const libro=await generarPlantilla(ctx,actuales), hoja=libro.getWorksheet('MARCA_MODELO_SERIE');
  hoja.getRow(2).getCell(6).value='M2';
  completarFila(hoja.getRow(4),'CARDIODESFIBRILADOR','NUEVA-3');
  hoja.getRow(5).getCell(1).value='GUARDIA';hoja.getRow(5).getCell(2).value='CARDIODESFIBRILADOR';hoja.getRow(5).getCell(5).value='SOLO-MARCA';
  const r=await procesarArchivo(await archivo(libro),ctx,actuales);
  assert.equal(r.nuevos,1);assert.equal(r.actualizados,1);assert.equal(r.sinCambios,1);
  assert.ok(r.pendientesOmitidos>0);assert.equal(r.errores.length,1);
  assert.equal(r.errores[0].hoja,'MARCA_MODELO_SERIE');assert.equal(r.errores[0].fila,5);
  assert.match(r.errores[0].campo,/Modelo, Serie, Condición/);
  // Filas no procesadas: mismo formato, solo esas filas y MOTIVO al final; se corrigen y se reimportan.
  const noProcesados=await generarArchivoNoProcesados(ctx,r);
  const hojaNP=noProcesados.getWorksheet('MARCA_MODELO_SERIE');
  assert.equal(hojaNP.actualRowCount,2);                                                // encabezado + la fila con error
  assert.equal(hojaNP.getRow(1).getCell(11).value,'MOTIVO');
  assert.match(hojaNP.getRow(2).getCell(11).value,/^Fila 5 del archivo importado: Falta completar: Modelo, Serie, Condición/);
  assert.equal(hojaNP.getRow(2).getCell(6).fill.fgColor.argb,'FFFFCDD2');        // MODELO marcado para corregir
  completarFila(hojaNP.getRow(2),'CARDIODESFIBRILADOR','CORREGIDA-4');
  const correccion=await procesarArchivo(await archivo(noProcesados),ctx,r.equiposCargados);
  assert.equal(correccion.errorArchivo,undefined);assert.equal(correccion.nuevos,1);assert.equal(correccion.errores.length,0);
  assert.equal(correccion.repetidos.length,0);
});

test('el archivo de filas no procesadas incluye las repetidas con su motivo', async () => {
  const ctx=contexto({GUARDIA:{}},{}),libro=await generarPlantilla(ctx,[]),hoja=libro.getWorksheet('MARCA_MODELO_SERIE');
  completarFila(hoja.getRow(60),'CARDIODESFIBRILADOR','R-1');completarFila(hoja.getRow(61),'CARDIODESFIBRILADOR','R-1');
  const r=await procesarArchivo(await archivo(libro),ctx,[]);
  const np=(await generarArchivoNoProcesados(ctx,r)).getWorksheet('MARCA_MODELO_SERIE');
  assert.equal(np.actualRowCount,2);
  assert.match(np.getRow(2).getCell(11).value,/^Fila 61 del archivo importado: Repetida: .*la fila 60 de este archivo/);
  assert.deepEqual(r.porOrigen.GUARDIA,{nuevos:1,actualizados:0,sinCambios:0,errores:0,repetidos:1});
});

test('un equipo por unidad cargado en SOLO_EXISTENCIA se marca en la columna tipo sin romper la descarga', async () => {
  const ctx=contexto({GUARDIA:{}},{}),libro=await generarPlantilla(ctx,[]),se=libro.getWorksheet('SOLO_EXISTENCIA');
  ['GUARDIA','CARDIODESFIBRILADOR','',null,1].forEach((v,i)=>{ if(v!==null) se.getRow(60).getCell(i+1).value=v; });
  const r=await procesarArchivo(await archivo(libro),ctx,[]);
  assert.equal(r.errores.length,1);assert.equal(r.errores[0].campo,'Tipo de equipo / Hoja');
  const np=(await generarArchivoNoProcesados(ctx,r)).getWorksheet('SOLO_EXISTENCIA');
  assert.equal(np.actualRowCount,2);
  assert.equal(np.getRow(2).getCell(2).fill.fgColor.argb,'FFFFCDD2');            // TIPO DE EQUIPO marcado para corregir
  assert.match(np.getRow(2).getCell(7).value,/^Fila 60 del archivo importado: Este equipo se declara por marca, modelo y serie/);
});

test('los tipos de equipo salen del listado oficial (el mismo para todas las tipologías), con su forma de carga', async () => {
  const listadoEquipos = leer('../src/data/listadoEquipos.json');
  const csh = catalogoDeEquipos(listadoEquipos, tipologia), nombres = csh.map((e) => e.equipamiento);
  assert.equal(listadoEquipos.equipos.length, 106);
  assert.equal(csh.length, 106);
  assert.ok(nombres.includes('ESTETOSCOPIO') && nombres.includes('CAMPANA DE FLUJO LAMINAR'));
  assert.ok(nombres.includes('OXÍGENO CENTRAL'));                                      // marcado solo para Centro de Oncología: igual se lista
  assert.deepEqual(catalogoDeEquipos(listadoEquipos, 'CENTRO DE DIÁLISIS'), csh);
  assert.notEqual(claveTipologia('LABORATORIO DE ANÁLISIS CLÍNICOS'), 'CSH');
  // Contexto con el listado: los requeridos siguen con la forma de su requisito.
  const origenes = origenesSeleccionados({ GUARDIA: {} }, {}, catalogo);
  const requisitos = calcularRequisitosEquipamiento(db.equipamientos, origenes, tipologia);
  const ctx = construirContexto({ serviceNames: origenes.map((o) => o.clave), selectedServices: { GUARDIA: {} }, infraSelection: {},
    origenesDetalle: origenes, requisitos, catalogoDB: tiposDeEquipoDelTramite(listadoEquipos, tipologia, requisitos),
    numeroTramite: '2026-PRUEBA', idTramite: 'ID-PRUEBA' });
  const libro = await generarPlantilla(ctx, []), mms = libro.getWorksheet('MARCA_MODELO_SERIE'), se = libro.getWorksheet('SOLO_EXISTENCIA');
  completarFila(mms.getRow(60), 'CAMPANA DE FLUJO LAMINAR', 'CFL-1');                    // extra por unidad
  completarFila(mms.getRow(61), 'ESTETOSCOPIO', 'EST-1');                                // el listado sugiere cantidad, pero Guardia no lo exige: a elección
  completarFila(mms.getRow(62), 'ELECTROCARDIÓGRAFOS, DOS (2) CADA OCHO (8) CAMAS NO MENOS DE DOS (2) EN LA UNIDAD.', 'X-1');
  [['GUARDIA', 'ESTETOSCOPIO', '', null, 2]].forEach((v) => v.forEach((x, i) => { if (x !== null) se.getRow(60).getCell(i + 1).value = x; }));
  const filaOximetro = [...Array(se.actualRowCount).keys()].map((i) => se.getRow(i + 1))
    .find((f) => f.getCell(2).value === 'OXÍMETRO DE PULSO/MONITOR MULTIPARAMÉTRICO');
  filaOximetro.getCell(5).value = 1;                                                      // requerido en Guardia por cantidad
  const r = await procesarArchivo(await archivo(libro), ctx, []);
  assert.equal(r.errorArchivo, undefined);
  // ESTETOSCOPIO en las dos hojas del mismo origen: la primera (MARCA_MODELO_SERIE) fija la forma.
  assert.equal(r.nuevos, 3);
  assert.deepEqual(r.errores.map((e) => [e.hoja, e.fila, e.error]), [
    ['MARCA_MODELO_SERIE', 62, 'El tipo de equipo no existe en el listado'],
    ['SOLO_EXISTENCIA', 60, 'Este equipo ya está declarado por marca, modelo y serie en este origen: cárguelo en la hoja MARCA_MODELO_SERIE'],
  ]);
  assert.equal(r.equiposCargados.find((u) => u.serie === 'EST-1').soloExistencia, false);
});

test('un equipo que el origen no exige se declara en la hoja que elija el Efector', async () => {
  const listadoEquipos = leer('../src/data/listadoEquipos.json');
  const origenes = origenesSeleccionados({ GUARDIA: {} }, {}, catalogo);
  const requisitos = calcularRequisitosEquipamiento(db.equipamientos, origenes, tipologia);
  const ctx = construirContexto({ serviceNames: origenes.map((o) => o.clave), selectedServices: { GUARDIA: {} }, infraSelection: {},
    origenesDetalle: origenes, requisitos, catalogoDB: tiposDeEquipoDelTramite(listadoEquipos, tipologia, requisitos),
    numeroTramite: '2026-PRUEBA', idTramite: 'ID-PRUEBA' });
  const libro = await generarPlantilla(ctx, []), mms = libro.getWorksheet('MARCA_MODELO_SERIE'), se = libro.getWorksheet('SOLO_EXISTENCIA');
  const enSE = (n, tipo, cant) => { se.getRow(n).getCell(1).value = 'GUARDIA'; se.getRow(n).getCell(2).value = tipo; se.getRow(n).getCell(5).value = cant; };
  // Listado por unidad, declarado por cantidad; listado por cantidad, declarado por unidad (pide los tres datos).
  enSE(60, 'CAMPANA DE FLUJO LAMINAR', 2);
  completarFila(mms.getRow(60), 'ESTETOSCOPIO', 'EST-1');
  mms.getRow(61).getCell(1).value = 'GUARDIA'; mms.getRow(61).getCell(2).value = 'BALANZA ELECTRÓNICA';
  mms.getRow(61).getCell(5).value = 'ACME'; mms.getRow(61).getCell(8).value = 'PROPIO';
  // Requerido en Guardia por cantidad: sigue yendo solo en SOLO_EXISTENCIA.
  completarFila(mms.getRow(62), 'OXÍMETRO DE PULSO/MONITOR MULTIPARAMÉTRICO', 'OX-1');
  const r = await procesarArchivo(await archivo(libro), ctx, []);
  assert.equal(r.nuevos, 2);
  assert.deepEqual(r.errores.map((e) => [e.fila, e.error]), [
    [61, 'Falta completar: Modelo, Serie'],
    [62, 'Este equipo se declara solo por cantidad: cárguelo en la hoja SOLO_EXISTENCIA'],
  ]);
  assert.equal(r.equiposCargados.filter((u) => u.equipamiento === 'CAMPANA DE FLUJO LAMINAR' && u.soloExistencia).length, 2);
  // Una vez cargado, el mismo equipo en ese origen va en la misma hoja.
  const libro2 = await generarPlantilla(ctx, r.equiposCargados), mms2 = libro2.getWorksheet('MARCA_MODELO_SERIE');
  completarFila(mms2.getRow(70), 'CAMPANA DE FLUJO LAMINAR', 'CFL-9');
  const r2 = await procesarArchivo(await archivo(libro2), ctx, r.equiposCargados);
  assert.deepEqual(r2.errores.map((e) => e.error), ['Este equipo ya está declarado solo por cantidad en este origen: cárguelo en la hoja SOLO_EXISTENCIA']);
  // LISTAS sugiere la forma del listado y avisa que es a elección.
  const listas = libro.getWorksheet('LISTAS (NO MODIFICAR)'), porTipo = {};
  listas.eachRow((f, n) => { if (n > 1 && f.getCell(2).value) porTipo[f.getCell(2).value] = f.getCell(4).value; });
  assert.equal(porTipo['ESTETOSCOPIO'], 'SUGERIDO: SOLO EXISTENCIA (O MARCA, MODELO Y SERIE, A ELECCIÓN)');
  assert.equal(porTipo['CAMPANA DE FLUJO LAMINAR'], 'MARCA, MODELO Y SERIE (O SOLO EXISTENCIA, A ELECCIÓN)');
});

test('borrar un archivo importado quita solo los equipos que se cargaron con él', async () => {
  const ctx=contexto({GUARDIA:{}},{}),libro=await generarPlantilla(ctx,[]);
  const mms=libro.getWorksheet('MARCA_MODELO_SERIE'),se=libro.getWorksheet('SOLO_EXISTENCIA');
  // Archivo A: dos equipos por unidad y 2 unidades por cantidad.
  completarFila(mms.getRow(2),'CARDIODESFIBRILADOR','A-1');completarFila(mms.getRow(40),'ELECTROCARDIÓGRAFO','A-2');
  se.getRow(2).getCell(5).value=2;
  const conNombre=async(nombre)=>({...await archivo(libro),name:nombre});
  const a=await procesarArchivo(await conNombre('A.xlsx'),ctx,[]);
  // Archivo B (el mismo Excel editado): un equipo nuevo, uno editado y la cantidad de 2 a 3.
  completarFila(mms.getRow(41),'ELECTROCARDIÓGRAFO','B-1');mms.getRow(40).getCell(6).value='EDITADO-EN-B';
  se.getRow(2).getCell(5).value=3;
  const b=await procesarArchivo(await conNombre('B.xlsx'),ctx,a.equiposCargados);
  assert.deepEqual([b.nuevos,b.actualizados],[1,2]);
  const lista=archivosImportados(b.equiposCargados);
  assert.deepEqual(lista.map((x)=>[x.archivo,x.equipos]).sort(),[['A.xlsx',4],['B.xlsx',2]]);
  // Borrar B: vuelve la cantidad a 2 y se quita B-1; la edición de A-2 no vuelve atrás.
  const sinB=quitarImportacion(b.equiposCargados,b.importacion.id);
  assert.ok(!sinB.some((u)=>u.serie==='B-1'));
  assert.equal(sinB.filter((u)=>u.soloExistencia).length,2);
  assert.equal(sinB.find((u)=>u.serie==='A-2').modelo,'EDITADO-EN-B');
  // Borrar A: se quitan sus equipos, aunque otro archivo los haya editado.
  const sinA=quitarImportacion(b.equiposCargados,a.importacion.id);
  assert.deepEqual(sinA.filter((u)=>u.marca!=='').map((u)=>u.serie).sort(),['-','B-1']);
});

test('los equipos importados antes de registrar el archivo se agrupan y se pueden borrar sin tocar los manuales', async () => {
  const manual={...unidad('MANUAL-1')}, viejo={...unidad('VIEJO-1','ELECTROCARDIÓGRAFO'),origenCarga:'IMPORTACION'};
  const lista=archivosImportados([manual,viejo]);
  assert.equal(lista.length,1);assert.equal(lista[0].fecha,null);assert.equal(lista[0].equipos,1);
  assert.deepEqual(quitarImportacion([manual,viejo],lista[0].id).map((u)=>u.serie),['MANUAL-1']);
  // Actualizar un equipo cargado a mano no lo convierte en importado.
  const ctx=contexto({GUARDIA:{}},{}),libro=await generarPlantilla(ctx,[manual]),hoja=libro.getWorksheet('MARCA_MODELO_SERIE');
  hoja.getRow(2).getCell(6).value='OTRO-MODELO';
  const r=await procesarArchivo(await archivo(libro),ctx,[manual]);
  assert.equal(r.actualizados,1);assert.equal(archivosImportados(r.equiposCargados).length,0);
});

test('en SOLO_EXISTENCIA, una fila nueva suma y una fila editada pasa a la cantidad nueva', async () => {
  const ctx=contexto({GUARDIA:{}},{}),libro=await generarPlantilla(ctx,[]),se=libro.getWorksheet('SOLO_EXISTENCIA');
  const tipo=se.getRow(2).getCell(2).value;
  const fila=(n,cant,origen='GUARDIA')=>{ se.getRow(n).getCell(1).value=origen; se.getRow(n).getCell(2).value=tipo; se.getRow(n).getCell(5).value=cant; };
  const unidades=(eq)=>eq.filter((u)=>u.soloExistencia&&u.equipamiento===tipo).length;
  // Dos filas del mismo equipo en el mismo archivo se suman; la fila con error no suma.
  fila(2,12);fila(60,8);fila(61,'dos');
  let r=await procesarArchivo(await archivo(libro),ctx,[]);
  assert.equal(r.errores.length,1);assert.equal(r.errores[0].fila,61);
  assert.equal(r.nuevos,2);assert.equal(unidades(r.equiposCargados),20);
  // El mismo archivo otra vez: sin cambios.
  se.getRow(61).getCell(5).value=null;
  assert.equal((await procesarArchivo(await archivo(libro),ctx,r.equiposCargados)).errorArchivo,'No hay registros nuevos para importar');
  // Editar una fila cambia solo esa fila: 12 → 5 deja 5 + 8 = 13.
  fila(2,5);
  r=await procesarArchivo(await archivo(libro),ctx,r.equiposCargados);
  assert.deepEqual([r.nuevos,r.actualizados,r.sinCambios],[0,1,1]);assert.equal(unidades(r.equiposCargados),13);
  // Una fila nueva se suma a lo que ya hay: 13 + 20 = 33.
  fila(62,20);
  r=await procesarArchivo(await archivo(libro),ctx,r.equiposCargados);
  assert.deepEqual([r.nuevos,r.actualizados,r.sinCambios],[1,0,2]);assert.equal(unidades(r.equiposCargados),33);
  // La plantilla nueva trae una fila por cada fila importada, con su cantidad: editar una cambia solo esa.
  const libro2=await generarPlantilla(ctx,r.equiposCargados),se2=libro2.getWorksheet('SOLO_EXISTENCIA');
  const filas2=[...Array(se2.actualRowCount).keys()].map((i)=>se2.getRow(i+1)).filter((f)=>f.getCell(2).value===tipo);
  assert.deepEqual(filas2.map((f)=>f.getCell(5).value),[5,8,20]);
  filas2[2].getCell(5).value=25;
  const r2=await procesarArchivo(await archivo(libro2),ctx,r.equiposCargados);
  assert.deepEqual([r2.nuevos,r2.actualizados,r2.sinCambios],[0,1,2]);assert.equal(unidades(r2.equiposCargados),38);
});

test('en SOLO_EXISTENCIA, la cantidad cargada a mano viene en una fila: editarla la reemplaza y otra fila suma', async () => {
  const ctx=contexto({GUARDIA:{}},{});
  const plantilla=await generarPlantilla(ctx,[]),tipo=plantilla.getWorksheet('SOLO_EXISTENCIA').getRow(2).getCell(2).value;
  const req=ctx.origenes[0].requisitos.find((x)=>x.equipamiento===tipo);
  const manual=(i)=>({id:req.id,subId:`m${i}`,origen:req.origen,equipamiento:tipo,marca:'SOLO EXISTENCIA',modelo:'-',serie:'-',soloExistencia:true});
  const cargados=[1,2,3,4,5].map(manual);
  const unidades=(eq)=>eq.filter((u)=>u.soloExistencia&&u.equipamiento===tipo).length;
  const armar=async()=>{ const l=await generarPlantilla(ctx,cargados); return [l,l.getWorksheet('SOLO_EXISTENCIA')]; };
  // 5 cargados a mano: la fila trae 5; si se edita a 20, quedan 20.
  let [libro,se]=await armar();
  assert.equal(se.getRow(2).getCell(5).value,5);
  se.getRow(2).getCell(5).value=20;
  let r=await procesarArchivo(await archivo(libro),ctx,cargados);
  assert.equal(r.actualizados,1);assert.equal(unidades(r.equiposCargados),20);
  // Si en cambio se agrega otra fila con 20, quedan 25.
  [libro,se]=await armar();
  se.getRow(60).getCell(1).value='GUARDIA';se.getRow(60).getCell(2).value=tipo;se.getRow(60).getCell(5).value=20;
  r=await procesarArchivo(await archivo(libro),ctx,cargados);
  assert.deepEqual([r.nuevos,r.sinCambios],[1,1]);assert.equal(unidades(r.equiposCargados),25);
});

test('al importar una plantilla anterior se informa qué servicios cambiaron', async () => {
  const antes=contexto({GUARDIA:{},FARMACIA:{}},{'Camas de Unidad Coronaria (UCO)':6});
  const libro=await generarPlantilla(antes,[]);
  completarFila(libro.getWorksheet('MARCA_MODELO_SERIE').getRow(60),'CARDIODESFIBRILADOR','CAMBIO-1');
  const ahora=contexto({GUARDIA:{},'UNIDAD CORONARIA':{}},{'Camas de Unidad Coronaria (UCO)':8});
  const r=await procesarArchivo(await archivo(libro),ahora,[]);
  assert.equal(r.errorArchivo,undefined);
  assert.deepEqual(r.cambiosServicios.agregados,['UNIDAD CORONARIA']);
  assert.deepEqual(r.cambiosServicios.quitados,['FARMACIA']);
  assert.equal(r.cambiosServicios.cantidades[0].antes,6);assert.equal(r.cambiosServicios.cantidades[0].ahora,8);
  const igual=await procesarArchivo(await archivo(libro),antes,[]);
  assert.equal(igual.cambiosServicios,null);
});

test('un guion no es un dato y la plantilla escribe orígenes y tipos en mayúsculas', async () => {
  assert.equal(esDatoVacio('-'),true);assert.equal(esDatoVacio(' -- '),true);assert.equal(esDatoVacio('SERIE-001'),false);
  assert.deepEqual(validarDatosUnidad({marca:'-',modelo:'M',serie:'S',condicion:'PROPIO'}),['Falta completar: Marca']);
  const ctx=contexto({'GUARDIA':{}},{}),libro=await generarPlantilla(ctx,[]);
  const listas=libro.getWorksheet('LISTAS (NO MODIFICAR)');
  for (let r=2;r<=listas.rowCount;r++) { const v=listas.getRow(r).getCell(1).value; if (v) assert.equal(v,String(v).toLocaleUpperCase('es-AR')); }
});

test('los equipos registrados se validan con la trazabilidad configurada y sin datos idénticos', () => {
  const base={origen:'GUARDIA',equipamiento:'CARDIODESFIBRILADOR',marca:'ABC',modelo:'M1',serie:'',condicion:'Propio',numeroPM:''};
  const config=()=>({requiereMarca:true,requiereModelo:true,requiereSerie:false});
  assert.deepEqual(validarEquipamientosRegistrados([base],{origenes:['GUARDIA'],configuracionDe:config}),[]);
  const errores=validarEquipamientosRegistrados([base,{...base},{...base,origen:'QUIRÓFANO',serie:'X'},{...base,serie:'Y',condicion:''}],{origenes:['GUARDIA'],configuracionDe:config});
  assert.equal(errores.length,4);
  assert.match(errores[0].error,/exactamente los mismos datos/);
  assert.match(errores[2].error,/no corresponde a los declarados/);
  assert.match(errores[3].error,/Falta completar: Condición/);
  // Los lugares vacíos ("Pendiente de carga") no se informan acá: ya cuentan como faltantes.
  assert.deepEqual(validarEquipamientosRegistrados([{...base,marca:'',modelo:'',serie:''}],{origenes:['GUARDIA']}),[]);
});

test('mínimo un registro: una plantilla sin completar se rechaza', async () => {
  const ctx=contexto({GUARDIA:{}},{});
  let r=await procesarArchivo(await archivo(await generarPlantilla(ctx,[])),ctx,[]);
  assert.equal(r.errorArchivo,'No hay registros nuevos para importar');
  // Con equipos ya cargados, la plantilla los trae: si no se agrega nada, tampoco hay registros nuevos.
  const actuales=[unidad()];
  r=await procesarArchivo(await archivo(await generarPlantilla(ctx,actuales)),ctx,actuales);
  assert.equal(r.errorArchivo,'No hay registros nuevos para importar');
});

test('una fila idéntica a otra del mismo archivo va a Repetidos', async () => {
  const ctx=contexto({GUARDIA:{}},{}),libro=await generarPlantilla(ctx,[]),hoja=libro.getWorksheet('MARCA_MODELO_SERIE');
  completarFila(hoja.getRow(2),'CARDIODESFIBRILADOR','IGUAL');
  completarFila(hoja.getRow(3),'CARDIODESFIBRILADOR','IGUAL');
  const r=await procesarArchivo(await archivo(libro),ctx,[]);
  assert.equal(r.nuevos,1);assert.equal(r.errores.length,0);
  assert.equal(r.repetidos.length,1);assert.equal(r.repetidos[0].fila,3);assert.match(r.repetidos[0].igualA,/Fila 2 de este archivo/);
});

test('es el mismo equipo solo si todos los datos coinciden: un PM distinto se carga', async () => {
  const ctx=contexto({GUARDIA:{}},{}),actuales=[unidad()],libro=await generarPlantilla(ctx,actuales),hoja=libro.getWorksheet('MARCA_MODELO_SERIE');
  completarFila(hoja.getRow(60),'CARDIODESFIBRILADOR','EXISTENTE-1');          // idéntica al cargado (sin ID oculto)
  completarFila(hoja.getRow(61),'CARDIODESFIBRILADOR','EXISTENTE-1');
  hoja.getRow(61).getCell(9).value='PM9';                                       // mismo equipo, otro PM
  const r=await procesarArchivo(await archivo(libro),ctx,actuales);
  assert.equal(r.repetidos.length,1);assert.equal(r.repetidos[0].fila,60);assert.match(r.repetidos[0].igualA,/ya cargado/);
  assert.equal(r.nuevos,1);assert.equal(r.sinCambios,1);                        // la fila precargada sin tocar se ignora
  assert.equal(r.equiposCargados.filter((u)=>u.serie==='EXISTENTE-1').length,2);
});

test('la fila precargada se reconoce aunque el subId de la carga manual sea un número repetido', async () => {
  const ctx=contexto({GUARDIA:{}},{});
  const actuales=[{...unidad('MANUAL-A'),subId:0},{...unidad('MANUAL-B','ELECTROCARDIÓGRAFO'),subId:0},{...unidad('SIN-SUBID','ELECTROCARDIÓGRAFO'),subId:undefined}];
  const libro=await generarPlantilla(ctx,actuales),hoja=libro.getWorksheet('MARCA_MODELO_SERIE');
  completarFila(hoja.getRow(60),'CARDIODESFIBRILADOR','NUEVA-1');
  const r=await procesarArchivo(await archivo(libro),ctx,actuales);
  assert.equal(r.repetidos.length,0);assert.equal(r.sinCambios,3);assert.equal(r.nuevos,1);
});

test('los campos obligatorios salen de la trazabilidad configurada para cada equipo', async () => {
  assert.deepEqual(camposRequeridos({requiereMarca:true,requiereModelo:true,requiereSerie:false}),{marca:true,modelo:true,serie:false});
  assert.deepEqual(camposRequeridos(null),{marca:true,modelo:true,serie:true});
  const ctx=contexto({GUARDIA:{}},{});
  ctx.origenes.forEach((o)=>o.requisitos.forEach((r)=>{ if(r.equipamiento==='CARDIODESFIBRILADOR') r.requiereSerie=false; }));
  const libro=await generarPlantilla(ctx,[]),hoja=libro.getWorksheet('MARCA_MODELO_SERIE');
  const filaCardio=[2,3,4,5].find((n)=>hoja.getRow(n).getCell(2).value==='CARDIODESFIBRILADOR');
  assert.equal(hoja.getRow(filaCardio).getCell(7).fill.fgColor.argb,'FFF2F2F2');  // serie en gris: no se pide
  const sinSerie=hoja.getRow(filaCardio);
  sinSerie.getCell(5).value='ABC';sinSerie.getCell(6).value='M1';sinSerie.getCell(8).value='PROPIO';
  const otra=[2,3,4,5,6].find((n)=>hoja.getRow(n).getCell(2).value==='ELECTROCARDIÓGRAFO');
  hoja.getRow(otra).getCell(5).value='ABC';hoja.getRow(otra).getCell(6).value='M1';hoja.getRow(otra).getCell(8).value='PROPIO';
  const r=await procesarArchivo(await archivo(libro),ctx,[]);
  assert.equal(r.nuevos,1);                                                    // el cardiodesfibrilador sin serie se carga
  assert.equal(r.errores.length,1);assert.match(r.errores[0].error,/Falta completar: Serie/); // el electrocardiógrafo la pide
});

test('la plantilla informa qué datos pide cada equipo: columna DATOS OBLIGATORIOS y hoja LISTAS', async () => {
  const ctx=contexto({GUARDIA:{}},{});
  ctx.origenes.forEach((o)=>o.requisitos.forEach((r)=>{ if(r.equipamiento==='CARDIODESFIBRILADOR') r.requiereSerie=false; }));
  const libro=await generarPlantilla(ctx,[]),hoja=libro.getWorksheet('MARCA_MODELO_SERIE'),listas=libro.getWorksheet('LISTAS (NO MODIFICAR)');
  assert.match(hoja.getRow(1).getCell(3).value,/^DATOS OBLIGATORIOS/);
  const filaCardio=[2,3,4,5].find((n)=>hoja.getRow(n).getCell(2).value==='CARDIODESFIBRILADOR');
  const celda=hoja.getRow(filaCardio).getCell(3).value;
  assert.match(celda.formula,/VLOOKUP\(A\d+&" \| "&B\d+/);                     // primero, lo que pide en ese origen
  assert.equal(celda.result,'MARCA Y MODELO');                                  // requerido en Guardia sin serie
  assert.ok(hoja.getRow(500).getCell(3).value.formula); assert.equal(hoja.getRow(500).getCell(3).value.result ?? '','');                    // fila vacía: se completa al elegir el tipo
  // LISTAS: lo que pide cada tipo y lo que pide cada equipo requerido en su origen.
  const filas=[];listas.eachRow((r,n)=>{ if(n>1) filas.push(r.values.slice(1)); });
  const porTipo=Object.fromEntries(filas.filter((f)=>f[1]).map((f)=>[f[1],f[3]]));
  const enOrigen=Object.fromEntries(filas.filter((f)=>f[4]).map((f)=>[f[4],f[5]]));
  assert.equal(porTipo.OTRO,'MARCA, MODELO Y SERIE (O SOLO EXISTENCIA, A ELECCIÓN)');
  assert.equal(enOrigen['GUARDIA | CARDIODESFIBRILADOR'],'MARCA Y MODELO');
  assert.match(enOrigen['GUARDIA | OXÍMETRO DE PULSO/MONITOR MULTIPARAMÉTRICO'],/^SOLO EXISTENCIA/);
  // La columna informativa no se importa ni hace que una fila cuente como completada.
  assert.equal((await procesarArchivo(await archivo(libro),ctx,[])).errorArchivo,'No hay registros nuevos para importar');
});

test('la importación también rechaza un contexto de solo lectura', async () => {
  const r=await procesarArchivo({name:'archivo.xlsx'}, {...contexto({GUARDIA:{}},{}),permiteEditar:false},[]);
  assert.match(r.errorArchivo,/modo lectura/);
});

test('UTI reconoce Kinesiología y Fisioterapia y muestra una opción seleccionable', () => {
  const reglas = db.infraestructura.filter((r) => r.requerida === 'KINESIOLOGÍA');
  assert.equal(reglas.length,1);
  let origenes = origenesSeleccionados({'UNIDAD DE TERAPIA INTENSIVA':{}},{},catalogo);
  assert.deepEqual(revisarServicios(origenes,reglas,tipologia,catalogo),['UNIDAD DE TERAPIA INTENSIVA requiere declarar KINESIOLOGÍA Y FISIOTERAPIA.']);
  origenes = origenesSeleccionados({'UNIDAD DE TERAPIA INTENSIVA':{},'KINESIOLOGÍA Y FISIOTERAPIA':{}},{},catalogo);
  assert.deepEqual(revisarServicios(origenes,reglas,tipologia,catalogo),[]);
  origenes = origenesSeleccionados({'UNIDAD DE TERAPIA INTENSIVA':{},'KINESIOLOGÍA PEDIATRÍA Y NEONATOLOGÍA':{}},{},catalogo);
  assert.ok(revisarServicios(origenes,reglas,tipologia,catalogo).some((e)=>e.includes('KINESIOLOGÍA Y FISIOTERAPIA')));
});

test('reimportar el mismo Excel reconoce sus filas: sin cambios o se actualiza el mismo equipo', async () => {
  const ctx=contexto({GUARDIA:{}},{}),libro=await generarPlantilla(ctx,[]);
  const hoja=libro.getWorksheet('MARCA_MODELO_SERIE');
  // 1. Se completa el equipo 1 y se importa.
  completarFila(hoja.getRow(2),'CARDIODESFIBRILADOR','EQUIPO-1');
  let r=await procesarArchivo(await archivo(libro),ctx,[]);
  assert.equal(r.nuevos,1);
  // El mismo archivo sin tocar: nada nuevo ni modificado.
  assert.equal((await procesarArchivo(await archivo(libro),ctx,r.equiposCargados)).errorArchivo,'No hay registros nuevos para importar');
  // 2. Se agrega el equipo 2 en otra fila: el equipo 1 queda sin cambios, no repetido.
  completarFila(hoja.getRow(40),'ELECTROCARDIÓGRAFO','EQUIPO-2');
  r=await procesarArchivo(await archivo(libro),ctx,r.equiposCargados);
  assert.equal(r.errorArchivo,undefined);
  assert.deepEqual([r.nuevos,r.sinCambios,r.repetidos.length],[1,1,0]);
  // 3. Se edita el equipo 2: se actualiza ese mismo equipo, no se agrega otro.
  hoja.getRow(40).getCell(6).value='MODELO-NUEVO';
  r=await procesarArchivo(await archivo(libro),ctx,r.equiposCargados);
  assert.deepEqual([r.nuevos,r.actualizados,r.sinCambios,r.repetidos.length],[0,1,1,0]);
  const equipo2=r.equiposCargados.filter((u)=>u.serie==='EQUIPO-2');
  assert.equal(equipo2.length,1);assert.equal(equipo2[0].modelo,'MODELO-NUEVO');
  // 4. Si se cambia el tipo de la fila, es otro equipo (el anterior no se borra) y la fila pasa a ser del nuevo.
  hoja.getRow(40).getCell(2).value='CARDIODESFIBRILADOR';
  r=await procesarArchivo(await archivo(libro),ctx,r.equiposCargados);
  assert.equal(r.nuevos,1);
  assert.equal((await procesarArchivo(await archivo(libro),ctx,r.equiposCargados)).errorArchivo,'No hay registros nuevos para importar');
  // 5. Una fila copiada con su clave oculta: la copia idéntica es repetida.
  const copia=hoja.getRow(41); hoja.getRow(2).values.forEach((v,i)=>{ if(i) copia.getCell(i).value=v; });
  r=await procesarArchivo(await archivo(libro),ctx,r.equiposCargados);
  assert.equal(r.repetidos.length,1);assert.equal(r.repetidos[0].fila,41);
  assert.equal(r.equiposCargados.filter((u)=>u.serie==='EQUIPO-1').length,1);
});
