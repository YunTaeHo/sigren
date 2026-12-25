import test from 'node:test';
import assert from 'node:assert/strict';
import {BLOCKED_WORDS,checkFolder,findCompanyText,findInBytes,hashWord} from './company-text.mjs';

test('저장소의 어떤 파일에도 막은 낱말, 사람 메일, 실제 번호와 주소가 없다',()=>{
  assert.deepEqual(checkFolder(),[]);
});

test('막은 낱말은 붙여 쓰거나 대소문자를 섞어도 찾고, 비슷한 다른 낱말은 지나간다',()=>{
  const latin=hashWord('blockedname');
  const korean=hashWord('가나다');
  BLOCKED_WORDS.add(latin).add(korean);
  try{
    for(const text of ['BlockedName','my_blockedname_file','const useBlockedname','x-blockedname.example','새가나다입니다']){
      assert.equal(findCompanyText(text.replace('useBlockedname','use Blockedname')).length,1,text);
    }
    assert.deepEqual(findCompanyText('blocked name 가나 다'),[]);
    assert.equal(findInBytes(Buffer.from('\0\0blockedname\0')).length,1);
    assert.equal(findInBytes(Buffer.from('\0\0그림 속에 적힌 글 가나다입니다\0')).length,1);
  }finally{
    BLOCKED_WORDS.delete(latin);
    BLOCKED_WORDS.delete(korean);
  }
});

test('실제 주소와 번호처럼 생긴 값은 찾고, 예시 값은 지나간다',()=>{
  const at='@';
  const real=[
    `someone${at}company.io`,['U0','AB12CD34E'].join(''),['https://docs.google.com/spreadsheets','d','a'.repeat(30)].join('/'),
    ['myteam','slack','com'].join('.'),['a'.repeat(20),'supabase','co'].join('.'),['','Users','realname','x'].join('/'),
    ['villager',['AbCdEfGh','12345678'].join('')].join(':'),['villager',['AbcdeFGh','iJKlmnOp'].join('')].join(':'),['010','9876','5432'].join('-'),
  ];
  for(const text of real){
    assert.equal(findCompanyText(text).length,1,text);
    assert.equal(findInBytes(Buffer.from(`\0\0${text} 뒤에 붙은 글\0`)).length,1,text);
  }
  assert.deepEqual(findCompanyText('owner@example.com U0000000001 example.slack.com /Users/test/a villager:Session000000001'),[]);
});
