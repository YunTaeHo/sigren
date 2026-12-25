export function guardRequest(handler,{log=console.error}={}){
  return async(req,res)=>{
    try{
      await handler(req,res);
    }catch(error){
      log(`[request-failed] ${req.method} ${String(req.url).split('?')[0]} ${error?.stack||error}`);
      if(res.headersSent)return res.destroy();
      res.writeHead(500,{'Content-Type':'application/json; charset=utf-8'});
      res.end(JSON.stringify({error:'server_error'}));
    }
  };
}
