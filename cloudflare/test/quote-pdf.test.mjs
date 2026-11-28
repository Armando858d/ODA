import assert from 'node:assert/strict';
import test from 'node:test';
import { renderQuotePdf } from '../src/quote-pdf.mjs';

function extractCommands(pdf) {
  const source = new TextDecoder().decode(pdf);
  return [...source.matchAll(/<([a-f0-9]+)> Tj/g)].map(([, hex]) =>
    new TextDecoder('windows-1252').decode(Uint8Array.from(hex.match(/../g), pair => parseInt(pair, 16))));
}

test('quote PDF retains Spanish, preserves user punctuation and paginates long notes', () => {
  const note = Array.from({ length: 105 }, (_, i) => `Línea ${i + 1}`).join('\n');
  const pdf = renderQuotePdf({
    kind: 'custom', createdAt: 1764550000, rows: [{
      title: 'Solicitud de José Muñoz',
      fields: [{ label: 'Descripción', value: '(Mándala) pecho/arco \\ versión 2' },
        { label: 'Notas', value: note }, { label: 'Etiqueta', value: '📦' }],
    }],
  });
  const raw = new TextDecoder().decode(pdf);
  assert.match(raw, /^%PDF-1\.4\n/);
  const xref = Number(raw.match(/startxref\n(\d+)/)[1]);
  assert.equal(raw.slice(xref, xref + 4), 'xref');
  const commands = extractCommands(pdf);
  assert(commands.includes('Solicitud de José Muñoz'));
  assert(commands.includes('Descripción  ·  (Mándala) pecho/arco \\ versión 2'));
  assert(commands.includes('Continuación del registro'));
  assert(commands.includes('Línea 105'));
  assert(commands.includes('Etiqueta  ·  [U+1F4E6]'));
  assert.match(commands.at(-1), /^Página [3-9] de /);
});

test('quote PDF fails closed for an invalid or oversized batch', () => {
  const row = { title: 'Cotización', fields: [{ label: 'Pieza', value: 'Escultura' }] };
  const render = rows => renderQuotePdf({ kind: 'shipping', createdAt: 1764550000, rows });
  assert.throws(() => render([]), TypeError);
  assert.throws(() => render([{ title: 'Cotización', fields: [{ label: 'Datos', value: {} }] }]), TypeError);
  assert.throws(() => render(Array(26).fill(row)), TypeError);
  assert(extractCommands(render([row])).includes('Cotizaciones de envío'));
});
