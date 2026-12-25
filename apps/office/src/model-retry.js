export const LOAD_RETRY_DELAYS=[400,1200,3000];

const waitFor=(milliseconds,action)=>setTimeout(action,milliseconds);

export function addLoadRetry(loader,{onGiveUp=()=>{},delays=LOAD_RETRY_DELAYS,wait=waitFor}={}){
  if(loader.retriesLoad)return;
  const loadOnce=loader.load.bind(loader);
  loader.load=(url,onLoad,onProgress,onError)=>{
    const attempt=failures=>loadOnce(url,onLoad,onProgress,error=>{
      if(failures<delays.length)return wait(delays[failures],()=>attempt(failures+1));
      onGiveUp(url);
      onError?.(error);
    });
    attempt(0);
  };
  loader.retriesLoad=true;
}

export function createFailedModels(clearCache){
  const paths=new Set();
  const errors=new WeakSet();
  return {
    addPath:path=>paths.add(path),
    addError(error){
      if(error instanceof Error)errors.add(error);
    },
    isFailure:error=>error instanceof Error&&errors.has(error),
    clear(){
      const failed=[...paths];
      paths.clear();
      failed.forEach(path=>clearCache(path));
    },
  };
}
