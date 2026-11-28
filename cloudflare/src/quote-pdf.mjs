const titles = {
  custom: 'Cotizaciones de personalizados',
  shipping: 'Cotizaciones de envío',
};

// The built-in PDF fonts use Windows-1252. Keep characters outside its range
// as visible code points rather than dropping part of a customer's message.
const winAnsiExtras = new Map(Array.from('€\0‚ƒ„…†‡ˆ‰Š‹Œ\0Ž\0\0‘’“”•–—˜™š›œ\0žŸ', (letter, i) =>
  [letter.codePointAt(0), 128 + i]));
winAnsiExtras.delete(0);

function winAnsiCode(point) {
  if ((point >= 32 && point <= 126) || (point >= 160 && point <= 255)) return point;
  return winAnsiExtras.get(point);
}

function printable(value) {
  return Array.from(value.normalize('NFC').replace(/\r\n?/g, '\n').replace(/\t/g, '    '), char => {
    const point = char.codePointAt(0);
    return char === '\n' || winAnsiCode(point) !== undefined
      ? char : '[U+' + point.toString(16).toUpperCase().padStart(4, '0') + ']';
  }).join('');
}

function wrap(value, width) {
  const lines = [];
  for (let line of printable(value).split('\n')) {
    while (line.length > width) {
      const space = line.lastIndexOf(' ', width);
      const splitAt = space > 0 ? space : width;
      lines.push(line.slice(0, splitAt));
      line = line.slice(space > 0 ? splitAt + 1 : splitAt);
    }
    lines.push(line);
  }
  return lines;
}

function hex(value) {
  return Array.from(value, char => winAnsiCode(char.codePointAt(0)).toString(16).padStart(2, '0')).join('');
}

function text(value, x, y, { font = 'F1', size = 10, color = '0.12 0.17 0.15' } = {}) {
  // Hex-encoded string operands keep values out of PDF command syntax.
  return `BT ${color} rg /${font} ${size} Tf 1 0 0 1 ${x} ${y} Tm <${hex(value)}> Tj ET\n`;
}

function createPages(title, date, rows) {
  const width = 612;
  const left = 44;
  const right = width - left;
  const firstLine = 652;
  const lastLine = 58;
  const pages = [];
  let body;
  let y;

  function startPage() {
    body = [
      '0.10 0.14 0.12 rg 0 706 612 86 re f\n',
      '0.69 0.89 0.34 rg 0 703 612 3 re f\n',
      text('ARTBAN  /  SEMILLA + ODA', left, 765, { font: 'F2', size: 10, color: '0.78 0.94 0.56' }),
      text(title, left, 731, { font: 'F3', size: 23, color: '1 1 1' }),
      text(`Generado el ${date}  ·  ${rows.length} ${rows.length === 1 ? 'registro' : 'registros'}`, left, 681, { size: 10 }),
    ];
    pages.push(body);
    y = firstLine;
  }

  function writeLine(line, style) {
    body.push(text(line, left + (style ? 0 : 10), y, style));
    y -= style ? 16 : 14;
  }

  const recordStyle = { font: 'F2', size: 12, color: '0.12 0.31 0.22' };
  startPage();
  for (const row of rows) {
    const headings = wrap(row.title, 70);
    const fields = row.fields.map(field => wrap(field.label + '  ·  ' + field.value, 82));
    const headingHeight = headings.length * 16 + 4;
    const height = headingHeight + (fields.reduce((count, lines) => count + lines.length, 0) - 1) * 14;
    // Keep a record on one page when it fits there. Long notes continue with
    // the same record heading so the reader can identify a loose page.
    const needed = height <= firstLine - lastLine ? height : headingHeight;
    if (y < firstLine && y - needed < lastLine) startPage();
    headings.forEach(line => writeLine(line, recordStyle));
    y -= 4;
    for (const lines of fields) {
      for (const line of lines) {
        if (y < lastLine) {
          startPage();
          writeLine('Continuación del registro', recordStyle);
          writeLine(headings[0], recordStyle);
          y -= 4;
        }
        writeLine(line);
      }
    }
    y -= 8;
    if (y >= lastLine) {
      body.push(`0.82 0.86 0.83 RG 0.6 w ${left} ${y} m ${right} ${y} l S\n`);
      y -= 20;
    }
  }

  return pages.map((content, i) => {
    const pageNumber = `Página ${i + 1} de ${pages.length}`;
    return content.join('') +
      `0.82 0.86 0.83 RG 0.6 w ${left} 44 m ${right} 44 l S\n` +
      text('Archivo privado de Artban', left, 28, { size: 9 }) +
      text(pageNumber, right - pageNumber.length * 5.4, 28, { size: 9 });
  });
}

function serializePdf(streams) {
  const pageIds = streams.map((_, index) => 6 + index * 2);
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R /Lang (es-MX) >>',
    `<< /Type /Pages /Count ${streams.length} /Kids [${pageIds.map(id => id + ' 0 R').join(' ')}] >>`,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Courier /Encoding /WinAnsiEncoding >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Courier-Bold /Encoding /WinAnsiEncoding >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>',
  ];
  for (const [index, stream] of streams.entries()) {
    objects.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R /F2 4 0 R /F3 5 0 R >> >> /Contents ${pageIds[index] + 1} 0 R >>`);
    objects.push(`<< /Length ${stream.length} >>\nstream\n${stream}endstream`);
  }

  // All non-ASCII text is inside hexadecimal strings, so character positions
  // are byte offsets in the serialized document.
  let pdf = '%PDF-1.4\n';
  const offsets = [];
  for (const [index, object] of objects.entries()) {
    offsets.push(pdf.length.toString().padStart(10, '0'));
    pdf += `${index + 1} 0 obj\n${object}\nendobj\n`;
  }
  const start = pdf.length;
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (const offset of offsets) pdf += `${offset} 00000 n \n`;
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${start}\n%%EOF\n`;
  return new TextEncoder().encode(pdf);
}

export function renderQuotePdf({ kind, createdAt, rows }) {
  if (!Object.hasOwn(titles, kind) || !Number.isSafeInteger(createdAt) ||
      !Array.isArray(rows) || !rows.length || rows.length > 25 ||
      rows.some(row => typeof row?.title !== 'string' || !row.title.trim() ||
        !Array.isArray(row.fields) || !row.fields.length ||
        row.fields.some(field => typeof field?.label !== 'string' || typeof field.value !== 'string'))) {
    throw new TypeError('El lote para el PDF de cotizaciones no es válido.');
  }
  const timestamp = new Date(createdAt * 1000).toISOString().slice(0, 16).replace('T', ' ') + ' UTC';
  return serializePdf(createPages(titles[kind], timestamp, rows));
}
