import test from 'node:test';
import assert from 'node:assert/strict';
import { nuevoBorradorImportacion, descartarArchivosGuardados } from '../src/components/efector/steps/importacionEquipamientos/borradorImportacion.js';

test('IMPORTAR ARCHIVO arranca vacío: sin Excel precargado ni resultado anterior', () => {
  const estado = nuevoBorradorImportacion();
  assert.equal(estado.archivo, null); assert.equal(estado.resultado, null); assert.equal(estado.pestana, 0);
  assert.ok(!('guardadoEn' in estado));
});

test('descartar los archivos guardados por versiones anteriores no falla sin IndexedDB', async () => {
  assert.equal(await descartarArchivosGuardados(), false);
});
