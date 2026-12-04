import {get, head, put, BlobNotFoundError, BlobPreconditionFailedError} from '@vercel/blob';

// A private JSON file, not a local serverless filesystem (which is ephemeral).
const PATHNAME = 'turku/plan.json';
const options = {access:'private',addRandomSuffix:false,contentType:'application/json; charset=utf-8',cacheControlMaxAge:60};

export function createBlobStore(storage = {get,head,put}) {
  return {
    async read() {
      for (let attempt = 0; attempt < 3; attempt++) {
        let before;
        try { before = await storage.head(PATHNAME); }
        catch (error) { if (error instanceof BlobNotFoundError) return null; throw error; }
        const result = await storage.get(PATHNAME,{access:'private',useCache:false});
        if (!result) return null;
        if (result.statusCode !== 200 || !result.stream) throw new Error('Unexpected storage response');
        const plan = await new Response(result.stream).json();
        // Download responses may carry weak HTTP ETags. The metadata API gives
        // the strong revision required by ifMatch. Bracket the body read with
        // metadata reads, accepting it only if no intervening write occurred.
        const after = await storage.head(PATHNAME);
        if (!after.etag || after.etag.startsWith('W/')) throw new Error('Missing strong storage revision');
        if (before.etag === after.etag) return {plan,revision:after.etag};
      }
      throw new Error('The plan changed during a storage read');
    },
    async create(plan) {
      const result = await storage.put(PATHNAME,JSON.stringify(plan,null,2) + '\n',{...options,allowOverwrite:false});
      return result.etag;
    },
    async write(plan,revision) {
      const result = await storage.put(PATHNAME,JSON.stringify(plan,null,2) + '\n',{...options,allowOverwrite:true,ifMatch:revision});
      return result.etag;
    },
    isConflict(error) { return error instanceof BlobPreconditionFailedError; },
  };
}

export const blobStore = createBlobStore();
