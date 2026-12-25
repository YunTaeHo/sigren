export const plainName=name=>String(name||'').replace(/^(\[[^\]]*\]\s*)+/,'').replace(/\s*· 장부$/,'');

export function histTime(at){
  if(!at)return '';
  const date=new Date(at),clock=date.toTimeString().slice(0,5);
  return date.toDateString()===new Date().toDateString()?clock:`${date.getMonth()+1}/${date.getDate()} ${clock}`;
}
