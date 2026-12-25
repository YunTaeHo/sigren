import OfficeUpdate from './OfficeUpdate.jsx';
import {createRoot} from 'react-dom/client';
import App from './App.jsx';
import ConnBar from './ConnBar.jsx';
import {installNet} from './net.js';
import './styles.css';

const ownerMeta=document.querySelector('meta[name="sigren-owner"]')?.getAttribute('content');
if(ownerMeta){
  try{globalThis.__SIGREN_OWNER__=JSON.parse(decodeURIComponent(ownerMeta));}catch{}
}
installNet();
createRoot(document.getElementById('root')).render(<><App/><ConnBar/><OfficeUpdate/></>);
if('serviceWorker' in navigator)navigator.serviceWorker.register(import.meta.env.BASE_URL+'sw.js',{scope:import.meta.env.BASE_URL}).catch(()=>{});
