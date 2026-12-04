import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  catalogoDeTipologia, claveDeOrigen, claveSeleccionada, origenesSeleccionados,
  calcularRequisitosEquipamiento, revisarServicios, dependenciasDelOrigen,
} from '../src/components/efector/steps/serviciosEquipamiento.js';
import { construirContexto, generarPlantilla, generarInformativo, generarArchivoErrores, procesarArchivo } from '../src/components/efector/steps/importacionEquipamientos/excelEquipamientos.js';
import { validarDatosUnidad, ordenarEquipamientos } from '../src/components/efector/steps/validacionEquipamiento.js';
import { registrarReimportacion } from '../src/components/efector/steps/importacionEquipamientos/borradorImportacion.js';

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

test('la importación rechaza otro trámite y un Excel anterior al cambio de camas', async () => {
  const ctx = contexto({ 'UNIDAD CORONARIA': {} }, { 'Camas de Unidad Coronaria (UCO)': 6 });
  const file = await archivo(await generarPlantilla(ctx, []));
  let resultado = await procesarArchivo(file, { ...ctx, idTramite: 'OTRO' }, []);
  assert.match(resultado.errorArchivo, /otro trámite/);
  resultado = await procesarArchivo(file, contexto({ 'UNIDAD CORONARIA': {} }, { 'Camas de Unidad Coronaria (UCO)': 9 }), []);
  assert.match(resultado.errorArchivo, /cambiaron desde la descarga/);
});

test('una fila con sólo Condición ingresada informa los obligatorios faltantes', async () => {
  const ctx = contexto({ GUARDIA: {} }, {});
  const libro = await generarPlantilla(ctx, []);
  libro.getWorksheet('MARCA_MODELO_SERIE').getRow(2).getCell(7).value = 'PROPIO';
  const resultado = await procesarArchivo(await archivo(libro), ctx, []);
  assert.equal(resultado.errores.length, 1);
  assert.match(resultado.errores[0].error, /Marca, Modelo, Serie/);
});

