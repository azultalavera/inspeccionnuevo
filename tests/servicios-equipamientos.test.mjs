import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import ExcelJS from 'exceljs';
import {
  catalogoDeTipologia, claveDeOrigen, claveSeleccionada, origenesSeleccionados,
  calcularRequisitosEquipamiento, revisarServicios, dependenciasDelOrigen,
} from '../src/components/efector/steps/serviciosEquipamiento.js';
import { catalogoDeEquipos, tiposDeEquipoDelTramite, claveTipologia } from '../src/components/efector/steps/serviciosEquipamiento.js';
import { construirContexto, generarPlantilla, generarInformativo, generarArchivoNoProcesadas, procesarArchivo, LIMITES } from '../src/components/efector/steps/importacionEquipamientos/excelEquipamientos.js';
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

const requisito = (ctx, origen, equipo) => ctx.origenes.filter((o) => o.clave === origen).flatMap((o) => o.requisitos).find((r) => r.equipamiento === equipo);

test('un servicio se calcula con cantidad 1; las camas, con las camas declaradas', () => {
  // UNIDAD CORONARIA (servicio con internación), bomba de infusión PROPORCIONAL 1 cada 4, mínimo 2: con cantidad 1, 2.
  const ctx = contexto({ 'UNIDAD CORONARIA': {} }, { 'Camas de Unidad Coronaria (UCO)': 6 });
  const bomba = requisito(ctx, 'UNIDAD CORONARIA', 'BOMBA DE INFUSIÓN');
  assert.equal(bomba.cantidadRequerida, 2);
  assert.equal(bomba.cantidadInfraestructura, 1);
  // ONCOLOGÍA (camas): bomba PROPORCIONAL 1 cada 2, mínimo 1; sillón LINEAL, mínimo 1.
  const camas = claveDeOrigen(catalogo.find((o) => o.nombre === 'ONCOLOGÍA' && o.categoriaId === 'CAMA'), catalogo);
  const onco = (n) => contexto({ GUARDIA: {} }, { [camas]: n });
  assert.equal(requisito(onco(6), camas, 'BOMBA DE INFUSIÓN').cantidadRequerida, 3);
  assert.equal(requisito(onco(9), camas, 'BOMBA DE INFUSIÓN').cantidadRequerida, 5);
  assert.equal(requisito(onco(9), camas, 'SILLÓN DE ONCOLOGÍA').cantidadRequerida, 9);
});

test('una regla ÚNICO no informa infraestructura de base', () => {
  const cardio = requisito(contexto({ GUARDIA: {} }, {}), 'GUARDIA', 'CARDIODESFIBRILADOR');
  assert.deepEqual([cardio.cantidadRequerida, cardio.infraestructuraCalculo, cardio.cantidadInfraestructura], [1, '', null]);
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
  const plantilla = await generarPlantilla(ctx);
  // Trae una fila por cada bomba que falta; la cantidad requerida también está en LISTAS (columna I), que está oculta.
  assert.equal(filasDe(plantilla.getWorksheet('MARCA_MODELO_SERIE')).filter((f) => f.getCell(3).value === 'BOMBA DE INFUSIÓN').length, 2);
  assert.equal(plantilla.getWorksheet('LISTAS (NO MODIFICAR)').state, 'hidden');
  const bombas = filasDe(plantilla.getWorksheet('LISTAS (NO MODIFICAR)')).filter((f) => /\| BOMBA DE INFUSIÓN$/.test(f.getCell(8).value || ''));
  assert.ok(bombas.some((f) => f.getCell(9).value === 2));
  const informativo = await generarInformativo(ctx);
  const hoja = informativo.getWorksheet('REQUISITOS_POR_ORIGEN');
  let fila;
  hoja.eachRow((r) => { if (r.getCell(3).value === 'BOMBA DE INFUSIÓN') fila = r; });
  assert.equal(fila.getCell(8).value, 2);
  assert.equal(fila.getCell(10).value, 1);
});

test('la importación rechaza otro trámite, pero no una plantilla anterior al cambio de camas', async () => {
  const ctx = contexto({ 'UNIDAD CORONARIA': {} }, { 'Camas de Unidad Coronaria (UCO)': 6 });
  const libro = await generarPlantilla(ctx);
  completarFila(libro.getWorksheet('MARCA_MODELO_SERIE').getRow(2), 'BOMBA DE INFUSIÓN', 'UCO-1', 'M1', ['CAMAS/PUESTOS', 'UNIDAD CORONARIA']);
  const file = await archivo(libro);
  let resultado = await procesarArchivo(file, { ...ctx, idTramite: 'OTRO' }, []);
  assert.match(resultado.errorArchivo, /otro trámite/);
  resultado = await procesarArchivo(file, contexto({ 'UNIDAD CORONARIA': {} }, { 'Camas de Unidad Coronaria (UCO)': 9 }), []);
  assert.equal(resultado.errorArchivo, undefined);
});

test('una fila con sólo Condición se omite: es vacía si no tiene marca, modelo ni serie', async () => {
  const ctx = contexto({ GUARDIA: {} }, {});
  const libro = await generarPlantilla(ctx);
  const hoja = libro.getWorksheet('MARCA_MODELO_SERIE');
  hoja.getRow(2).getCell(9).value = 'PROPIO';
  completarFila(hoja.getRow(3), 'ELECTROCARDIÓGRAFO', 'SN-1');
  const resultado = await procesarArchivo(await archivo(libro), ctx, []);
  assert.equal(resultado.errorArchivo, undefined);
  assert.equal(resultado.errores.length, 0);
  assert.deepEqual(resultado.nuevos.map((n) => n.fila), [3]);
});

