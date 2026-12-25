import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createOrdersRoutes} from './routes-orders.mjs';
import {createOutbox} from './outbox.mjs';

test('구형 대기를 임의로 보내지 않고 버튼 선택만 기록한다',async context=>{
 const directory=await mkdtemp(join(tmpdir(),'hold-choice-'));
 context.after(()=>rm(directory,{recursive:true,force:true}));
 const file=join(directory,'outbox.json');
 const turn=()=>({running:true,turnId:'test'});
 const outbox=createOutbox({file,turnOf:turn,deliver:async()=>assert.fail('실제 전달 금지')});
 context.mock.timers.enable({apis:['setImmediate','setTimeout']});
 const route=createOrdersRoutes({
  outbox,json:(_,response)=>response,readJsonBody:async body=>({body}),
  sessionWork:{turn}
 });
 const submit=(text,mode,holdChoice)=>route({
  pathname:'/api/session/order',office:true,sameOriginWrite:()=>true,
  req:{method:'POST',headers:{'x-sigren-action':'session-order'},id:'fakeuser',provider:'villager',text,mode,holdChoice}
 });
 const legacy=await submit('기존 답장','hold');
 assert.equal(legacy.mode,'hold');
 assert.equal((await submit('명시적 대기','hold','button')).mode,'hold');
 await submit('잘못된 표시','hold','other');
 await submit('기존 답장','hold','button');
 assert.equal((await submit('일반 입력',undefined,'button')).mode,'now');
 const {items}=JSON.parse(await readFile(file,'utf8'));
 assert.deepEqual(items.map(item=>item.holdChoice),['unknown','button','unknown',undefined]);
 assert.equal(items[0].id,legacy.outboxId);
 assert.ok(items.every(item=>item.state==='waiting'));
});
