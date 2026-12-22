// PDF de consulta generado con los mismos datos vigentes que utiliza la plantilla.
// Sin dependencias adicionales: texto vectorial, enlaces internos e índice del lector PDF.
const METRICAS = {"Helvetica":[278,278,355,556,556,889,667,191,333,333,389,584,278,333,278,278,556,556,556,556,556,556,556,556,556,556,278,278,584,584,584,556,1015.0000000000001,667,667,722,722,667,611,778,722,278,500,667,556,833,722,778,667,778,722,667,611,722,667,944.0000000000001,667,667,611,278,278,278,469,556,333,556,556,500,556,556,278,556,556,222,222,500,222,833,556,556,556,556,333,500,278,556,500,722,500,500,500,334,260,334,584],"Helvetica-Bold":[278,333,474.00000000000006,556,556,889,722,238.00000000000003,333,333,389,584,278,333,278,278,556,556,556,556,556,556,556,556,556,556,333,333,584,584,584,611,975,722,722,722,722,667,611,778,722,278,556,722,611,833,722,778,667,778,722,667,611,722,667,944.0000000000001,667,667,611,333,278,333,584,556,333,556,611,556,611,556,333,611,611,278,278,556,278,889,611,611,611,611,389,556,333,611,556,778,556,556,500,389,280,389,584]};
const C = { azul: '#005596', celeste: '#25ade6', tinta: '#243447', gris: '#576b7e', claro: '#edf6fc', encabezado: '#cfe5f3', linea: '#d7e4ee', blanco: '#ffffff' };
const A4 = { ancho: 595.28, alto: 841.89, margen: 42, fondo: 770 };
const ANCHO = A4.ancho - A4.margen * 2;
const textoLimpio = (valor) => String(valor ?? '-').normalize('NFC')
  .replace(/[\u2010-\u2015\u2212]/g, '-').replace(/[\u2018\u2019]/g, "'")
  .replace(/[\u201c\u201d]/g, '"').replace(/\u2026/g, '...').replace(/\u2192/g, ' > ')
  .replace(/\u2022/g, '\u0095').replace(/[^\x20-\xff\n]/g, ' ');
const literal = (texto) => '(' + textoLimpio(texto).replace(/[\r\n]/g, ' ').replace(/([\\()])/g, '\\$1') + ')';
const numero = (valor) => Number(valor).toFixed(2);
const color = (hex) => [1, 3, 5].map((i) => (parseInt(hex.slice(i, i + 2), 16) / 255).toFixed(3)).join(' ');
const anchoTexto = (texto, tamano = 10.5, negrita = false) => [...textoLimpio(texto)].reduce((suma, caracter) => {
  const letra = caracter.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  const codigo = letra.charCodeAt(0);
  return suma + (METRICAS[negrita ? 'Helvetica-Bold' : 'Helvetica'][codigo - 32] ?? 556) * tamano / 1000;
}, 0);
const lineasDe = (texto, ancho, tamano = 10.5, negrita = false) => {
  const palabras = textoLimpio(texto).trim().split(/\s+/);
  const lineas = [];
  let actual = '';
  for (const palabra of palabras) {
    if (anchoTexto(palabra, tamano, negrita) > ancho) {
      if (actual) { lineas.push(actual); actual = ''; }
      let parte = '';
      for (const letra of palabra) {
        if (parte && anchoTexto(parte + letra, tamano, negrita) > ancho) { lineas.push(parte); parte = ''; }
        parte += letra;
      }
      actual = parte;
    } else if (actual && anchoTexto(actual + ' ' + palabra, tamano, negrita) > ancho) {
      lineas.push(actual); actual = palabra;
    } else actual = actual ? actual + ' ' + palabra : palabra;
  }
  if (actual) lineas.push(actual);
  return lineas.length ? lineas : [''];
};
const valorCelda = (celda) => {
  const valor = celda?.value;
  if (valor && typeof valor === 'object') {
    if ('result' in valor) return valor.result ?? '-';
    if (valor.richText) return valor.richText.map((parte) => parte.text).join('');
    if ('text' in valor) return valor.text;
  }
  return valor ?? '-';
};
const filasDe = (libro, nombre) => {
  const filas = [];
  libro.getWorksheet(nombre)?.eachRow((fila, indice) => {
    if (indice > 1) filas.push(Array.from({ length: fila.cellCount }, (_, i) => valorCelda(fila.getCell(i + 1))));
  });
  return filas;
};