test('carga manual y Excel usan los mismos campos obligatorios y PM opcional', async () => {
  const datos = { marca: 'MARCA', modelo: '', serie: '-', condicion: 'Propio', numeroPM: '' };
  assert.match(validarDatosUnidad(datos).join(' '), /Modelo, Serie/);
  assert.deepEqual(validarDatosUnidad({ ...datos, modelo: 'MODELO', serie: '123' }), []);
  assert.ok(validarDatosUnidad({ ...datos, modelo: 'MODELO', serie: '123', condicion: 'No declarado' }).length > 0);
  const ctx = contexto({ GUARDIA: {} }, {});
  const libro = await generarPlantilla(ctx);
  const fila = libro.getWorksheet('MARCA_MODELO_SERIE').getRow(2);
  // OTRO pide los tres datos, como la validación sin configuración.
  fila.getCell(1).value = 'SERVICIO'; fila.getCell(2).value = 'GUARDIA'; fila.getCell(3).value = 'OTRO'; fila.getCell(5).value = 'BIOMBO';
  fila.getCell(6).value = datos.marca;
  fila.getCell(7).value = datos.modelo;
  fila.getCell(8).value = datos.serie;
  fila.getCell(9).value = datos.condicion;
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
  // Las reglas de la tipología (configuración de staging) se vinculan todas; las reglas sin tipología no se suman.
  const propias = db.equipamientos.filter((r) => r.tipologia && claveTipologia(r.tipologia) === 'CSH');
  assert.equal(propias.length,149);
  assert.deepEqual(propias.filter((r) => !ids.has(r.id)).map((r) => r.origen+' | '+r.equipamiento),[]);
  assert.ok(!db.equipamientos.some((r) => !r.tipologia && ids.has(r.id)));
  assert.equal(reglas.filter((r) => r.origen === 'GUARDIA' && r.equipamiento === 'CARDIODESFIBRILADOR').length,1);
  const cardioQuirofano = reglas.find((r) => r.equipamiento === 'CARDIODESFIBRILADOR' && r.tipoRegla === 'PROPORCIONAL');
  assert.equal(cardioQuirofano.cantidadFinalCalculada,3);                       // 6 quirófanos, 1 cada 2
});

const unidad = (serie='EXISTENTE-1',tipo='CARDIODESFIBRILADOR') => ({id:tipo==='CARDIODESFIBRILADOR'?'1':'2',subId:serie,origen:'GUARDIA',equipamiento:tipo,marca:'ABC',modelo:'M1',serie,condicion:'Propio',numeroPM:'',soloExistencia:false});
// Columnas de MARCA_MODELO_SERIE: TIPO DE ORIGEN, ORIGEN, TIPO, DATOS OBLIGATORIOS, NOMBRE, MARCA, MODELO, SERIE, CONDICIÓN, PM.
// SOLO_EXISTENCIA: TIPO DE ORIGEN, ORIGEN, TIPO, NOMBRE, REQUERIDA, DECLARADA.
const completarFila = (fila, tipo, serie, modelo='M1', [tipoOrigen, origen]=['SERVICIO','GUARDIA']) => {
  fila.getCell(1).value=tipoOrigen; fila.getCell(2).value=origen; fila.getCell(3).value=tipo;
  fila.getCell(6).value='ABC';fila.getCell(7).value=modelo;fila.getCell(8).value=serie;fila.getCell(9).value='PROPIO';
};
const filaSE = (hoja, n, tipo, cantidad, [tipoOrigen, origen]=['SERVICIO','GUARDIA']) => {
  const f=hoja.getRow(n); f.getCell(1).value=tipoOrigen; f.getCell(2).value=origen; f.getCell(3).value=tipo; f.getCell(6).value=cantidad;
};
const filasDe = (hoja) => [...Array(hoja.actualRowCount).keys()].map((i) => hoja.getRow(i + 1));

test('la importación solo agrega: no borra ni modifica lo cargado a mano', async () => {
  const ctx=contexto({GUARDIA:{}},{}), anterior=[unidad()];
  const libro=await generarPlantilla(ctx);
  completarFila(libro.getWorksheet('MARCA_MODELO_SERIE').getRow(60),'ELECTROCARDIÓGRAFO','DESDE-EXCEL');
  const file=await archivo(libro);
  for(const actual of [[],[{...anterior[0],modelo:'CORREGIDO'}],[...anterior,unidad('MANUAL-2','ELECTROCARDIÓGRAFO')]]) {
    const copia=structuredClone(actual);
    const r=await procesarArchivo(file,ctx,actual);
    assert.equal(r.errorArchivo,undefined);
    assert.deepEqual(actual,copia);
    assert.ok(r.equiposCargados.some((u)=>u.serie==='DESDE-EXCEL'));
    for(const u of actual) assert.ok(r.equiposCargados.some((c)=>c.serie===u.serie&&c.modelo===u.modelo), 'la importación nunca borra ni modifica');
  }
});

test('una plantilla anterior informa por fila los orígenes que ya no están declarados', async () => {
  const anterior=contexto({GUARDIA:{}},{});
  const libro=await generarPlantilla(anterior);
  completarFila(libro.getWorksheet('MARCA_MODELO_SERIE').getRow(2),'CARDIODESFIBRILADOR','QUITADO-1');
  const actual=contexto({ 'UNIDAD CORONARIA': {} }, { 'Camas de Unidad Coronaria (UCO)': 6 });
  const r=await procesarArchivo(await archivo(libro),actual,[]);
  assert.equal(r.errorArchivo,undefined);
  assert.ok(r.errores.some((e)=>e.fila===2&&/no corresponde a los declarados/.test(e.error)));
});

