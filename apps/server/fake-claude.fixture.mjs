import {EventEmitter} from 'node:events';
import {PassThrough} from 'node:stream';

export function createFakeClaude(script){
  const launches=[];
  function spawnProcess(path,args,options){
    const child=new EventEmitter();
    child.stdin=new PassThrough();
    child.stdout=new PassThrough();
    child.stderr=new PassThrough();
    const launch={path,args,options,received:[],signals:[],closed:false};
    launches.push(launch);
    launch.emit=event=>child.stdout.write(JSON.stringify(event)+'\n');
    launch.exit=(code=0)=>{
      if(launch.closed)return;
      launch.closed=true;
      setImmediate(()=>child.emit('close',code));
    };
    launch.fail=text=>{child.stderr.write(text);setImmediate(()=>launch.exit(1));};
    launch.acknowledge=message=>launch.emit({type:'user',isReplay:true,uuid:message.uuid,message:message.message});
    launch.say=text=>launch.emit({type:'assistant',message:{content:[{type:'text',text}]}});
    launch.use=(id,name)=>launch.emit({type:'assistant',message:{content:[{type:'tool_use',id,name,input:{secret:'값'}}]}});
    launch.done=(text,change={})=>launch.emit({type:'result',subtype:'success',is_error:false,result:text,...change});
    child.kill=signal=>{launch.signals.push(signal);launch.exit(143);return true;};
    let buffer='';
    child.stdin.on('data',chunk=>{
      buffer+=chunk;
      const lines=buffer.split('\n');
      buffer=lines.pop();
      for(const line of lines){
        const message=JSON.parse(line);
        launch.received.push(message.message.content);
        script(launch,message,launches.length);
      }
    });
    child.stdin.on('end',()=>launch.exit(0));
    return child;
  }
  return {launches,spawnProcess};
}

export function replyWith(answer){
  return (launch,message)=>{
    launch.emit({type:'system',subtype:'init'});
    launch.acknowledge(message);
    const text=typeof answer==='function'?answer(message.message.content):answer;
    launch.say(text);
    launch.done(text);
  };
}