class GuiaPdf {
  constructor(tramite) {
    this.tramite = String(tramite || 's/n'); this.paginas = []; this.destinos = new Map(); this.enlaces = []; this.indice = [];
  }
  get pagina() { return this.paginas[this.paginas.length - 1]; }
  texto(texto, x, y, tamano = 10.5, tinta = C.tinta, negrita = false) {
    this.pagina.push('BT /' + (negrita ? 'F2' : 'F1') + ' ' + numero(tamano) + ' Tf ' + color(tinta) + ' rg 1 0 0 1 ' + numero(x) + ' ' + numero(A4.alto - y - tamano) + ' Tm ' + literal(texto) + ' Tj ET');
  }
  caja(x, y, ancho, alto, fondo) {
    this.pagina.push(color(fondo) + ' rg ' + numero(x) + ' ' + numero(A4.alto - y - alto) + ' ' + numero(ancho) + ' ' + numero(alto) + ' re f');
  }
  raya(y, x = A4.margen, ancho = ANCHO) {
    this.pagina.push(color(C.linea) + ' RG 0.6 w ' + numero(x) + ' ' + numero(A4.alto - y) + ' m ' + numero(x + ancho) + ' ' + numero(A4.alto - y) + ' l S');
  }
  destino(id, titulo, incluirIndice = false) {
    this.destinos.set(id, { pagina: this.paginas.length - 1, y: this.y });
    if (incluirIndice) this.indice.push({ id, titulo });
  }
  enlace(id, x, y, ancho, alto) { this.enlaces.push({ id, pagina: this.paginas.length - 1, x, y, ancho, alto }); }
  nuevaPagina(seccion = this.seccion, continuacion = false) {
    this.seccion = seccion; this.paginas.push([]);
    this.caja(0, 0, A4.ancho, 45, C.azul); this.caja(0, 45, A4.ancho, 3, C.celeste);
    this.texto('ClicSalud', A4.margen, 11, 19, C.blanco, true);
    this.texto('EQUIPAMIENTOS / GUÍA DE CARGA', 328, 19, 9, C.blanco, true);
    this.y = 66;
    if (continuacion) {
      const titulo = lineasDe(seccion + ' (continuación)', ANCHO, 11.5, true);
      titulo.forEach((linea) => { this.texto(linea, A4.margen, this.y, 11.5, C.azul, true); this.y += 16; });
      this.y += 9;
    }
  }
  asegurar(alto) { if (this.y + alto > A4.fondo) this.nuevaPagina(this.seccion, true); }
  parrafo(texto, { x = A4.margen, ancho = ANCHO, tamano = 10.5, tinta = C.tinta, negrita = false, espacio = 7 } = {}) {
    const interlineado = tamano * 1.42;
    const lineas = lineasDe(texto, ancho, tamano, negrita);
    if (lineas.length * interlineado < 230) this.asegurar(lineas.length * interlineado);
    lineas.forEach((linea) => {
      this.asegurar(interlineado); this.texto(linea, x, this.y, tamano, tinta, negrita); this.y += interlineado;
    });
    this.y += espacio;
  }
  parrafoMixto(texto, { tamano = 10.3, espacio = 8 } = {}) {
    const palabras = texto.split(/(\*\*[^*]+\*\*)/g).flatMap((parte) => {
      const negrita = parte.startsWith('**') && parte.endsWith('**');
      return parte.replace(/\*\*/g, '').trim().split(/\s+/).filter(Boolean).map((palabra) => ({ palabra, negrita }));
    });
    const lineas = []; let actual = [], ancho = 0;
    palabras.forEach((parte) => {
      const separacion = actual.length && !/^[,.;:!?)]/.test(parte.palabra) ? anchoTexto(' ', tamano) : 0;
      const medida = anchoTexto(parte.palabra, tamano, parte.negrita);
      if (actual.length && ancho + separacion + medida > ANCHO) { lineas.push(actual); actual = []; ancho = 0; }
      if (actual.length && !/^[,.;:!?)]/.test(parte.palabra)) ancho += anchoTexto(' ', tamano);
      actual.push(parte); ancho += medida;
    });
    if (actual.length) lineas.push(actual);
    this.asegurar(lineas.length * 14);
    lineas.forEach((linea) => {
      let x = A4.margen;
      linea.forEach(({ palabra, negrita }, i) => {
        const fragmento = (i && !/^[,.;:!?)]/.test(palabra) ? ' ' : '') + palabra;
        this.texto(fragmento, x, this.y, tamano, C.gris, negrita);
        x += anchoTexto(fragmento, tamano, negrita);
      }); this.y += 14;
    }); this.y += espacio;
  }
  aviso(texto) {
    const lineas = lineasDe(texto, ANCHO - 26, 10.5);
    const alto = lineas.length * 15 + 16;
    this.asegurar(alto + 8); this.caja(A4.margen, this.y, ANCHO, alto, C.claro);
    this.caja(A4.margen, this.y, 3, alto, C.celeste);
    lineas.forEach((linea, i) => this.texto(linea, A4.margen + 13, this.y + 7 + i * 15, 10.5, C.azul));
    this.y += alto + 9;
  }
  seccionNueva(numeroSeccion, titulo, id, bajada, reserva = 185) {
    const seccion = numeroSeccion + '. ' + titulo;
    if (this.y + reserva > A4.fondo) this.nuevaPagina(seccion);
    else { this.y += 13; this.raya(this.y - 7); }
    this.seccion = seccion; this.destino(id, seccion, true);
    this.texto(numeroSeccion, A4.margen, this.y + 2, 12, C.celeste, true);
    this.parrafo(titulo, { x: A4.margen + 23, ancho: ANCHO - 23, tamano: 18.5, tinta: C.azul, negrita: true, espacio: 7 });
    if (bajada) this.parrafoMixto(bajada, { espacio: 10 });
  }
  paso(numeroPaso, titulo, parrafos) {
    const lineasTitulo = lineasDe(titulo, ANCHO - 43, 12.5, true);
    if (this.y + lineasTitulo.length * 18 + 48 > A4.fondo) this.nuevaPagina('1. Guía paso a paso');
    this.seccion = 'Guía / Paso ' + numeroPaso + ': ' + titulo;
    this.caja(A4.margen, this.y, 28, 27, C.azul);
    this.texto(numeroPaso, A4.margen + (numeroPaso > 9 ? 6 : 10), this.y + 5, 13, C.blanco, true);
    lineasTitulo.forEach((linea, i) => this.texto(linea, A4.margen + 41, this.y + i * 18 + 2, 12.5, C.azul, true));
    this.y += Math.max(34, lineasTitulo.length * 18 + 9);
    parrafos.forEach((parrafo) => this.parrafo(parrafo.replace(/^[\u2022\u0095]\s*/, ''), { x: A4.margen + 41, ancho: ANCHO - 41, tamano: 10.3, espacio: 5 }));
    this.y += 7;
  }
  tabla(titulos, filas, anchos, destinos = []) {
    const x = A4.margen, tamano = 10, interlineado = 12.8;
    const encabezado = () => {
      const alto = Math.max(...titulos.map((t, i) => lineasDe(t, anchos[i] - 14, tamano, true).length)) * interlineado + 12;
      this.asegurar(alto + 35); this.caja(x, this.y, ANCHO, alto, C.azul);
      let izquierda = x;
      titulos.forEach((titulo, i) => {
        lineasDe(titulo, anchos[i] - 14, tamano, true).forEach((linea, j) => this.texto(linea, izquierda + 7, this.y + 5 + j * interlineado, tamano, C.blanco, true));
        izquierda += anchos[i];
      }); this.y += alto;
    };
    encabezado();
    filas.forEach((fila, indice) => {
      const lineas = fila.map((celda, i) => lineasDe(celda, anchos[i] - 14, tamano));
      const alto = Math.max(...lineas.map((celda) => celda.length)) * interlineado + 8;
      if (this.y + alto > A4.fondo) { this.nuevaPagina(this.seccion, true); encabezado(); }
      if (indice % 2 === 0) this.caja(x, this.y, ANCHO, alto, C.claro);
      let izquierda = x;
      lineas.forEach((celda, i) => {
        celda.forEach((linea, j) => this.texto(linea, izquierda + 7, this.y + 4 + j * interlineado, tamano, i === 0 || i === 2 ? C.azul : C.tinta));
        izquierda += anchos[i];
      });
      if (destinos[indice]) this.enlace(destinos[indice], x, this.y, ANCHO, alto);
      this.y += alto; this.raya(this.y);
    }); this.y += 9;
  }
  encabezadoEquipos() {
    this.asegurar(65); this.caja(A4.margen, this.y, ANCHO, 21, C.encabezado);
    this.texto('EQUIPO', A4.margen + 7, this.y + 4, 9.5, C.azul, true);
    this.texto('COMPLETAR / FORMA DE CARGA', A4.margen + 247, this.y + 4, 9.5, C.azul, true);
    this.texto('CANT.', A4.margen + 461, this.y + 4, 9.5, C.azul, true);
    this.y += 21;
  }
  equipo(fila, indice) {
    const titulo = lineasDe(fila[2], 226, 10, true);
    const carga = lineasDe(fila[3], 196, 10);
    const cantidad = lineasDe(fila[7], 43, 10.5, true);
    const altoCabecera = Math.max(titulo.length, carga.length, cantidad.length) * 13 + 8;
    const detalle = 'Regla: ' + fila[4] + ' | Base: ' + fila[5] + ' | Mínimo: ' + fila[6]
      + (fila[8] !== '-' || fila[9] !== '-' ? ' | Infraestructura: ' + fila[8] + ' | Cantidad de base: ' + fila[9] : '');
    const lineasDetalle = lineasDe(detalle, ANCHO - 14, 9.6);
    const alto = altoCabecera + lineasDetalle.length * 12 + 5;
    if (this.y + alto > A4.fondo) { this.nuevaPagina(this.seccion, true); this.encabezadoEquipos(); }
    const inicio = this.y;
    if (indice % 2 === 0) this.caja(A4.margen, inicio, ANCHO, alto, C.claro);
    titulo.forEach((linea, i) => this.texto(linea, A4.margen + 7, inicio + 4 + i * 13, 10, C.azul, true));
    carga.forEach((linea, i) => this.texto(linea, A4.margen + 247, inicio + 4 + i * 13, 10, C.tinta));
    cantidad.forEach((linea, i) => this.texto(linea, A4.margen + 461, inicio + 4 + i * 13, 10.5, C.azul, true));
    lineasDetalle.forEach((linea, i) => this.texto(linea, A4.margen + 7, inicio + altoCabecera + i * 12, 9.6, C.gris));
    this.y = inicio + alto; this.raya(this.y);
  }
  bytes() {
    this.paginas.forEach((pagina, indice) => {
      const actual = this.paginas.length - 1;
      this.paginas.push(pagina);
      this.raya(789);
      this.texto('Trámite N° ' + this.tramite, A4.margen, 800, 9, C.gris);
      this.texto('VOLVER AL ÍNDICE', 248, 800, 8.7, C.azul, true);
      this.texto((indice + 1) + ' / ' + (actual + 1), 507, 800, 9, C.gris);
      this.paginas.pop();
      this.enlaces.push({ id: 'guia', pagina: indice, x: 245, y: 797, ancho: 105, alto: 17 });
    });
    const objetos = [null];
    const reservar = () => { objetos.push(''); return objetos.length - 1; };
    const catalogo = reservar(), paginas = reservar(), normal = reservar(), negrita = reservar();
    objetos[normal] = '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>';
    objetos[negrita] = '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>';
    const idsPaginas = this.paginas.map(() => reservar());
    this.paginas.forEach((comandos, indice) => {
      const contenido = reservar(), flujo = comandos.join('\n');
      objetos[contenido] = '<< /Length ' + flujo.length + ' >>\nstream\n' + flujo + '\nendstream';
      const anotaciones = this.enlaces.filter((enlace) => enlace.pagina === indice && this.destinos.has(enlace.id)).map((enlace) => {
        const destino = this.destinos.get(enlace.id), id = reservar();
        objetos[id] = '<< /Type /Annot /Subtype /Link /Rect [' + [enlace.x, A4.alto - enlace.y - enlace.alto, enlace.x + enlace.ancho, A4.alto - enlace.y].map(numero).join(' ') + '] /Border [0 0 0] /Dest [' + idsPaginas[destino.pagina] + ' 0 R /XYZ null ' + numero(A4.alto - destino.y + 12) + ' null] >>'; return id + ' 0 R';
      });
      objetos[idsPaginas[indice]] = '<< /Type /Page /Parent ' + paginas + ' 0 R /MediaBox [0 0 ' + A4.ancho + ' ' + A4.alto + '] /Resources << /Font << /F1 ' + normal + ' 0 R /F2 ' + negrita + ' 0 R >> >> /Contents ' + contenido + ' 0 R /Annots [' + anotaciones.join(' ') + '] >>';
    });
    objetos[paginas] = '<< /Type /Pages /Count ' + idsPaginas.length + ' /Kids [' + idsPaginas.map((id) => id + ' 0 R').join(' ') + '] >>';
    const raizIndice = reservar(), marcadores = this.indice.map(() => reservar());
    this.indice.forEach((entrada, i) => {
      const destino = this.destinos.get(entrada.id);
      objetos[marcadores[i]] = '<< /Title ' + literal(entrada.titulo) + ' /Parent ' + raizIndice + ' 0 R' + (i ? ' /Prev ' + marcadores[i - 1] + ' 0 R' : '') + (i < marcadores.length - 1 ? ' /Next ' + marcadores[i + 1] + ' 0 R' : '') + ' /Dest [' + idsPaginas[destino.pagina] + ' 0 R /XYZ null ' + numero(A4.alto - destino.y + 12) + ' null] >>';
    });
    objetos[raizIndice] = '<< /Type /Outlines /First ' + marcadores[0] + ' 0 R /Last ' + marcadores.at(-1) + ' 0 R /Count ' + marcadores.length + ' >>';
    objetos[catalogo] = '<< /Type /Catalog /Pages ' + paginas + ' 0 R /Outlines ' + raizIndice + ' 0 R /PageMode /UseOutlines /Lang (es-AR) >>';
    const informacion = reservar();
    objetos[informacion] = '<< /Title ' + literal('ClicSalud - Instructivo de equipamientos - Trámite ' + this.tramite) + ' /Author (ClicSalud) /Subject ' + literal('Guía de carga y requisitos vigentes por origen') + ' >>';
    let pdf = '%PDF-1.4\n%\xe2\xe3\xcf\xd3\n'; const posiciones = [0];
    objetos.slice(1).forEach((objeto, i) => { posiciones.push(pdf.length); pdf += (i + 1) + ' 0 obj\n' + objeto + '\nendobj\n'; });
    const xref = pdf.length;
    pdf += 'xref\n0 ' + objetos.length + '\n0000000000 65535 f \n' + posiciones.slice(1).map((posicion) => String(posicion).padStart(10, '0') + ' 00000 n \n').join('');
    pdf += 'trailer\n<< /Size ' + objetos.length + ' /Root ' + catalogo + ' 0 R /Info ' + informacion + ' 0 R >>\nstartxref\n' + xref + '\n%%EOF\n';
    return Uint8Array.from(pdf, (caracter) => caracter.charCodeAt(0));
  }
}

