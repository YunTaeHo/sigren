import {join} from 'node:path';
import {createJsonStore} from './json-store.mjs';
import {createOwnerProfile} from '../../shared/owner-config.js';

export function createOwnerStore(runtimeDir){
  const filePath=join(runtimeDir,'owner.json');
  const store=createJsonStore({
    file:filePath,
    initial:createOwnerProfile(),
    mode:0o600,
  });
  return {
    file:filePath,
    async load(){
      const saved=await store.load();
      return createOwnerProfile(saved||{});
    },
    async save(patch={}){
      const updated=await store.update(draft=>{
        const next=createOwnerProfile({...draft,...patch});
        Object.assign(draft,next);
      });
      return createOwnerProfile(updated||{});
    },
  };
}
