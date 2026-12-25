import assert from 'node:assert/strict';
import test from 'node:test';
import {openClaudeWhy,statusSummary,turnBadge,turnCount,unsureNames,waitingWords} from './src/my-turn-words.js';

const data=(change={})=>({questions:[],stopped:[],reports:[],unsure:[],openClaude:{state:'ok',rows:[]},...change});

test('단추 숫자는 물음, 멈춤, 기다리는 터미널을 더하고 새 보고는 빼고 센다',()=>{
  const full=data({questions:[1,2],stopped:[1],reports:[1,2,3],openClaude:{state:'ok',rows:[{status:'waiting'},{status:'busy'}]}});
  assert.equal(turnCount(full),4);
  assert.equal(turnBadge({data:full,failed:false}),4);
});

test('읽지 못한 것이 있으면 0이 아니라 물음표를 보인다',()=>{
  assert.equal(turnBadge({data:data(),failed:false}),'');
  assert.equal(turnBadge({data:null,failed:false}),'?');
  assert.equal(turnBadge({data:data(),failed:true}),'?');
  assert.equal(turnBadge({data:data({openClaude:{state:'unknown',rows:[]}}),failed:false}),'?');
  assert.equal(turnBadge({data:data({questions:[1],unsure:['reports']}),failed:false}),'1+?');
});

test('기다리는 까닭과 상태를 쉬운 말로 보인다',()=>{
  assert.deepEqual(['permission','question','answer','새 값'].map(wants=>waitingWords({wants})),
    ['허락을 기다려요','질문의 답을 기다려요','답을 기다려요','답을 기다려요']);
  assert.equal(statusSummary([{status:'busy'},{status:'waiting'},{status:'unknown'}]),'일하는 중 1 · 답 기다림 1 · 상태 확인 안 됨 1');
  assert.match(openClaudeWhy({why:'claude_not_installed'}),/찾지 못했어요/);
  assert.deepEqual(unsureNames(data({unsure:['reports']})),['보고']);
});