export const generarInstructivoPdf = (libro, instrucciones, contexto) => {
  const origenes = filasDe(libro, 'ORIGENES_DEL_TRAMITE');
  const requisitos = filasDe(libro, 'REQUISITOS_POR_ORIGEN');
  const catalogo = filasDe(libro, 'TIPOS_DE_EQUIPO');
  const condiciones = filasDe(libro, 'CONDICIONES');
  const pdf = new GuiaPdf(contexto.numeroTramite);
  pdf.nuevaPagina('1. Guía paso a paso'); pdf.destino('guia', '1. Guía paso a paso', true);
  pdf.parrafo('Cómo cargar el equipamiento', { tamano: 25, tinta: C.azul, negrita: true, espacio: 10 });
  pdf.parrafo('Trámite N° ' + (contexto.numeroTramite || 's/n') + '  |  Generado el ' + new Date().toLocaleString('es-AR'), { tamano: 10, tinta: C.gris, espacio: 12 });
  pdf.aviso('Este PDF reúne la guía y la información del trámite. Para completar e importar equipos, utilice la plantilla Excel (.xlsx).');
  pdf.parrafo('Índice con enlaces', { tamano: 12, tinta: C.azul, negrita: true, espacio: 6 });
  [['guia', '1. Guía paso a paso'], ['origenes', '2. Orígenes declarados en Servicios'], ['requisitos', '3. Equipamiento requerido por origen'], ['catalogo', '4. Catálogo de equipos y forma de carga sugerida'], ['condiciones', '5. Condiciones válidas']].forEach(([id, titulo]) => {
    pdf.texto(titulo, A4.margen + 8, pdf.y + 5, 10.5, C.azul); pdf.enlace(id, A4.margen, pdf.y, ANCHO, 24); pdf.y += 25;
  });
  pdf.y += 12;
  pdf.parrafo(instrucciones[1], { tinta: C.gris, espacio: 16 });
  const pasos = [];
  instrucciones.forEach((linea) => {
    const titulo = /^(\d+)\. (.+)$/.exec(linea);
    if (titulo) pasos.push({ numero: titulo[1], titulo: titulo[2], parrafos: [] });
    else if (pasos.length && linea.trim()) pasos.at(-1).parrafos.push(linea);
  });
  pasos.forEach((paso) => pdf.paso(paso.numero, paso.titulo, paso.parrafos));

  pdf.seccionNueva('2', 'Orígenes del trámite', 'origenes', 'Estos son los orígenes declarados en el trámite actual. Reflejan la información y las cantidades de Servicios al descargar este PDF. El tipo de origen distingue nombres que se repiten en grupos diferentes.');
  if (origenes.length) pdf.tabla(['TIPO DE ORIGEN', 'ORIGEN', 'CANTIDAD'], origenes, [155, 222, ANCHO - 377], origenes.map((_, i) => 'origen-' + i));
  else pdf.aviso('Todavía no hay orígenes declarados en Servicios.');

  pdf.seccionNueva('3', 'Equipamiento requerido por origen', 'requisitos', 'Guía práctica para completar la carga del trámite actual: estos son sus equipos requeridos, las cantidades calculadas y los datos que debe completar. La plantilla Excel incluye solo lo que todavía falta cargar.');
  pdf.aviso('Por unidad: complete la hoja MARCA_MODELO_SERIE. Por cantidad: complete SOLO_EXISTENCIA. Respete la forma indicada para cada equipo requerido.');
  pdf.parrafo('Si no se indica infraestructura ni cantidad de base, esos datos no aplican a la regla del equipo.', { tamano: 9.8, tinta: C.gris, espacio: 14 });
  origenes.forEach((origen, indiceOrigen) => {
    const filas = requisitos.filter((fila) => fila[0] === origen[0] && fila[1] === origen[1]);
    const nombre = lineasDe(origen[1] + ' / ' + origen[0], ANCHO - 14, 11.1, true);
    const alto = nombre.length * 14 + 12;
    if (pdf.y + alto + 85 > A4.fondo) pdf.nuevaPagina('3. Equipamiento requerido por origen');
    pdf.seccion = 'Requisitos: ' + origen[0] + ' / ' + origen[1];
    pdf.destino('origen-' + indiceOrigen, String(origen[1]));
    pdf.caja(A4.margen, pdf.y, ANCHO, alto, C.azul);
    nombre.forEach((linea, i) => pdf.texto(linea, A4.margen + 7, pdf.y + 5 + i * 14, 11.1, C.blanco, true));
    pdf.y += alto + 3;
    if (filas.length) pdf.encabezadoEquipos();
    if (filas.length) filas.forEach((fila, i) => pdf.equipo(fila, i));
    else pdf.parrafo('Este origen no tiene equipamiento mínimo requerido en la configuración actual.', { tinta: C.gris });
    pdf.y += 9;
  });
  if (!origenes.length) pdf.parrafo('Declare los orígenes en Servicios y vuelva a descargar el instructivo para consultar sus requisitos.');

  pdf.seccionNueva('4', 'Catálogo de equipos', 'catalogo', 'La forma de carga de este catálogo es una sugerencia para equipos que el origen **no exige**. Para los equipos requeridos, consulte la sección anterior. Si el tipo es OTRO, complete el nombre del equipo.');
  const formas = [...new Set(catalogo.map((fila) => fila[1]))];
  pdf.parrafo('Referencias de forma de carga', { tamano: 12, tinta: C.azul, negrita: true });
  formas.forEach((forma, i) => pdf.parrafo('F' + (i + 1) + ' - ' + forma.replace(/^SUGERIDO:\s*/i, ''), { tamano: 9.8, espacio: 6 }));
  pdf.parrafo('La columna REF. indica la forma de carga sugerida, según estas referencias. Los equipos se leen de izquierda a derecha, en orden alfabético.', { tamano: 9.8, tinta: C.gris, espacio: 13 });
  const filasCatalogo = [];
  for (let i = 0; i < catalogo.length; i += 2) {
    const uno = catalogo[i], dos = catalogo[i + 1];
    filasCatalogo.push([uno[0], 'F' + (formas.indexOf(uno[1]) + 1), dos?.[0] || '', dos ? 'F' + (formas.indexOf(dos[1]) + 1) : '']);
  }
  pdf.tabla(['TIPO DE EQUIPO', 'REF.', 'TIPO DE EQUIPO', 'REF.'], filasCatalogo, [ANCHO / 2 - 47, 47, ANCHO / 2 - 47, 47]);

  pdf.seccionNueva('5', 'Condiciones válidas', 'condiciones', 'En MARCA_MODELO_SERIE, la condición es obligatoria. Seleccione uno de estos valores en la lista desplegable del Excel.', 240);
  pdf.aviso('Condiciones válidas: ' + condiciones.map((fila) => fila[0]).join(' | '));
  pdf.aviso('El número de PM es opcional. Si lo completa, utilice hasta 6 letras o números, sin guiones ni espacios.');
  pdf.parrafo('Información actualizada al descargar', { tamano: 13, tinta: C.azul, negrita: true });
  pdf.parrafo('Este PDF refleja los datos disponibles al momento de su descarga. Si modifica Servicios, cantidades o configuración, vuelva a descargar el instructivo y una plantilla Excel actualizada.', { tinta: C.gris });
  return pdf.bytes();
};

