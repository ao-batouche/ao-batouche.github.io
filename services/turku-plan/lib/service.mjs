const DEFAULT_ORIGINS = [
  'https://oussamabatouche.com',
  'https://www.oussamabatouche.com',
  'https://ao-batouche.github.io',
];
const MAX_BODY_BYTES = 1_000_000;

class HttpError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}

async function readJson(request) {
  if (request.headers.get('content-type')?.split(';')[0].trim().toLowerCase() !== 'application/json') {
    throw new HttpError(415, 'Send changes as application/json.');
  }
  const advertised = Number(request.headers.get('content-length'));
  if (advertised > MAX_BODY_BYTES) throw new HttpError(413, 'The change request is too large.');
  const reader = request.body?.getReader();
  if (!reader) throw new HttpError(400, 'A JSON change request is required.');
  const chunks = [];
  let length = 0;
  try {
    for (;;) {
      const {value, done} = await reader.read();
      if (done) break;
      length += value.byteLength;
      if (length > MAX_BODY_BYTES) {
        await reader.cancel();
        throw new HttpError(413, 'The change request is too large.');
      }
      chunks.push(value);
    }
  } finally { reader.releaseLock(); }
  const bytes = new Uint8Array(length);
  let offset = 0;
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
  try { return JSON.parse(new TextDecoder('utf-8', {fatal:true}).decode(bytes)); }
  catch { throw new HttpError(400, 'The change request is not valid JSON.'); }
}

/**
 * A store exposes read(), create(plan), write(plan,revision), isConflict(error).
 * It always refers to one fixed JSON object; the caller cannot choose a path.
 */
export function createPlanService({store, seedPlan, validatePlan, applyChanges, allowedOrigins = DEFAULT_ORIGINS, maxAttempts = 3}) {
  const origins = new Set(allowedOrigins);
  const seed = validatePlan(seedPlan);

  async function snapshot() {
    let current = await store.read();
    if (!current) {
      try {
        const revision = await store.create(seed);
        current = {plan: seed, revision};
      } catch (error) {
        // Creation may have lost a race to another first reader. The SDK
        // does not expose a distinct already-exists error, so read the winner.
        current = await store.read();
        if (!current) throw error;
      }
    }
    if (typeof current.revision !== 'string' || !current.revision) throw new Error('Missing storage revision');
    return {plan:validatePlan(current.plan), revision:current.revision};
  }

  return async function handle(request) {
    const origin = request.headers.get('origin');
    const headers = {
      'Cache-Control':'private, no-store',
      'X-Robots-Tag':'noindex, nofollow',
      'X-Content-Type-Options':'nosniff',
      'Vary':'Origin',
    };
    if (origin && origins.has(origin)) {
      headers['Access-Control-Allow-Origin'] = origin;
      headers['Access-Control-Expose-Headers'] = 'ETag';
    }
    const json = (body,status = 200,extra = {}) => Response.json(body,{status,headers:{...headers,...extra}});
    if (origin && !origins.has(origin)) return json({error:'This website is not allowed to use the plan service.'},403);
    if (request.method === 'OPTIONS') {
      if (!origin || !origins.has(origin)) return json({error:'A permitted website origin is required.'},403);
      return new Response(null,{status:204,headers:{...headers,'Access-Control-Allow-Methods':'GET, PATCH, OPTIONS','Access-Control-Allow-Headers':'Content-Type','Access-Control-Max-Age':'600'}});
    }
    if (!['GET','PATCH'].includes(request.method)) return json({error:'Use GET or PATCH.'},405,{'Allow':'GET, PATCH, OPTIONS'});
    if (request.method === 'PATCH' && (!origin || !origins.has(origin))) return json({error:'A permitted website origin is required to save changes.'},403);
    try {
      if (request.method === 'GET') {
        const current = await snapshot();
        return json(current,200,{'ETag':current.revision});
      }
      const payload = await readJson(request);
      if (!payload || typeof payload !== 'object' || Array.isArray(payload) || typeof payload.baseRevision !== 'string' || !payload.baseRevision || payload.baseRevision.length > 200 || !Array.isArray(payload.changes) || payload.changes.length > 2000) {
        throw new HttpError(400,'Send a baseRevision and an array of at most 2,000 changes.');
      }
      for (let attempt = 0; attempt < maxAttempts; attempt++) {
        const current = await snapshot();
        let updated;
        try { updated = validatePlan(applyChanges(current.plan,payload.changes)); }
        catch (error) { throw new HttpError(error.status === 409 ? 409 : 400,error.message || 'The changes are not valid.'); }
        if (JSON.stringify(updated) === JSON.stringify(current.plan)) {
          return json({...current,rebased:payload.baseRevision !== current.revision},200,{'ETag':current.revision});
        }
        try {
          const revision = await store.write(updated,current.revision);
          return json({plan:updated,revision,rebased:payload.baseRevision !== current.revision},200,{'ETag':revision});
        } catch (error) {
          if (!store.isConflict(error)) throw error;
          if (attempt === maxAttempts - 1) return json({error:'The shared plan is changing. Please retry your changes.',code:'conflict'},409,{'Retry-After':'1'});
        }
      }
    } catch (error) {
      if (error instanceof HttpError) return json({error:error.message},error.status);
      // Do not return or log upstream errors: they can contain storage credentials.
      return json({error:'The shared plan could not be saved or loaded. Please try again.',code:'storage_unavailable'},503,{'Retry-After':'2'});
    }
  };
}

export {DEFAULT_ORIGINS, MAX_BODY_BYTES};
