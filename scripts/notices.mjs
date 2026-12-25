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
const HEADING=`시그렌에 들어 있는 다른 사람의 공개 소프트웨어와 그 허락 원문입니다.
This file lists third-party software and assets included in Sigren, with their license texts.

그림과 3D 모델 (모두 CC0 1.0, 이름을 적을 의무는 없지만 고마운 마음으로 적습니다)
- KayKit 모델과 동작: Kay Lousberg, https://www.kaylousberg.com
- 소품과 화면 그림: Kenney, https://www.kenney.nl
- 하늘 「Kloofendal 48d Partly Cloudy (Pure Sky)」: Greg Zaal, Jarod Guest, https://polyhaven.com
자세한 목록은 models/LICENSES.md에 있습니다.

이모지
- 이름표의 이모지는 글자입니다. 그림은 보는 기기의 글꼴이 그리고, 이모지 그림이나 이름 표는 들어 있지 않습니다.`;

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

const SUMMARY_HEADING=`# Third-party notices · 다른 사람의 공개 소프트웨어와 그림

Full license texts · 허락 원문 전체: [THIRD_PARTY_NOTICES.txt](apps/office/public/THIRD_PARTY_NOTICES.txt)

## Images and 3D models · 그림과 3D 모델

| What · 무엇 | Who · 만든 사람 | License · 허락 |
|---|---|---|
| Characters, buildings, props, animations · 캐릭터, 건물, 소품, 동작 | [Kay Lousberg (KayKit)](https://www.kaylousberg.com) | CC0 1.0 |
| Props and interface images · 소품과 화면 그림 | [Kenney](https://www.kenney.nl) | CC0 1.0 |
| Sky "Kloofendal 48d Partly Cloudy (Pure Sky)" · 하늘 | [Greg Zaal, Jarod Guest (Poly Haven)](https://polyhaven.com) | CC0 1.0 |

File by file · 파일별 목록: [LICENSES.md](apps/office/public/models/LICENSES.md)

Emoji in name tags are plain text drawn by your device's font. No emoji artwork or emoji name table is included.
이름표의 이모지는 글자이고 기기의 글꼴이 그립니다. 이모지 그림이나 이름 표는 들어 있지 않습니다.

## Packages in the app · 앱에 들어가는 패키지

Build tools are downloaded by npm and are not part of the app. 화면을 만드는 도구는 npm이 받으며 앱에 들어가지 않습니다.

| Package | Version | License |
|---|---|---|`;

export function buildSummary(){
  const rows=shippedPackages().map(({name,version,license})=>`| ${name} | ${version} | ${license||'See full text · 원문 참고'} |`);
  return `${SUMMARY_HEADING}\n${rows.join('\n')}\n`;
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  writeFileSync(NOTICE_PATH,buildNotices());
  writeFileSync(SUMMARY_PATH,buildSummary());
  console.log(`${shippedPackages().length}개 패키지의 허락 원문을 ${NOTICE_NAME}에 적음`);
}