test('carga manual y Excel usan los mismos campos obligatorios y PM opcional', async () => {
  const datos = { marca: 'MARCA', modelo: '', serie: '-', condicion: 'Propio', numeroPM: '' };
  assert.match(validarDatosUnidad(datos).join(' '), /Modelo, Serie/);
  assert.deepEqual(validarDatosUnidad({ ...datos, modelo: 'MODELO', serie: '123' }), []);
  assert.ok(validarDatosUnidad({ ...datos, modelo: 'MODELO', serie: '123', condicion: 'No declarado' }).length > 0);
  const ctx = contexto({ GUARDIA: {} }, {});
  const libro = await generarPlantilla(ctx, []);
  const fila = libro.getWorksheet('MARCA_MODELO_SERIE').getRow(2);
  fila.getCell(4).value = datos.marca;
  fila.getCell(5).value = datos.modelo;
  fila.getCell(6).value = datos.serie;
  fila.getCell(7).value = datos.condicion;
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
  fila.getCell(4).value='ABC';fila.getCell(5).value=modelo;fila.getCell(6).value=serie;fila.getCell(7).value='PROPIO';
};

test('una plantilla anterior a altas, modificaciones o eliminaciones manuales se rechaza sin aplicar nada', async () => {
  const ctx=contexto({GUARDIA:{}},{}), anterior=[unidad()];
  const file=await archivo(await generarPlantilla(ctx,anterior));
  for(const actual of [[],[{...anterior[0],modelo:'CORREGIDO'}],[...anterior,unidad('AGREGADO')]]) {
    const copia=structuredClone(actual);
    const r=await procesarArchivo(file,ctx,actual);
    assert.match(r.errorArchivo,/equipamiento del trámite cambió/);
    assert.deepEqual(actual,copia);
  }
  const actualizado=[{...anterior[0],modelo:'CORREGIDO'}];
  const r=await procesarArchivo(await archivo(await generarPlantilla(ctx,actualizado)),ctx,actualizado);
  assert.equal(r.errorArchivo,undefined);assert.equal(r.sinCambios,1);
});

test('separar filas pendientes, nuevas, actualizadas, sin cambios y errores', async () => {
  const ctx=contexto({GUARDIA:{}},{}), actuales=[unidad(),unidad('EXISTENTE-2','ELECTROCARDIÓGRAFO')];
  const libro=await generarPlantilla(ctx,actuales), hoja=libro.getWorksheet('MARCA_MODELO_SERIE');
  hoja.getRow(2).getCell(5).value='M2';
  completarFila(hoja.getRow(4),'CARDIODESFIBRILADOR','NUEVA-3');
  hoja.getRow(5).getCell(1).value='GUARDIA';hoja.getRow(5).getCell(2).value='CARDIODESFIBRILADOR';hoja.getRow(5).getCell(4).value='SOLO-MARCA';
  const r=await procesarArchivo(await archivo(libro),ctx,actuales);
  assert.equal(r.nuevos,1);assert.equal(r.actualizados,1);assert.equal(r.sinCambios,1);
  assert.ok(r.pendientesOmitidos>0);assert.equal(r.errores.length,1);
  assert.equal(r.errores[0].hoja,'MARCA_MODELO_SERIE');assert.equal(r.errores[0].fila,5);
  assert.match(r.errores[0].campo,/Modelo, Serie, Condición/);
  const errores=await generarArchivoErrores(ctx,r.errores,r.equiposCargados);
  const fila=errores.getWorksheet('MARCA_MODELO_SERIE').getRow(2);
  completarFila(fila,'CARDIODESFIBRILADOR','CORREGIDA-4');
  const correccion=await procesarArchivo(await archivo(errores),ctx,r.equiposCargados);
  assert.equal(correccion.errorArchivo,undefined);assert.equal(correccion.nuevos,1);assert.equal(correccion.errores.length,0);
});

test('filas obligatorias no empezadas se omiten con contador, no se convierten en errores de campo', async () => {
  const ctx=contexto({GUARDIA:{}},{});
  const r=await procesarArchivo(await archivo(await generarPlantilla(ctx,[])),ctx,[]);
  assert.equal(r.errorArchivo,undefined);assert.ok(r.pendientesOmitidos>0);assert.equal(r.errores.length,0);assert.equal(r.importados,0);
});

test('todas las filas que repiten una serie dentro del Excel informan sus ubicaciones', async () => {
  const ctx=contexto({GUARDIA:{}},{}),libro=await generarPlantilla(ctx,[]),hoja=libro.getWorksheet('MARCA_MODELO_SERIE');
  completarFila(hoja.getRow(2),'CARDIODESFIBRILADOR','REPETIDA');
  completarFila(hoja.getRow(3),'ELECTROCARDIÓGRAFO','REPETIDA');
  const r=await procesarArchivo(await archivo(libro),ctx,[]);
  assert.equal(r.errores.length,2);assert.equal(r.importados,0);
  assert.ok(r.errores.every((e)=>e.campo==='Serie'&&e.error.includes('filas 2, 3')));
});

test('serie de otro tipo existente indica el equipo y origen del conflicto', async () => {
  const ctx=contexto({GUARDIA:{}},{}),actuales=[unidad()],libro=await generarPlantilla(ctx,actuales),hoja=libro.getWorksheet('MARCA_MODELO_SERIE');
  for(let col=4;col<=8;col++)hoja.getRow(2).getCell(col).value=null;
  completarFila(hoja.getRow(3),'ELECTROCARDIÓGRAFO','EXISTENTE-1');
  const r=await procesarArchivo(await archivo(libro),ctx,actuales);
  assert.equal(r.importados,0);assert.match(r.errores[0].error,/ya pertenece a CARDIODESFIBRILADOR en GUARDIA/);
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

test('corregir y reimportar el mismo Excel no se bloquea por su propia importación anterior', async () => {
  const ctx=contexto({GUARDIA:{}},{}),libro=await generarPlantilla(ctx,[]);
  const hoja=libro.getWorksheet('MARCA_MODELO_SERIE');
  completarFila(hoja.getRow(2),'CARDIODESFIBRILADOR','REIMPORTAR-1');
  let r=await procesarArchivo(await archivo(libro),ctx,[]);
  assert.equal(r.nuevos,1);
  let historial=registrarReimportacion({},r.controlReimportacion);
  const equipos=r.equiposCargados;
  r=await procesarArchivo(await archivo(libro),{...ctx,reimportaciones:historial},equipos);
  assert.equal(r.errorArchivo,undefined);assert.equal(r.sinCambios,1);assert.equal(r.nuevos,0);
  completarFila(hoja.getRow(3),'ELECTROCARDIÓGRAFO','REIMPORTAR-2');
  r=await procesarArchivo(await archivo(libro),{...ctx,reimportaciones:historial},equipos);
  assert.equal(r.errorArchivo,undefined);assert.equal(r.nuevos,1);assert.equal(r.sinCambios,1);
  historial=registrarReimportacion(historial,r.controlReimportacion);
  const editado=r.equiposCargados.map((u)=>u.serie==='REIMPORTAR-1'?{...u,modelo:'CAMBIO MANUAL'}:u);
  const bloqueado=await procesarArchivo(await archivo(libro),{...ctx,reimportaciones:historial},editado);
  assert.match(bloqueado.errorArchivo,/equipamiento del trámite cambió/);
});

test('la excepción de reimportación no permite pisar cambios aplicados desde otro archivo', async () => {
  const ctx=contexto({GUARDIA:{}},{}),a=await generarPlantilla(ctx,[]);
  completarFila(a.getWorksheet('MARCA_MODELO_SERIE').getRow(2),'CARDIODESFIBRILADOR','ARCHIVO-A');
  const primero=await procesarArchivo(await archivo(a),ctx,[]);
  const historial=registrarReimportacion({},primero.controlReimportacion);
  const b=await generarPlantilla(ctx,primero.equiposCargados);
  completarFila(b.getWorksheet('MARCA_MODELO_SERIE').getRow(3),'ELECTROCARDIÓGRAFO','ARCHIVO-B');
  const segundo=await procesarArchivo(await archivo(b),ctx,primero.equiposCargados);
  const r=await procesarArchivo(await archivo(a),{...ctx,reimportaciones:historial},segundo.equiposCargados);
  assert.match(r.errorArchivo,/equipamiento del trámite cambió/);
});
