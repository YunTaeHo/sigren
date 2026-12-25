import {defineConfig} from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  base:'/office/',
  plugins:[react()],
  resolve:{dedupe:['react','react-dom','three','@react-three/fiber','@react-three/drei']},
  build:{
    outDir:'dist',
    emptyOutDir:true,
    chunkSizeWarningLimit:2000,
    modulePreload:{polyfill:false},
  },
  server:{proxy:{'/api':'http://127.0.0.1:48470'}},
});