test('cada fila queda nueva, con error o repetida; el archivo de filas no procesadas trae errores y repetidas', async () => {
  const ctx=contexto({GUARDIA:{}},{}), actuales=[unidad()];
  const libro=await generarPlantilla(ctx), hoja=libro.getWorksheet('MARCA_MODELO_SERIE'), se=libro.getWorksheet('SOLO_EXISTENCIA');
  const tipoSE=ctx.origenes[0].requisitos.find((x)=>x.soloExistencia).equipamiento;
  completarFila(hoja.getRow(2),'CARDIODESFIBRILADOR','EXISTENTE-1');                 // igual al ya cargado: repetida
  completarFila(hoja.getRow(3),'CARDIODESFIBRILADOR','NUEVA-3');                     // nueva
  hoja.getRow(4).getCell(1).value='SERVICIO';hoja.getRow(4).getCell(2).value='GUARDIA';hoja.getRow(4).getCell(3).value='CARDIODESFIBRILADOR';hoja.getRow(4).getCell(6).value='SOLO-MARCA';
  filaSE(se,2,tipoSE,2);                                                              // nueva, por cantidad
  const importado=await archivo(libro);
  const r=await procesarArchivo(importado,ctx,actuales);
  assert.equal(r.actualizados,undefined);assert.equal(r.sinCambios,undefined);
  assert.deepEqual(r.nuevos.map((n)=>[n.hoja,n.fila,n.serie,n.cantidad]),[['MARCA_MODELO_SERIE',3,'NUEVA-3',1],['SOLO_EXISTENCIA',2,'-',2]]);
  assert.deepEqual(r.repetidos.map((x)=>[x.fila,x.igualA]),[[2,'Equipo ya cargado en el trámite']]);
  assert.equal(r.errores.length,1);assert.equal(r.errores[0].fila,4);
  assert.match(r.errores[0].campo,/Modelo, Serie, Condición/);
  // Filas no procesadas: formato de la plantilla, las filas con error y las repetidas, MOTIVO al final y las celdas a corregir en rojo.
  const conErrores=await generarArchivoNoProcesadas(ctx,r);
  const hojaM=conErrores.getWorksheet('MARCA_MODELO_SERIE');
  assert.equal(hojaM.getRow(1).getCell(11).value,'MOTIVO');
  assert.match(hojaM.getRow(2).getCell(11).value,/^Fila 2 del archivo importado: Repetida: igual a un equipo ya cargado en el trámite/);
  assert.equal(hojaM.getRow(3).getCell(6).value,'SOLO-MARCA');
  assert.match(hojaM.getRow(3).getCell(11).value,/^Fila 4 del archivo importado: Falta completar: Modelo, Serie, Condición/);
  assert.equal(hojaM.getRow(3).getCell(7).fill.fgColor.argb,'FFFFCDD2');            // MODELO marcado para corregir
  assert.equal(hojaM.getRow(4).getCell(1).value,null);                               // las filas cargadas no van
  assert.equal(conErrores.getWorksheet('SOLO_EXISTENCIA').getRow(2).getCell(1).value,null);
  const guardado=new ExcelJS.Workbook(); await guardado.xlsx.load(await conErrores.xlsx.writeBuffer());
  assert.match(guardado.getWorksheet('MARCA_MODELO_SERIE').getCell('C900').dataValidation.formulae[0],/EquiposTipo/);   // conserva las listas encadenadas
  // Se corrige en ese archivo y se importa: se carga solo lo corregido.
  completarFila(hojaM.getRow(3),'CARDIODESFIBRILADOR','CORREGIDA-4');
  const correccion=await procesarArchivo(await archivo(conErrores),ctx,r.equiposCargados);
  assert.equal(correccion.errorArchivo,undefined);
  assert.deepEqual([correccion.nuevos.length,correccion.errores.length,correccion.repetidos.length],[1,0,1]);
  // Si en cambio se vuelve a importar el archivo completo: lo ya cargado por unidad queda repetido y la cantidad ya declarada, con error.
  const otraVez=await procesarArchivo(importado,ctx,r.equiposCargados);
  assert.deepEqual([otraVez.nuevos.length,otraVez.errores.length,otraVez.repetidos.length],[0,2,2]);
});

test('las filas repetidas indican a qué fila son iguales y van en el archivo de filas no procesadas', async () => {
  const ctx=contexto({GUARDIA:{}},{}),libro=await generarPlantilla(ctx),hoja=libro.getWorksheet('MARCA_MODELO_SERIE');
  completarFila(hoja.getRow(60),'CARDIODESFIBRILADOR','R-1');completarFila(hoja.getRow(61),'CARDIODESFIBRILADOR','R-1');
  const r=await procesarArchivo(await archivo(libro),ctx,[]);
  assert.equal(r.nuevos.length,1);
  assert.deepEqual(r.repetidos.map((x)=>[x.fila,x.igualA]),[[61,'Fila 60']]);
  const m=(await generarArchivoNoProcesadas(ctx,r)).getWorksheet('MARCA_MODELO_SERIE');
  assert.match(m.getRow(2).getCell(11).value,/^Fila 61 del archivo importado: Repetida: igual a la fila 60/);
  assert.equal(m.getRow(3).getCell(1).value,null);
});

