import {TEAMS} from '../../../shared/game-rules/teams.js';

export const TEAM_LABEL=Object.fromEntries([...TEAMS.map(t=>[t.id,t.label]),['archive','보관함']]);

export const hhmm=ms=>{const d=new Date(ms);return String(d.getHours()).padStart(2,'0')+':'+String(d.getMinutes()).padStart(2,'0');};
