import {createServer} from 'node:http';
import {mkdir, readFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {DatabaseSync} from 'node:sqlite';

await import('../worker/build.mjs');
const {default:worker} = await import('../dist/server/index.js');
const project = fileURLToPath(new URL('../',import.meta.url));
const dataDirectory = resolve(process.env.CONTAS_DATA_DIR || resolve(project,'.local'));
const port = Number(process.env.PORT || 8787);
if (!Number.isInteger(port) || port<1 || port>65535) throw new Error('PORT deve ser uma porta entre 1 e 65535.');
await mkdir(dataDirectory,{recursive:true});
const database = new DatabaseSync(resolve(dataDirectory,'contas.sqlite'));
const schema = await readFile(new URL('../drizzle/0000_contas.sql',import.meta.url),'utf8');
database.exec(schema.replace('CREATE TABLE contas_state','CREATE TABLE IF NOT EXISTS contas_state'));

const env = {
  DB: {
    prepare(sql) {
      return {
        first:async()=>database.prepare(sql).get() ?? null,
        bind(...args) {
          return {run:async()=>({meta:{changes:Number(database.prepare(sql).run(...args).changes)}})};
        },
      };
    },
  },
};

// Identidade exclusiva do servidor local, restrito ao próprio computador.
const localUser = 'local-user';
const server = createServer(async(request,response)=>{
  try {
    const host = request.headers.host;
    if (![ `127.0.0.1:${port}`,`localhost:${port}` ].includes(host)) {
      response.writeHead(403);
      response.end('Acesso permitido pelo endereço local.');
      return;
    }
    const chunks = [];
    let length = 0;
    for await (const chunk of request) {
      length += chunk.length;
      if (length>1_500_000) {
        response.writeHead(413,{'Content-Type':'application/json'});
        response.end(JSON.stringify({error:'Os dados excedem o tamanho máximo.'}));
        return;
      }
      chunks.push(chunk);
    }
    const headers = new Headers();
    for (const [name,value] of Object.entries(request.headers)) {
      if (value!==undefined) headers.set(name,Array.isArray(value)?value.join(','):value);
    }
    headers.set('oai-authenticated-user-id',localUser);
    const result = await worker.fetch(new Request(`http://${host}${request.url}`,{
      method:request.method,headers,body:chunks.length?Buffer.concat(chunks):undefined,
    }),env);
    response.writeHead(result.status,Object.fromEntries(result.headers));
    response.end(Buffer.from(await result.arrayBuffer()));
  } catch (error) {
    console.error(error.message);
    if (!response.headersSent) response.writeHead(500,{'Content-Type':'application/json'});
    response.end(JSON.stringify({error:'Não foi possível processar a solicitação.'}));
  }
});
server.listen(port,'127.0.0.1',()=>console.log(`Contas em Dia disponível em http://127.0.0.1:${port}`));
function stop() {
  server.close(()=>{
    database.close();
    process.exit(0);
  });
}
process.once('SIGINT',stop);
process.once('SIGTERM',stop);
