export const DEFAULT_OWNER_NAME='주인';
export const DEFAULT_OWNER_CALL='대표님';
export const DEFAULT_OWNER_ID='owner';

export function formatOwnerScreen(name=DEFAULT_OWNER_NAME){
  const clean=String(name||DEFAULT_OWNER_NAME).trim()||DEFAULT_OWNER_NAME;
  return `${clean}(화면)`;
}

export function createOwnerProfile(overrides={}){
  const rawName=String(overrides.name||'').trim();
  const configured=Boolean(overrides.configured&&rawName);
  const name=rawName||DEFAULT_OWNER_NAME;
  const call=String(overrides.call||(configured?`${name}님`:DEFAULT_OWNER_CALL)).trim()||DEFAULT_OWNER_CALL;
  return {
    id:DEFAULT_OWNER_ID,
    configured,
    name,
    call,
    screenLabel:formatOwnerScreen(name),
    workDir:String(overrides.workDir||'').trim(),
    projectDir:String(overrides.projectDir||'').trim(),
    teamHeads:overrides.teamHeads&&typeof overrides.teamHeads==='object'?{...overrides.teamHeads}:{},
  };
}

export function getRuntimeOwner(){
  if(typeof globalThis!=='undefined'&&globalThis.__SIGREN_OWNER__){
    return createOwnerProfile(globalThis.__SIGREN_OWNER__);
  }
  return createOwnerProfile();
}
