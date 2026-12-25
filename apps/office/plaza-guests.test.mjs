import assert from 'node:assert/strict';
import test from 'node:test';
import {guestSign,plazaGuests} from './src/plaza-guests.js';

const row=(id,status)=>({id,status,folder:`folder-${id}`,path:`~/code/${id}`,name:''});
const turnWith=rows=>({failed:false,data:{openClaude:{state:'ok',rows}}});

test('손님은 여섯까지 서고, 답을 기다리는 손님이 먼저이며, 나머지는 수로 보인다',()=>{
  const visitors=plazaGuests(turnWith([
    ...['a','b','c'].map(id=>row(id,'idle')),...['d','e'].map(id=>row(id,'busy')),row('f','unknown'),...['g','h'].map(id=>row(id,'waiting')),
  ]));
  assert.deepEqual(visitors.guests.map(guest=>[guest.person.name,guest.look.label]),[
    ['folder-g','답 기다림'],['folder-h','답 기다림'],['folder-d','일하는 중'],['folder-e','일하는 중'],['folder-a','쉬는 중'],['folder-b','쉬는 중'],
  ]);
  assert.equal(guestSign(visitors),'손님 2명 더 있어요');
  assert.equal(new Set(visitors.guests.map(guest=>guest.pos.join())).size,6);
});

test('읽지 못하면 손님을 세우지 않고 확인 안 됨으로 보이며, 켜 둔 것이 없으면 아무것도 없다',()=>{
  const unread={failed:false,data:{openClaude:{state:'unknown',why:'unreadable',rows:[]}}};
  const stale={...turnWith([row('a','busy')]),failed:true};
  for(const turn of [unread,stale,{data:null,failed:true}]){
    const visitors=plazaGuests(turn);
    assert.deepEqual([visitors.guests,guestSign(visitors)],[[],'켜 둔 터미널 대화 · 확인 안 됨']);
  }
  assert.equal(guestSign(plazaGuests(turnWith([]))),'');
  assert.equal(guestSign(plazaGuests({data:null,failed:false})),'');
});
