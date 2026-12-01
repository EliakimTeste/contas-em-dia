const api = '/api/dados';
const noStore = {'Cache-Control':'private, no-store'};
const json = (data, status = 200) => Response.json(data, {status, headers:noStore});
const readState = env => env.DB.prepare('SELECT owner, revision, payload FROM contas_state WHERE id = 1').first();

async function importLimits(request, env) {
  if (request.method !== 'POST' || !env.CONTAS_LIMITS_KEY ||
      request.headers.get('X-Contas-Limits') !== env.CONTAS_LIMITS_KEY) {
    return json({error:'Acesso restrito.'},403);
  }
  const row = await readState(env);
  if (!row) return json({error:'O banco ainda não foi inicializado.'},409);
  const data = validate(JSON.parse(row.payload));
  const normalizeName = name => name.normalize('NFD').replace(/\p{Diacritic}/gu,'').toLowerCase().replace(/[^a-z0-9]/g,'');
  let updated = 0;
  try {
    const {limits,date} = await request.json();
    if (!isDate(date) || !Array.isArray(limits) || limits.length > 20) throw new Error();
    for (const {id,name,due,limit,available,aliases} of limits) {
      const names = [name,...aliases].map(normalizeName);
      const index = data.cards.findIndex(card=>card.id===id || names.includes(normalizeName(card.name)));
      const card = data.cards[index] ?? {id,name,due,close:0,limit};
      if (card.limitSnapshot) continue;
      const seeded = recordCardLimit(data,card,limit,available,date);
      if (index === -1) data.cards.push(seeded);
      else data.cards[index] = seeded;
      updated++;
    }
    validate(data);
  } catch {
    return json({error:'Os limites enviados são inválidos.'},400);
  }
  if (!updated) return json({updated,revision:row.revision});
  const result = await env.DB.prepare('UPDATE contas_state SET payload = ?, revision = revision + 1 WHERE id = 1 AND revision = ?')
    .bind(JSON.stringify(data),row.revision).run();
  if (result.meta.changes !== 1) return json({error:'O banco mudou durante a importação. Tente novamente.'},409);
  return json({updated,revision:row.revision+1});
}

async function saveState(request, env, bootstrap, user) {
  const input = await request.text();
  if (new TextEncoder().encode(input).length > 1_500_000) {
    return json({error:'O arquivo excede o tamanho máximo.'},413);
  }
  let data;
  let revision;
  let restoring;
  try {
    const body = JSON.parse(input);
    revision = body.revision;
    if (!Number.isSafeInteger(revision) || revision < 0 || (bootstrap && revision !== 0)) throw new Error();
    data = validate(body.data);
    restoring = body.restoring === true;
  } catch {
    return json({error:'Os dados enviados são inválidos.'},400);
  }

  if (revision > 0 && !bootstrap) {
    const previous = await readState(env);
    if (!previous || previous.owner !== user || previous.revision !== revision) {
      return json({error:'Os dados mudaram em outra aba ou dispositivo. Recarregue a página antes de salvar.'},409);
    }
    if (!restoring) {
      try {
        const stored = validate(JSON.parse(previous.payload));
        data = validate(recordBillChanges(stored,adjustReceivedBalances(stored,data),new Date().toISOString()));
      } catch {
        return json({error:'Não foi possível salvar as alterações. Confira os valores informados.'},400);
      }
    }
  }
  const payload = JSON.stringify(data);
  const result = revision === 0
    ? await env.DB.prepare('INSERT INTO contas_state (id, owner, revision, payload) VALUES (1, ?, 1, ?) ON CONFLICT(id) DO NOTHING').bind(user,payload).run()
    : await env.DB.prepare('UPDATE contas_state SET payload = ?, revision = revision + 1 WHERE id = 1 AND revision = ? AND owner = ?').bind(payload,revision,user).run();
  if (result.meta.changes !== 1) {
    return json({error:'Os dados mudaram em outra aba ou dispositivo. Recarregue a página antes de salvar.'},409);
  }
  return json({revision:revision+1,data});
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === api+'/importar-limites') {
      try {
        return await importLimits(request,env);
      } catch {
        return json({error:'Não foi possível importar os limites agora.'},503);
      }
    }
    if (url.pathname === api || url.pathname === api+'/inicializar') {
      const bootstrap = url.pathname !== api;
      const user = request.headers.get('oai-authenticated-user-id');
      if (bootstrap) {
        if (!env.CONTAS_BOOTSTRAP_KEY || request.headers.get('X-Contas-Bootstrap') !== env.CONTAS_BOOTSTRAP_KEY) {
          return json({error:'Acesso restrito.'},403);
        }
      } else if (!user) {
        return json({error:'Entre no site para acessar seus dados.'},401);
      }
      try {
        if (request.method === 'GET' && !bootstrap) {
          let row = await readState(env);
          if (row && row.owner===null) {
            await env.DB.prepare('UPDATE contas_state SET owner = ? WHERE id = 1 AND owner IS NULL').bind(user).run();
            row = await readState(env);
          }
          if (row && row.owner!==user) return json({error:'Acesso restrito.'},403);
          return json(row ? {revision:row.revision,data:JSON.parse(row.payload)} : {revision:0,data:null});
        }
        if (request.method === 'PUT' && (bootstrap || request.headers.get('Origin') === url.origin)) {
          return await saveState(request,env,bootstrap,bootstrap?null:user);
        }
        return json({error:'Operação indisponível.'},405);
      } catch {
        return json({error:'Não foi possível acessar o banco agora. Tente novamente.'},503);
      }
    }
    const asset = Object.hasOwn(assets,url.pathname) ? assets[url.pathname] : undefined;
    if (!asset || !['GET','HEAD'].includes(request.method)) return new Response('Página não encontrada',{status:404});
    return new Response(request.method==='HEAD'?null:asset.content,{headers:{...noStore,'Content-Type':asset.mime}});
  },
};