test('un equipo por unidad cargado en SOLO_EXISTENCIA se marca en la columna tipo sin romper la descarga', async () => {
  const ctx=contexto({GUARDIA:{}},{}),libro=await generarPlantilla(ctx),se=libro.getWorksheet('SOLO_EXISTENCIA');
  filaSE(se,60,'CARDIODESFIBRILADOR',1);
  const r=await procesarArchivo(await archivo(libro),ctx,[]);
  assert.equal(r.errores.length,1);assert.equal(r.errores[0].campo,'Tipo de equipo / Hoja');
  const m=(await generarArchivoNoProcesadas(ctx,r)).getWorksheet('SOLO_EXISTENCIA');
  assert.equal(m.getRow(2).getCell(3).fill.fgColor.argb,'FFFFCDD2');             // TIPO DE EQUIPO marcado para corregir
  assert.equal(m.getRow(1).getCell(7).value,'MOTIVO');
  assert.match(m.getRow(2).getCell(7).value,/^Fila 60 del archivo importado: Este equipo se declara por marca, modelo y serie/);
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
  const libro = await generarPlantilla(ctx), mms = libro.getWorksheet('MARCA_MODELO_SERIE'), se = libro.getWorksheet('SOLO_EXISTENCIA');
  completarFila(mms.getRow(60), 'CAMPANA DE FLUJO LAMINAR', 'CFL-1');                    // extra por unidad
  completarFila(mms.getRow(61), 'ESTETOSCOPIO', 'EST-1');                                // el listado sugiere cantidad, pero Guardia no lo exige: a elección
  completarFila(mms.getRow(62), 'ELECTROCARDIÓGRAFOS, DOS (2) CADA OCHO (8) CAMAS NO MENOS DE DOS (2) EN LA UNIDAD.', 'X-1');
  filaSE(se, 60, 'ESTETOSCOPIO', 2);
  filaSE(se, 61, 'CARRO DE PARO COMPLETO', 1);                                           // requerido en Guardia por cantidad
  const r = await procesarArchivo(await archivo(libro), ctx, []);
  assert.equal(r.errorArchivo, undefined);
  // ESTETOSCOPIO en las dos hojas del mismo origen: la primera (MARCA_MODELO_SERIE) fija la forma.
  assert.equal(r.nuevos.length, 3);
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
  const libro = await generarPlantilla(ctx), mms = libro.getWorksheet('MARCA_MODELO_SERIE'), se = libro.getWorksheet('SOLO_EXISTENCIA');
  // Listado por unidad, declarado por cantidad; listado por cantidad, declarado por unidad (pide los tres datos).
  filaSE(se, 60, 'CAMPANA DE FLUJO LAMINAR', 2);
  completarFila(mms.getRow(60), 'ESTETOSCOPIO', 'EST-1');
  mms.getRow(61).getCell(1).value = 'SERVICIO'; mms.getRow(61).getCell(2).value = 'GUARDIA'; mms.getRow(61).getCell(3).value = 'BALANZA ELECTRÓNICA';
  mms.getRow(61).getCell(6).value = 'ACME'; mms.getRow(61).getCell(9).value = 'PROPIO';
  // Requerido en Guardia por cantidad: sigue yendo solo en SOLO_EXISTENCIA.
  completarFila(mms.getRow(62), 'CARRO DE PARO COMPLETO', 'CP-1');
  const r = await procesarArchivo(await archivo(libro), ctx, []);
  assert.equal(r.nuevos.length, 2);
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
  listas.eachRow((f, n) => { if (n > 1 && f.getCell(10).value) porTipo[f.getCell(10).value] = f.getCell(11).value; });
  assert.equal(porTipo['ESTETOSCOPIO'], 'SUGERIDO: SOLO EXISTENCIA (O MARCA, MODELO Y SERIE, A ELECCIÓN)');
  assert.equal(porTipo['CAMPANA DE FLUJO LAMINAR'], 'MARCA, MODELO Y SERIE (O SOLO EXISTENCIA, A ELECCIÓN)');
});

test('en SOLO_EXISTENCIA, la fila se carga si el equipo no está declarado; si ya lo está, queda con error', async () => {
  const ctx=contexto({GUARDIA:{}},{}),libro=await generarPlantilla(ctx),se=libro.getWorksheet('SOLO_EXISTENCIA');
  const req=ctx.origenes[0].requisitos.find((x)=>x.soloExistencia),tipo=req.equipamiento;
  const fila=(n,cant)=>filaSE(se,n,tipo,cant);
  const unidades=(eq)=>eq.filter((u)=>u.soloExistencia&&u.equipamiento===tipo&&u.marca).length;
  // El mismo equipo del mismo origen en dos filas: las dos con error, ninguna se carga (no se suman).
  fila(2,12);fila(60,8);
  let r=await procesarArchivo(await archivo(libro),ctx,[]);
  assert.deepEqual(r.errores.map((e)=>e.fila),[2,60]);
  assert.equal(r.errores[0].error,'Este equipo está más de una vez para este origen (fila 60): deje una sola fila');
  assert.match(r.errores[1].error,/\(fila 2\)/);
  assert.equal(r.errores[0].campo,'Origen / Tipo de equipo');
  assert.equal(r.nuevos.length,0);assert.equal(unidades(r.equiposCargados),0);
  // Una fila con error también cuenta: "dos" no es una cantidad, pero el equipo ya está en otra fila.
  se.getRow(60).getCell(6).value='dos';
  r=await procesarArchivo(await archivo(libro),ctx,[]);
  assert.deepEqual(r.errores.map((e)=>e.fila),[2,60]);
  // Con una sola fila se carga; los lugares vacíos "Pendiente de carga" se reemplazan.
  se.getRow(60).getCell(6).value=null;
  const pendiente={id:req.id,subId:'p1',origen:req.origen,equipamiento:tipo,marca:'',modelo:'',serie:'',soloExistencia:true};
  r=await procesarArchivo(await archivo(libro),ctx,[pendiente]);
  assert.equal(r.nuevos.length,1);assert.equal(r.nuevos[0].cantidad,12);assert.equal(unidades(r.equiposCargados),12);
  assert.ok(!r.equiposCargados.some((u)=>u.subId==='p1'));
  // Otra cantidad para el mismo equipo y origen: error, y no cambia lo cargado (se cambia en la pestaña EQUIPOS).
  fila(2,20);
  r=await procesarArchivo(await archivo(libro),ctx,r.equiposCargados);
  assert.deepEqual([r.nuevos.length,r.errores.length,r.repetidos.length],[0,1,0]);
  assert.equal(r.errores[0].error,'Este equipo ya está declarado en este origen: para cambiar la cantidad, use la pestaña EQUIPOS');
  assert.equal(r.errores[0].campo,'Origen / Tipo de equipo');
  assert.equal(unidades(r.equiposCargados),12);
});

