import {readFile} from 'node:fs/promises';

function injectOwnerMeta(html,owner){
  const encoded=encodeURIComponent(JSON.stringify({
    configured:Boolean(owner?.configured),
    name:owner?.name||'주인',
    call:owner?.call||'대표님',
    workDir:owner?.workDir||'',
    teamHeads:owner?.teamHeads||{},
  }));
  const tag=`<meta name="sigren-owner" content="${encoded}">`;
  return String(html).replace('<head>',`<head>${tag}`);
}

export function createOfficeRoutes({json,file,ownerStore}){
  return async function handleOffice({res,pathname,office}){
    if(pathname==='/office'||pathname.startsWith('/office/')){
      if(!office)return json(res,{error:'forbidden'},403);
      const rel=pathname==='/office'||pathname==='/office/'?'index.html':pathname.slice('/office/'.length);
      if(rel.includes('..')||rel.startsWith('/'))return res.writeHead(400).end();
      const types={
        html:'text/html; charset=utf-8',
        js:'text/javascript; charset=utf-8',
        css:'text/css; charset=utf-8',
        svg:'image/svg+xml',
        png:'image/png',
        jpg:'image/jpeg',
        glb:'model/gltf-binary',
        json:'application/json',
        woff2:'font/woff2',
        txt:'text/plain; charset=utf-8',
        md:'text/plain; charset=utf-8',
        webmanifest:'application/manifest+json',
      };
      try{
        const buffer=await readFile(file('../office/dist/'+rel));
        res.setHeader(
          'Content-Security-Policy',
          "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; "+
          "img-src 'self' data: blob:; connect-src 'self' data: blob:; worker-src 'self' blob:; "+
          "font-src 'self' data:; base-uri 'none'; frame-ancestors 'self'; form-action 'none'",
        );
        res.writeHead(200,{'Content-Type':types[rel.split('.').pop()]||'application/octet-stream'});
        if(rel==='index.html'){
          const owner=ownerStore?await ownerStore.load():null;
          return res.end(injectOwnerMeta(buffer.toString('utf8'),owner));
        }
        return res.end(buffer);
      }catch{
        return res.writeHead(404).end();
      }
    }

    if(pathname==='/'){
      return res.writeHead(302,{Location:'/office/'}).end();
    }

    return false;
  };
}
