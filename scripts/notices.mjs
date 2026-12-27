import {existsSync,readFileSync,readdirSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';

const ROOT=fileURLToPath(new URL('..',import.meta.url));
const OFFICE=join(ROOT,'apps/office');
const LICENSE_FILE=/^(?:licen[cs]e|copying|notice)/i;
const LINE='='.repeat(78);
export const NOTICE_NAME='THIRD_PARTY_NOTICES.txt';
export const SUMMARY_PATH=join(ROOT,'THIRD_PARTY_NOTICES.md');
export const NOTICE_PATH=join(OFFICE,'public',NOTICE_NAME);
const TEXTS_FROM_REPOSITORY={
  '@mediapipe/tasks-vision':'mediapipe-tasks-vision.txt',
  '@react-three/fiber':'react-three-fiber.txt',
  draco3d:'draco3d.txt',
  maath:'maath.txt',
  'stats-gl':'stats-gl.txt',
};
const HEADING=`Third-party software and assets included in Sigren

Images and 3D models (CC0 1.0)
- KayKit models and animation: Kay Lousberg, https://www.kaylousberg.com
- Props and interface graphics: Kenney, https://www.kenney.nl
- Kloofendal 48d Partly Cloudy (Pure Sky): Greg Zaal and Jarod Guest, https://polyhaven.com
See models/LICENSES.md for asset details.

Emoji in name tags are text rendered by the device font. No emoji artwork or name table is bundled.`;

export function shippedPackages(){
  const {packages}=JSON.parse(readFileSync(join(OFFICE,'package-lock.json'),'utf8'));
  return Object.entries(packages).filter(([path,info])=>path&&!info.dev).map(([path,info])=>({
    path,name:path.slice(path.lastIndexOf('node_modules/')+'node_modules/'.length),version:info.version,license:info.license||'',
  }));
}

function licenseText({path,name}){
  const folder=join(OFFICE,path);
  const files=existsSync(folder)?readdirSync(folder).filter(file=>LICENSE_FILE.test(file)).sort():[];
  if(files.length)return files.map(file=>readFileSync(join(folder,file),'utf8').trim()).join('\n\n');
  const saved=TEXTS_FROM_REPOSITORY[name];
  if(!saved)throw new Error(`허락 원문을 찾지 못함: ${name}`);
  return readFileSync(join(ROOT,'scripts/notice-texts',saved),'utf8').trim();
}

export function buildNotices(){
  const groups=new Map();
  for(const item of shippedPackages()){
    const text=licenseText(item).replaceAll('\r\n','\n').replace(/[ \t]+$/gm,'');
    groups.set(text,[...(groups.get(text)||[]),`${item.name} ${item.version}`]);
  }
  const sections=[...groups].map(([text,names])=>`${LINE}\n${names.join('\n')}\n${LINE}\n\n${text}`);
  return `${HEADING}\n\n${sections.join('\n\n')}\n`;
}

const SUMMARY_HEADING=`# Third-party notices

**English** · [한국어](docs/ko/third-party.md) · [日本語](docs/ja/third-party.md) · [简体中文](docs/zh-CN/third-party.md) · [繁體中文](docs/zh-TW/third-party.md)

[Full license texts](apps/office/public/THIRD_PARTY_NOTICES.txt) · [Asset sources](apps/office/public/models/LICENSES.md)

| Asset | Creator | License |
|---|---|---|
| Characters, buildings, props and animations | [Kay Lousberg (KayKit)](https://www.kaylousberg.com) | CC0 1.0 |
| Props and interface graphics | [Kenney](https://www.kenney.nl) | CC0 1.0 |
| Sky: Kloofendal 48d Partly Cloudy (Pure Sky) | [Greg Zaal, Jarod Guest (Poly Haven)](https://polyhaven.com) | CC0 1.0 |

Name tags use the device font. No emoji artwork or name table is bundled. Build tools fetched by npm are not shipped with the app.

## Packages shipped with the app

| Package | Version | License |
|---|---|---|`;

export function buildSummary(){
  const rows=shippedPackages().map(({name,version,license})=>`| ${name} | ${version} | ${license||'See full text'} |`);
  return `${SUMMARY_HEADING}\n${rows.join('\n')}\n`;
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  writeFileSync(NOTICE_PATH,buildNotices());
  writeFileSync(SUMMARY_PATH,buildSummary());
  console.log(`${shippedPackages().length}개 패키지의 허락 원문을 ${NOTICE_NAME}에 적음`);
}