test('en SOLO_EXISTENCIA, una cantidad cargada a mano no se modifica por Excel', async () => {
  const ctx=contexto({GUARDIA:{}},{});
  const req=ctx.origenes[0].requisitos.find((x)=>x.soloExistencia),tipo=req.equipamiento;
  const manual=(i)=>({id:req.id,subId:`m${i}`,origen:req.origen,equipamiento:tipo,marca:'SOLO EXISTENCIA',modelo:'-',serie:'-',soloExistencia:true});
  const cargados=[1,2,3,4,5].map(manual);
  const libro=await generarPlantilla(ctx),se=libro.getWorksheet('SOLO_EXISTENCIA');
  assert.equal(se.getRow(2).getCell(6).value,null);                               // la plantilla no trae lo cargado
  filaSE(se,2,tipo,20);
  const r=await procesarArchivo(await archivo(libro),ctx,cargados);
  assert.equal(r.errores.length,1);
  assert.equal(r.equiposCargados.filter((u)=>u.soloExistencia&&u.equipamiento===tipo).length,5);
});

test('al importar una plantilla anterior se informa qué servicios cambiaron', async () => {
  const antes=contexto({GUARDIA:{},FARMACIA:{}},{'Camas de Unidad Coronaria (UCO)':6});
  const libro=await generarPlantilla(antes);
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
  const ctx=contexto({'GUARDIA':{}},{}),libro=await generarPlantilla(ctx);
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
  let r=await procesarArchivo(await archivo(await generarPlantilla(ctx)),ctx,[]);
  assert.equal(r.errorArchivo,'Cargue una plantilla con al menos un equipamiento');
  // Con equipos ya cargados es igual: la plantilla viene vacía.
  r=await procesarArchivo(await archivo(await generarPlantilla(ctx)),ctx,[unidad()]);
  assert.equal(r.errorArchivo,'Cargue una plantilla con al menos un equipamiento');
});

test('una fila idéntica a otra del mismo archivo va a Repetidos', async () => {
  const ctx=contexto({GUARDIA:{}},{}),libro=await generarPlantilla(ctx),hoja=libro.getWorksheet('MARCA_MODELO_SERIE');
  completarFila(hoja.getRow(2),'CARDIODESFIBRILADOR','IGUAL');
  completarFila(hoja.getRow(3),'CARDIODESFIBRILADOR','IGUAL');
  const r=await procesarArchivo(await archivo(libro),ctx,[]);
  assert.equal(r.nuevos.length,1);assert.equal(r.errores.length,0);
  assert.equal(r.repetidos.length,1);assert.equal(r.repetidos[0].fila,3);assert.match(r.repetidos[0].igualA,/^Fila 2$/);
});

test('la serie es única: la misma serie con otro dato es error (contra lo cargado y entre filas del archivo)', async () => {
  const ctx=contexto({GUARDIA:{}},{}),actuales=[unidad(),unidad('EXISTENTE-2')],libro=await generarPlantilla(ctx),hoja=libro.getWorksheet('MARCA_MODELO_SERIE');
  completarFila(hoja.getRow(60),'CARDIODESFIBRILADOR','EXISTENTE-1');          // idéntica al cargado: repetida
  completarFila(hoja.getRow(61),'CARDIODESFIBRILADOR','EXISTENTE-2');
  hoja.getRow(61).getCell(10).value='PM9';                                      // misma serie que lo cargado, otro PM: error
  completarFila(hoja.getRow(62),'CARDIODESFIBRILADOR','S-2');
  completarFila(hoja.getRow(63),'CARDIODESFIBRILADOR','S-2');                   // igual a la 62: repetida
  completarFila(hoja.getRow(64),'CARDIODESFIBRILADOR','S-3');
  completarFila(hoja.getRow(65),'CARDIODESFIBRILADOR','S-3');
  hoja.getRow(65).getCell(7).value='OTRO-MODELO';                               // misma serie que la 64, otro modelo: las dos con error
  const r=await procesarArchivo(await archivo(libro),ctx,actuales);
  assert.deepEqual(r.repetidos.map((x)=>[x.fila,x.igualA]),[[60,'Equipo ya cargado en el trámite'],[63,'Fila 62']]);
  assert.deepEqual(r.errores.map((e)=>[e.fila,e.error,e.campo]),[
    [61,'Ya existe un equipo con el mismo número de serie','Serie'],
    [64,'El número de serie se repite en la fila 65 con otros datos: deje una sola fila','Serie'],
    [65,'El número de serie se repite en la fila 64 con otros datos: deje una sola fila','Serie'],
  ]);
  assert.deepEqual(r.nuevos.map((n)=>n.fila),[62]);
  assert.equal(r.equiposCargados.filter((u)=>u.serie==='EXISTENTE-2').length,1);
  // Una fila igual a lo cargado, pero con otra fila del archivo de la misma serie y otros datos: las dos con error.
  const otro=await generarPlantilla(ctx),h2=otro.getWorksheet('MARCA_MODELO_SERIE');
  completarFila(h2.getRow(60),'CARDIODESFIBRILADOR','EXISTENTE-1');completarFila(h2.getRow(61),'CARDIODESFIBRILADOR','EXISTENTE-1','M2');
  const r2=await procesarArchivo(await archivo(otro),ctx,actuales);
  assert.deepEqual([r2.errores.map((e)=>e.fila),r2.repetidos.length,r2.nuevos.length],[[60,61],0,0]);
});

