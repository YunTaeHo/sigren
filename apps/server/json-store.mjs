import {readFile,writeFile,mkdir,rename,unlink} from 'node:fs/promises';
import {dirname} from 'node:path';
import {randomUUID} from 'node:crypto';

// 파일마다 서버에서 한 인스턴스를 공유한다. 다른 프로세스와의 잠금은 제공하지 않는다.
export function createJsonStore({file,initial,mode}){
 let loading,current,tail=Promise.resolve();
 async function load(){
  if(current)return current;
  if(!loading)loading=(async()=>{
   let value;
   try{value=JSON.parse(await readFile(file,'utf8'));}
   catch(e){if(e.code!=='ENOENT')throw e;value={};}
   if(!value||typeof value!=='object'||Array.isArray(value))throw Error('invalid_store');
   for(const [k,v] of Object.entries(initial))value[k]??=structuredClone(v);
   current=value;
   return current;
  })().finally(()=>{loading=null;});
  return loading;
 }
 // 변경은 복사본에만 적용하고 교체가 성공해야 읽기 쪽에 공개한다.
 function update(change){
  const task=tail.then(async()=>{
   const draft=structuredClone(await load());
   if(await change(draft)===false)return current;
   await mkdir(dirname(file),{recursive:true});
   const tmp=file+'.'+randomUUID()+'.tmp';
   try{
    await writeFile(tmp,JSON.stringify(draft,null,1),{flag:'wx',mode});
    await rename(tmp,file);
   }catch(e){
    await unlink(tmp).catch(()=>{});
    throw e;
   }
   current=draft;
   return current;
  });
  tail=task.catch(()=>{});
  return task;
 }
 return {load,update};
}
