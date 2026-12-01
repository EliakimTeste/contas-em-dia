import {mkdir, readFile, writeFile} from 'node:fs/promises';

const dist = new URL('../dist/', import.meta.url);
const files = {
  '/': ['index.html', 'text/html; charset=utf-8'],
  '/style.css': ['style.css', 'text/css; charset=utf-8'],
  '/app.mjs': ['app.mjs', 'text/javascript; charset=utf-8'],
  '/model.mjs': ['model.mjs', 'text/javascript; charset=utf-8'],
};
const assets = Object.fromEntries(await Promise.all(Object.entries(files).map(async ([path, [file, mime]]) =>
  [path, {mime, content: await readFile(new URL(file,dist),'utf8')}],
)));
const model = assets['/model.mjs'].content.replace(/^export /gm,'');
const worker = await readFile(new URL('./index.mjs',import.meta.url),'utf8');
await mkdir(new URL('server/',dist),{recursive:true});
await writeFile(new URL('server/index.js',dist), 'const assets = '+JSON.stringify(assets)+';\n'+model+'\n'+worker);
