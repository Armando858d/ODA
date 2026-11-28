import { APIError } from './errors.mjs';
import { renderQuotePdf } from './quote-pdf.mjs';

const retentionSeconds = 30 * 86400;
const batchSize = 25;
const pageSize = 50;
const archiveId = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const sql = (env, query, ...args) => env.DB.prepare(query).bind(...args);
const money = new Intl.NumberFormat('es-MX', {style:'currency',currency:'MXN'});
const date = new Intl.DateTimeFormat('es-MX', {
  dateStyle:'medium',timeStyle:'short',timeZone:'America/Mexico_City'
});
const time = seconds => date.format(new Date(seconds * 1000));
const text = (label, value) => ({label,value:String(value ?? '—')});
const statusLabels = {new:'Nueva',reviewing:'En revisión',quoted:'Cotizada',closed:'Cerrada'};

const specs = {
  custom: {
    table: 'custom_requests',
    order: 'q.created_at',
    eligible: 'q.created_at <= ?',
    // These are exactly the mutable fields included in the PDF.
    unchanged: `q.status IS json_extract(snapshot.value, '$.status')
      AND q.quote_cents IS json_extract(snapshot.value, '$.quote_cents')
      AND q.internal_notes IS json_extract(snapshot.value, '$.internal_notes')`,
    snapshot: ({id,status,quote_cents,internal_notes}) => ({id,status,quote_cents,internal_notes}),
    row(q) {
      return {title:q.piece,fields:[
        text('Referencia',q.id),text('Recibida',time(q.created_at)),text('Cliente',q.name),
        text('Correo',q.email),text('Teléfono',q.phone || '—'),text('Cantidad',q.quantity),
        text('Tamaño',q.size),text('Detalles',q.details),text('Estado',statusLabels[q.status] || q.status),
        text('Cotización MXN',q.quote_cents === null ? 'Sin importe' : money.format(q.quote_cents/100)),
        text('Notas internas',q.internal_notes || '—')
      ]};
    }
  },
  shipping: {
    table: 'shipping_quotes',
    order: 'q.expires_at',
    eligible: 'q.expires_at <= ? AND NOT EXISTS (SELECT 1 FROM order_shipping WHERE quote_id=q.id)',
    // Shipping quote rows are immutable. Eligibility is rechecked inside the transaction.
    unchanged: '1',
    snapshot: ({id}) => ({id}),
    row(q) {
      let destination;
      try {
        const payload = JSON.parse(q.payload);
        destination = payload.destination || payload.address_to;
      } catch { /* Archive even when an old provider payload cannot be read. */ }
      const location = [destination?.city, destination?.state, destination?.postalCode || destination?.zip]
        .filter(value => typeof value === 'string' || Number.isFinite(value)).join(' · ');
      return {title:q.description,fields:[
        text('Referencia',q.id),text('Venció',time(q.expires_at)),text('Paquetería',q.carrier),
        text('Servicio',q.service),text('Importe MXN',money.format(q.total_cents/100)),
        text('Tiempo estimado',q.estimate),text('Modo',q.mode),text('Zona de destino',location || '—')
      ]};
    }
  }
};

export function quoteArchiveScope(env) {
  return ['custom','shipping','both'].includes(env.QUOTE_ARCHIVE_SCOPE) ? env.QUOTE_ARCHIVE_SCOPE : 'off';
}

async function archiveBatch(kind, env, timestamp) {
  const spec = specs[kind];
  const cutoff = timestamp - retentionSeconds;
  const {results} = await sql(env, `SELECT q.* FROM ${spec.table} q
    WHERE ${spec.eligible} ORDER BY ${spec.order}, q.id LIMIT ?`, cutoff, batchSize).all();
  let quotes = results;
  if (!quotes.length) return 0;

  let pdf = renderQuotePdf({kind,createdAt:timestamp,rows:quotes.map(spec.row)});
  while (pdf.length > 1800000 && quotes.length > 1) {
    quotes = quotes.slice(0,Math.floor(quotes.length/2));
    pdf = renderQuotePdf({kind,createdAt:timestamp,rows:quotes.map(spec.row)});
  }
  if (!(pdf instanceof Uint8Array) || pdf.length < 100 || pdf.length > 1800000 ||
      new TextDecoder().decode(pdf.subarray(0,5)) !== '%PDF-' ||
      !new TextDecoder().decode(pdf.subarray(-16)).trimEnd().endsWith('%%EOF')) {
    throw Error('El archivo de cotizaciones no pudo generarse.');
  }
  const id = crypto.randomUUID();
  const snapshot = JSON.stringify(quotes.map(spec.snapshot));
  const pdfBuffer = pdf.buffer.slice(pdf.byteOffset,pdf.byteOffset + pdf.byteLength);

  // Save the PDF only if its contents still match the eligible rows. Delete in
  // the same D1 transaction, and only if this exact archive was inserted.
  const commit = await env.DB.batch([
    sql(env, `INSERT INTO quote_archives (id,kind,created_at,item_count,pdf)
      SELECT ?,?,?,?,? WHERE
      (SELECT COUNT(*) FROM ${spec.table} q JOIN json_each(?) snapshot
        ON q.id=json_extract(snapshot.value,'$.id')
        WHERE ${spec.eligible} AND ${spec.unchanged}) = ?`,
      id,kind,timestamp,quotes.length,pdfBuffer,snapshot,cutoff,quotes.length),
    sql(env, `DELETE FROM ${spec.table} WHERE id IN (SELECT json_extract(value,'$.id') FROM json_each(?))
      AND EXISTS (SELECT 1 FROM quote_archives WHERE id=?)`, snapshot,id)
  ]);
  return commit[1].meta.changes;
}

export async function runQuoteArchives(env, timestamp = Math.floor(Date.now()/1000)) {
  const scope = quoteArchiveScope(env);
  const kinds = scope === 'both' ? ['custom','shipping'] : scope === 'off' ? [] : [scope];
  const results = await Promise.allSettled(kinds.map(kind => archiveBatch(kind,env,timestamp)));
  if (results.some(result => result.status === 'rejected')) {
    // Do not include personal data in scheduled logs. Failed batches retry.
    throw Error('No se completó uno o más archivos de cotizaciones.');
  }
  return results.reduce((total,result) => total + result.value,0);
}

export async function listQuoteArchives(env, cursor) {
  if (cursor && !archiveId.test(cursor)) throw new APIError(400,'Referencia de archivo no válida.');
  const columns = 'SELECT id,kind,created_at,item_count AS count FROM quote_archives';
  const order = ' ORDER BY created_at DESC,id DESC LIMIT ?';
  const query = cursor
    ? sql(env, columns + ' WHERE (created_at,id) < (SELECT created_at,id FROM quote_archives WHERE id=?)' + order, cursor,pageSize+1)
    : sql(env, columns + order,pageSize+1);
  const {results} = await query.all();
  const archives = results.slice(0,pageSize);
  return {archives,next_cursor:results.length > pageSize ? archives.at(-1).id : null,scope:quoteArchiveScope(env)};
}

export async function quoteArchiveResponse(env, id, headers) {
  if (!archiveId.test(id)) throw new APIError(404,'Archivo no encontrado.');
  const row = await sql(env,'SELECT pdf FROM quote_archives WHERE id=?',id).first();
  if (!row) throw new APIError(404,'Archivo no encontrado.');
  return new Response(new Uint8Array(row.pdf),{headers:{
    ...headers,'Content-Type':'application/pdf',
    'Content-Disposition':`attachment; filename="Artban-cotizaciones-${id}.pdf"`
  }});
}