test('una fila igual a un equipo cargado a mano es repetida aunque el subId sea un número repetido', async () => {
  const ctx=contexto({GUARDIA:{}},{});
  const actuales=[{...unidad('MANUAL-A'),subId:0},{...unidad('MANUAL-B','ELECTROCARDIÓGRAFO'),subId:0},{...unidad('SIN-SUBID','ELECTROCARDIÓGRAFO'),subId:undefined}];
  const libro=await generarPlantilla(ctx),hoja=libro.getWorksheet('MARCA_MODELO_SERIE');
  completarFila(hoja.getRow(60),'CARDIODESFIBRILADOR','NUEVA-1');
  completarFila(hoja.getRow(61),'ELECTROCARDIÓGRAFO','MANUAL-B');
  const r=await procesarArchivo(await archivo(libro),ctx,actuales);
  assert.equal(r.nuevos.length,1);
  assert.deepEqual(r.repetidos.map((x)=>[x.fila,x.igualA]),[[61,'Equipo ya cargado en el trámite']]);
});

test('los campos obligatorios salen de la trazabilidad configurada para cada equipo', async () => {
  assert.deepEqual(camposRequeridos({requiereMarca:true,requiereModelo:true,requiereSerie:false}),{marca:true,modelo:true,serie:false});
  assert.deepEqual(camposRequeridos(null),{marca:true,modelo:true,serie:true});
  const ctx=contexto({GUARDIA:{}},{});
  ctx.origenes.forEach((o)=>o.requisitos.forEach((r)=>{ if(r.equipamiento==='CARDIODESFIBRILADOR') r.requiereSerie=false; }));
  const libro=await generarPlantilla(ctx),hoja=libro.getWorksheet('MARCA_MODELO_SERIE');
  completarFila(hoja.getRow(2),'CARDIODESFIBRILADOR','');
  completarFila(hoja.getRow(3),'ELECTROCARDIÓGRAFO','');
  const r=await procesarArchivo(await archivo(libro),ctx,[]);
  assert.equal(r.nuevos.length,1);                                             // el cardiodesfibrilador sin serie se carga
  assert.equal(r.errores.length,1);assert.match(r.errores[0].error,/Falta completar: Serie/); // el electrocardiógrafo la pide
});

