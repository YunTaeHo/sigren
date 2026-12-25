import test from 'node:test';
import assert from 'node:assert/strict';
import {villageList} from '../office/src/village-list.js';
const S=(key,team,extra)=>({key,team,name:`[x][y] ${key.slice(-4)}사람`,status:'running',group:'running',...extra});
test('순서·중복·보관함 제외',()=>{
  const sessions=[S('villager:aaa1','dev',{status:'failed',group:'attention'}),S('villager:aaa1','dev'),S('villager:bbb2','pay',{status:'waiting',group:'waiting'}),
    S('villager:ccc3','cs'),S('villager:ddd4','qa',{status:'done',group:'recent'}),S('villager:eee5','archive',{status:'failed',group:'attention'})];
  const list=villageList({sessions});
  assert.deepEqual(list.sections.map(section=>section.id),['blocked','reply','busy','idle']);
  assert.equal(list.people.length,4);
  assert.ok(!JSON.stringify(list.sections.map(section=>section.people.map(person=>[person.who,person.look.label,person.look.detail]))).includes('villager:'));
});
