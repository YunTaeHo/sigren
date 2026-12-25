import {useGLTF} from '@react-three/drei';
import {addLoadRetry,createFailedModels} from './model-retry.js';

const failedModels=createFailedModels(path=>useGLTF.clear(path));
const withRetry=loader=>addLoadRetry(loader,{onGiveUp:failedModels.addPath});

export const MODEL=name=>`${import.meta.env.BASE_URL}models/${name}.glb`;
export const isModelFailure=failedModels.isFailure;
export const clearFailedModels=failedModels.clear;
export const preloadModel=path=>useGLTF.preload(path,true,true,withRetry);

export function useModel(path){
  try{
    return useGLTF(path,true,true,withRetry);
  }catch(error){
    failedModels.addError(error);
    throw error;
  }
}