test('la plantilla informa qué datos pide cada equipo: columna DATOS OBLIGATORIOS y hoja LISTAS', async () => {
  const ctx=contexto({GUARDIA:{}},{});
  ctx.origenes.forEach((o)=>o.requisitos.forEach((r)=>{ if(r.equipamiento==='CARDIODESFIBRILADOR') r.requiereSerie=false; }));
  const libro=await generarPlantilla(ctx),hoja=libro.getWorksheet('MARCA_MODELO_SERIE'),listas=libro.getWorksheet('LISTAS (NO MODIFICAR)');
  assert.match(hoja.getRow(1).getCell(4).value,/^DATOS OBLIGATORIOS/);
  assert.equal(hoja.getRow(1).getCell(11).value,null);                          // sin columna ID oculta
  const celda=hoja.getRow(2).getCell(4).value;
  assert.match(celda.formula,/MATCH\(A2&" \| "&B2&" \| "&C2,EquiposClave,0\)/);   // primero, lo que pide en ese origen
  assert.ok(hoja.getRow(500).getCell(4).value.formula); assert.equal(hoja.getRow(500).getCell(4).value.result ?? '','');   // fila vacía: se completa al elegir el tipo
  // SOLO_EXISTENCIA: CANTIDAD REQUERIDA también es una fórmula, según el origen y el equipo.
  assert.match(libro.getWorksheet('SOLO_EXISTENCIA').getRow(2).getCell(5).value.formula,/INDEX\(EquiposRequerida,MATCH\(A2&" \| "&B2&" \| "&C2,EquiposClave,0\)\),"-"/);
  // LISTAS: lo que pide cada equipo en cada origen (G, por la clave de H), su cantidad requerida (I)
  // y lo que pide cada tipo si el origen no lo exige (J, K).
  const filas=[];listas.eachRow((r,n)=>{ if(n>1) filas.push(r.values.slice(1)); });
  const porTipo=Object.fromEntries(filas.filter((f)=>f[9]).map((f)=>[f[9],f[10]]));
  const enOrigen=Object.fromEntries(filas.filter((f)=>f[7]).map((f)=>[f[7],f[6]]));
  const requerida=Object.fromEntries(filas.filter((f)=>f[7]).map((f)=>[f[7],f[8]]));
  assert.equal(porTipo.OTRO,'MARCA, MODELO Y SERIE (O SOLO EXISTENCIA, A ELECCIÓN)');
  assert.equal(enOrigen['SERVICIO | GUARDIA | CARDIODESFIBRILADOR'],'MARCA Y MODELO');
  assert.match(enOrigen['SERVICIO | GUARDIA | CARRO DE PARO COMPLETO'],/^SOLO EXISTENCIA/);
  assert.ok(requerida['SERVICIO | GUARDIA | CARRO DE PARO COMPLETO']>0);
  assert.equal(requerida['SERVICIO | GUARDIA | OTRO'],'-');
  assert.equal(enOrigen['SERVICIO | GUARDIA | OTRO'],porTipo.OTRO);
  // Las columnas informativas no se importan ni hacen que una fila cuente como completada.
  assert.equal((await procesarArchivo(await archivo(libro),ctx,[])).errorArchivo,'Cargue una plantilla con al menos un equipamiento');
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

test('volver a importar el mismo Excel no edita: lo ya cargado queda repetido', async () => {
  const ctx=contexto({GUARDIA:{}},{}),libro=await generarPlantilla(ctx);
  const hoja=libro.getWorksheet('MARCA_MODELO_SERIE');
  completarFila(hoja.getRow(2),'CARDIODESFIBRILADOR','EQUIPO-1');
  let r=await procesarArchivo(await archivo(libro),ctx,[]);
  assert.equal(r.nuevos.length,1);
  // El mismo archivo otra vez: la fila queda repetida.
  r=await procesarArchivo(await archivo(libro),ctx,r.equiposCargados);
  assert.equal(r.errorArchivo,undefined);
  assert.deepEqual([r.nuevos.length,r.repetidos.length],[0,1]);
  // Si se cambia un dato y se deja la serie, es un error: no se edita por Excel (se edita en la pestaña EQUIPOS).
  hoja.getRow(2).getCell(7).value='MODELO-NUEVO';
  r=await procesarArchivo(await archivo(libro),ctx,r.equiposCargados);
  assert.deepEqual([r.nuevos.length,r.errores.length],[0,1]);
  assert.deepEqual(r.equiposCargados.filter((u)=>u.serie==='EQUIPO-1').map((u)=>u.modelo),['M1']);
});

test('el tipo de origen y el origen identifican el origen: el mismo nombre puede estar en dos tipos', async () => {
  const ctx=contexto({ 'UNIDAD CORONARIA': {} }, { 'Camas de Unidad Coronaria (UCO)': 6 });
  const internacion=['SERVICIOS CON INTERNACIÓN','UNIDAD CORONARIA'],camas=['CAMAS/PUESTOS','UNIDAD CORONARIA'];
  assert.deepEqual(ctx.origenes.map((o)=>[o.tipoOrigen,o.nombreExcel]),[internacion,camas]);
  assert.equal(LIMITES.maxFilas,2000);
  const libro=await generarPlantilla(ctx),hoja=libro.getWorksheet('MARCA_MODELO_SERIE'),se=libro.getWorksheet('SOLO_EXISTENCIA');
  completarFila(hoja.getRow(60),'ECOCARDIÓGRAFO','UCO-SERV','M1',internacion);
  completarFila(hoja.getRow(61),'ECOCARDIÓGRAFO','UCO-CAMAS','M1',camas);
  completarFila(hoja.getRow(62),'ECOCARDIÓGRAFO','UCO-X','M1',['SERVICIO','UNIDAD CORONARIA']);
  completarFila(hoja.getRow(63),'ECOCARDIÓGRAFO','UCO-Y','M1',['','UNIDAD CORONARIA']);
  completarFila(hoja.getRow(64),'ECOCARDIÓGRAFO','UCO-Z','M1',['SALAS','QUIRÓFANO']);
  // En SOLO_EXISTENCIA, el mismo equipo en los dos orígenes no es una fila repetida.
  [[60,internacion],[61,camas]].forEach(([n,par])=>{ filaSE(se,n,'OTRO',2,par); se.getRow(n).getCell(4).value='BIOMBO'; });
  const r=await procesarArchivo(await archivo(libro),ctx,[]);
  assert.equal(r.nuevos.length,4);
  assert.equal(r.equiposCargados.find((u)=>u.serie==='UCO-SERV').origen,'UNIDAD CORONARIA');
  assert.equal(r.equiposCargados.find((u)=>u.serie==='UCO-CAMAS').origen,'Camas de Unidad Coronaria (UCO)');
  assert.deepEqual(r.equiposCargados.filter((u)=>u.equipamiento==='BIOMBO').map((u)=>u.origen).sort(),
    ['Camas de Unidad Coronaria (UCO)','Camas de Unidad Coronaria (UCO)','UNIDAD CORONARIA','UNIDAD CORONARIA']);
  assert.deepEqual(r.errores.map((e)=>[e.fila,e.campo]),[[62,'Tipo de origen / Origen'],[63,'Tipo de origen'],[64,'Tipo de origen']]);
  assert.match(r.errores[0].error,/^El origen no corresponde a ese tipo de origen/);
  assert.equal(r.errores[1].error,'Falta el tipo de origen');
  assert.equal(r.errores[2].error,'El tipo de origen no corresponde a los declarados en el paso Servicios');
  assert.equal(r.errores[0].tipoOrigen,'SERVICIO');
  // El informativo también distingue los dos orígenes.
  const origenesInf=filasDe((await generarInformativo(ctx)).getWorksheet('ORIGENES_DEL_TRAMITE')).slice(1).map((f)=>[f.getCell(1).value,f.getCell(2).value]);
  assert.deepEqual(origenesInf,[internacion,camas]);
});

test('las listas son encadenadas: tipo de origen, origen de ese tipo y equipos de ese origen', async () => {
  const ctx=contexto({ GUARDIA: {}, 'UNIDAD CORONARIA': {} }, { 'Camas de Unidad Coronaria (UCO)': 6 });
  const libro=await generarPlantilla(ctx),listas=libro.getWorksheet('LISTAS (NO MODIFICAR)');
  const nombres=Object.fromEntries(libro.definedNames.model.map((n)=>[n.name,n.ranges[0]]));
  assert.equal(nombres.TiposDeOrigen,"'LISTAS (NO MODIFICAR)'!$A$2:$A$4");
  const col=(n)=>filasDe(listas).slice(1).map((f)=>f.getCell(n).value).filter((v)=>v!==null&&v!==undefined);
  assert.deepEqual(col(1),['SERVICIO','SERVICIOS CON INTERNACIÓN','CAMAS/PUESTOS']);
  assert.deepEqual(col(2).map((t,i)=>`${t} | ${col(3)[i]}`),['SERVICIO | GUARDIA','SERVICIOS CON INTERNACIÓN | UNIDAD CORONARIA','CAMAS/PUESTOS | UNIDAD CORONARIA']);
  // Cada origen tiene su bloque de equipos (todos los del listado y OTRO), con los que exige primero.
  const porOrigen=col(5).reduce((acc,k)=>({...acc,[k]:(acc[k]||0)+1}),{});
  assert.deepEqual(Object.values(porOrigen),Array(3).fill(ctx.catalogo.length+1));
  const bloqueGuardia=filasDe(listas).slice(1).filter((f)=>f.getCell(5).value==='SERVICIO | GUARDIA').map((f)=>f.getCell(6).value);
  const exigidos=new Set(ctx.origenes.find((o)=>o.clave==='GUARDIA').requisitos.map((x)=>x.equipamiento.toLocaleUpperCase("es-AR")));
  assert.ok(bloqueGuardia.slice(0,exigidos.size).every((n)=>exigidos.has(n)));
  assert.equal(bloqueGuardia.at(-1),'OTRO');
  // Las validaciones usan esos nombres y se escriben para la fila 2 (Excel las ajusta en cada fila).
  // (se leen del archivo guardado: en el libro generado quedan como un rango por columna)
  const guardado=new ExcelJS.Workbook(); await guardado.xlsx.load(await libro.xlsx.writeBuffer());
  for (const hoja of ['MARCA_MODELO_SERIE','SOLO_EXISTENCIA'].map((n)=>guardado.getWorksheet(n))) {
    assert.equal(hoja.getCell('A900').dataValidation.formulae[0],'TiposDeOrigen');
    assert.match(hoja.getCell('B900').dataValidation.formulae[0],/^IF\(\$A2="",OrigenesNombre,OFFSET\(OrigenesNombre,MATCH\(\$A2,OrigenesTipo,0\)-1/);
    assert.match(hoja.getCell('C900').dataValidation.formulae[0],/OFFSET\(EquiposTipo,MATCH\(\$A2&" \| "&\$B2,EquiposOrigen,0\)-1/);
    assert.ok(hoja.getCell('C2001').dataValidation && !hoja.getCell('C2002').dataValidation);
  }
  // Una plantilla anterior (versión 3 sin TIPO DE ORIGEN, o 4 con la columna ID) se rechaza.
  for (const version of [3,4]) {
    libro.getWorksheet('CONTROL').getRow(2).getCell(2).value=version;
    assert.match((await procesarArchivo(await archivo(libro),ctx,[])).errorArchivo,/versión de la plantilla no es compatible/);
  }
});

test('la plantilla precarga solo los equipos requeridos que faltan cargar', async () => {
  const ctx=contexto({ GUARDIA: {}, 'UNIDAD CORONARIA': {} }, { 'Camas de Unidad Coronaria (UCO)': 6 });
  const uc=ctx.origenes.find((o)=>o.tipoOrigen==='SERVICIOS CON INTERNACIÓN');
  // Todo UNIDAD CORONARIA cargado a mano: por unidad, lo requerido; por cantidad, 1.
  const cargados=uc.requisitos.flatMap((r)=>r.soloExistencia
    ? [{id:r.id,subId:'se-'+r.id,origen:r.origen,equipamiento:r.equipamiento,marca:'SÓLO EXISTENCIA',modelo:'-',serie:'-',soloExistencia:true}]
    : [...Array(r.cantidadRequerida).keys()].map((i)=>({id:r.id,subId:'u'+r.id+i,origen:r.origen,equipamiento:r.equipamiento,marca:'M',modelo:'X',serie:'S'+r.id+i,condicion:'Propio',soloExistencia:false})));
  // Y una unidad del equipo de Guardia que más unidades pide.
  const cardio=ctx.origenes.find((o)=>o.clave==='GUARDIA').requisitos.filter((r)=>!r.soloExistencia).sort((a,b)=>b.cantidadRequerida-a.cantidadRequerida)[0];
  cargados.push({...unidad('G-1'),id:cardio.id,equipamiento:cardio.equipamiento});
  const libro=await generarPlantilla(ctx,cargados);
  const origenes=(n)=>new Set(filasDe(libro.getWorksheet(n)).slice(1).filter((f)=>f.getCell(3).value).map((f)=>f.getCell(1).value+'|'+f.getCell(2).value));
  assert.deepEqual([...origenes('MARCA_MODELO_SERIE')],['SERVICIO|GUARDIA']);   // UNIDAD CORONARIA ya está completa
  assert.deepEqual([...origenes('SOLO_EXISTENCIA')],['SERVICIO|GUARDIA']);
  const cardios=filasDe(libro.getWorksheet('MARCA_MODELO_SERIE')).filter((f)=>f.getCell(3).value===cardio.equipamiento.toLocaleUpperCase('es-AR'));
  assert.equal(cardios.length,cardio.cantidadRequerida-1);                     // solo las unidades que faltan
  if (cardios.length) assert.equal(cardios[0].getCell(6).value,null);                              // sin datos de equipos cargados
  // Las filas precargadas sin datos no se importan.
  assert.equal((await procesarArchivo(await archivo(libro),ctx,cargados)).errorArchivo,'Cargue una plantilla con al menos un equipamiento');
});
