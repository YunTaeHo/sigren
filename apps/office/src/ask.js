// 확인·입력을 화면 안의 창(ConfirmHost)으로 묻는다. 창이 없으면 취소로 답한다.
let __askSet=null;
export const askConfirm=text=>new Promise(res=>{if(!__askSet)return res(false);__askSet({text:String(text),res});});
export const bindAsk=set=>{__askSet=set;return ()=>{__askSet=null;};};
