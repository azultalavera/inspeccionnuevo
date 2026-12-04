import test from 'node:test';
import assert from 'node:assert/strict';
import { nuevoBorradorImportacion, guardarBorradorImportacion, recuperarBorradorImportacion } from '../src/components/efector/steps/importacionEquipamientos/borradorImportacion.js';

const almacenPrueba = () => {
  const registros = new Map();
  return { registros,
    leer: async (id) => structuredClone(registros.get(id) || null),
    guardar: async (registro) => { registros.set(registro.idTramite, structuredClone(registro)); },
  };
};
const archivo = (nombre, texto) => new File([texto], nombre, { type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', lastModified:123456789 });

test('el borrador recupera el archivo completo, pestaña, resultado y fecha', async () => {
  const almacen = almacenPrueba();
  const estado = { ...nuevoBorradorImportacion(), archivo:archivo('equipos.xlsx','CONTENIDO ORIGINAL'), pestana:1,
    resultado:{nuevos:2,actualizados:1,sinCambios:4,pendientesOmitidos:3,errores:[],equiposCargados:[{id:'no-duplicar-inventario'}]} };
  await guardarBorradorImportacion('A',estado,almacen);
  const recuperado=await recuperarBorradorImportacion('A',almacen);
  assert.equal(recuperado.archivo.name,'equipos.xlsx');
  assert.equal(await recuperado.archivo.text(),'CONTENIDO ORIGINAL');
  assert.equal(recuperado.archivo.lastModified,123456789);
  assert.equal(recuperado.pestana,1);assert.equal(recuperado.resultado.nuevos,2);
  assert.equal(recuperado.resultado.equiposCargados,undefined);
  assert.ok(recuperado.guardadoEn);assert.equal(recuperado.procesandoImportacion,false);
});

test('guardar un Excel nuevo reemplaza al anterior solamente en ese trámite', async () => {
  const almacen=almacenPrueba();
  await guardarBorradorImportacion('A',{...nuevoBorradorImportacion(),archivo:archivo('primero.xlsx','UNO')},almacen);
  await guardarBorradorImportacion('B',{...nuevoBorradorImportacion(),archivo:archivo('otro-tramite.xlsx','OTRO')},almacen);
  const anterior=await recuperarBorradorImportacion('A',almacen);
  assert.equal(await anterior.archivo.text(),'UNO');
  await guardarBorradorImportacion('A',{...nuevoBorradorImportacion(),archivo:archivo('segundo.xlsx','DOS')},almacen);
  const actual=await recuperarBorradorImportacion('A',almacen);
  assert.equal(actual.archivo.name,'segundo.xlsx');assert.equal(await actual.archivo.text(),'DOS');
  assert.equal((await recuperarBorradorImportacion('B',almacen)).archivo.name,'otro-tramite.xlsx');
  assert.equal(almacen.registros.size,2);
});

test('si falla el guardado del nuevo archivo, el borrador anterior se conserva', async () => {
  const almacen=almacenPrueba();
  await guardarBorradorImportacion('A',{...nuevoBorradorImportacion(),archivo:archivo('anterior.xlsx','GUARDADO')},almacen);
  const fallido={...almacen,guardar:async()=>{throw new Error('Sin espacio');}};
  await assert.rejects(guardarBorradorImportacion('A',{...nuevoBorradorImportacion(),archivo:archivo('nuevo.xlsx','NUEVO')},fallido));
  assert.equal((await recuperarBorradorImportacion('A',almacen)).archivo.name,'anterior.xlsx');
});

test('un trámite sin archivo previo recupera un borrador vacío', async () => {
  const estado=await recuperarBorradorImportacion('SIN-ARCHIVO',almacenPrueba());
  assert.equal(estado.archivo,null);assert.equal(estado.resultado,null);assert.equal(estado.pestana,0);
});

test('un archivo fuera del límite no reemplaza el borrador guardado', async () => {
  const almacen=almacenPrueba();
  const excesivo={name:'demasiado.xlsx',size:5*1024*1024+1,arrayBuffer:()=>{throw new Error('No debe leerse');}};
  await assert.rejects(guardarBorradorImportacion('A',{...nuevoBorradorImportacion(),archivo:excesivo},almacen),/no superar 5 MB/);
  assert.equal(almacen.registros.size,0);
});
