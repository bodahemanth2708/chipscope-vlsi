function hdl(f){
   if(f.kind==='VHDL'){
     const s=f.text.replace(/--[^\n]*|"(?:[^"]|"")*"/g,x=>' '.repeat(x.length));
     balance(f,s,'v');
     for(const m of s.matchAll(/\bentity\s+(\w+)\s+is\b/ig)){
       const rec={name:m[1],line:f.line(m.index),f,ports:new Map()};
       const body=s.slice(m.index+m[0].length).split(/\bend\b/i)[0];
       for(const p of body.matchAll(/([\w\s,]+):\s*(inout|in|out|buffer)\b/gi))for(const n of p[1].trim().split(/\s*,\s*/))
         rec.ports.set(n,{dir:p[2].toLowerCase().replace(/^in$/,'input').replace(/^out$/,'output'),f,line:rec.line});
       vhdl.push(rec);mark('rtl',f,rec.line)
     }
     for(const m of s.matchAll(/\barchitecture\s+\w+\s+of\s+(\w+)\s+is/ig))mark('rtl',f,f.line(m.index));
     note(f,'VHDL entity, port and delimiter checks only.');return
   }
   if(/`pragma\s+protect\s+begin_protected|`protected\b/.test(f.text)){f.state='Partial';note(f,'Protected HDL skipped. Use its authorized compiler.');return}
   const s=clean(f,'v'),conditional=/`(?:ifdef|ifndef|elsif)\b/.test(s);
   if(conditional)note(f,'Preprocessor branches are read together. Validate with the active defines.');
   balance(f,s,'v');
   for(const m of f.text.matchAll(/^[ \t]*`include\s+"([^"\n]+)"/gm))if(s.slice(m.index,m.index+m[0].length).includes('`include'))ref(f,f.line(m.index),m[1]);
   for(const m of s.matchAll(/`timescale\s+(\d+)\s*(s|ms|us|ns|ps|fs)\s*\/\s*(\d+)\s*(s|ms|us|ns|ps|fs)/ig)){
     const sc={s:1,ms:1e-3,us:1e-6,ns:1e-9,ps:1e-12,fs:1e-15};
     if(sc[m[2]]*+m[1]<sc[m[4]]*+m[3])issue('RTL.TIMESCALE','error',1,f,f.line(m.index),'Time precision exceeds time unit',m[0],'Use a simulation precision at least as fine as the unit.')
   }
   if(f.kind==='Testbench'||/\b(?:assert\s+property|cover\s+property|uvm_(?:test|env))\b/.test(s))mark('tb',f);
   let active=null,lastNettype='wire';
   const nettypes=s.matchAll(/^\s*`(?:default_nettype\s+([\w$]+)|resetall)\b/gm);
   let directive=nettypes.next();
   const stack=[];
   for(const m of s.matchAll(/\b(?:module|macromodule)\s+(?:(?:automatic|static)\s+)?(\\[^\s]+|[a-zA-Z_$][\w$]*)|\b(endmodule|begin|end|endcase|case|casex|casez|endgenerate|generate|endfunction|function|endtask|task|interface|endinterface|package|endpackage)\b/g)){
     const line=f.line(m.index);
     if(m[1]){
       if(active)issue('RTL.UNTERMINATED',conditional?'review':'error',f.stage,f,active.line,'Module has no endmodule','Another module begins before '+active.name+' is closed.','Review the boundary and include order.');
       while(!directive.done&&directive.value.index<m.index){
         lastNettype=directive.value[1]||'wire';directive=nettypes.next()
       }
       active={name:m[1],f,line,strict:!conditional&&lastNettype==='none',from:m.index+m[0].length,ports:new Map(),conditional};continue
     }
     const token=m[2];
     if(token==='endmodule'){
       if(!active){issue('RTL.EXTRAEND','review',f.stage,f,line,'Unexpected endmodule','No opening module is visible in this file.','Check your compile list and include boundaries.');continue}
       active.to=m.index;parseModule(active,s.slice(active.from,active.to));active=null;continue
     }
     if(['begin','case','casez','casex','generate'].includes(token))stack.push({key:token.startsWith('case')?'case':token,line,block:token==='begin'?s.slice(m.index+5,m.index+165).match(/^\s*:\s*([\w$]+)/)?.[1]:null});
     if(['end','endcase','endgenerate'].includes(token)){
       const key=token==='end'?'begin':token.slice(3);
       const opening=stack.pop(),block=token==='end'?s.slice(m.index+3,m.index+163).match(/^\s*:\s*([\w$]+)/)?.[1]:null;
       if(opening?.key!==key)issue('RTL.SCOPE','review',f.stage,f,line,'Unexpected '+token,'A matching '+key+' was not visible in the active text.','Check nesting, macros and generate scopes.');
       else if(block&&opening.block!==block)issue('RTL.SCOPE','review',f.stage,f,line,'Block label mismatch','The block starts as '+(opening.block||'unnamed')+' and closes as '+block+'.','Match the begin and end labels.',{f,line:opening.line})
     }
   }
   if(active){
     issue('RTL.UNTERMINATED',conditional?'review':'error',f.stage,f,active.line,'Missing endmodule for '+active.name,'The file ends before this module closes.','Check for a truncated export, an included terminator or a missing endmodule.');
     parseModule(active,s.slice(active.from))
   }
   if(stack.length)issue('RTL.SCOPE','review',f.stage,f,stack.at(-1).line,'Open '+stack.at(-1).key+' scope','No closing token was visible.','Check block boundaries and conditional compilation.');
   if(!modules.some(x=>x.f===f)&&f.kind!=='Header'&&!f.used.length)note(f,'No complete module identified. Only lexical checks applied.')
 }
 function closeParen(s,start){
   let depth=0;
   for(let i=start;i<s.length;i++){if(s[i]==='(')depth++;else if(s[i]===')'&&--depth===0)return i}
   return -1
 }
 function parseModule(rec,body){
   const {f,from,name}=rec;
   const tb=f.kind==='Testbench'||/^(?:tb_|testbench)|_tb$/i.test(name);
   const gate=f.kind==='Netlist';
   rec.type=tb?'tb':gate?'gate':'rtl';
   modules.push(rec); mark(rec.type,f,rec.line,name);
   let pos=body.search(/\S/);
   if(pos<0)return;
   if(body[pos]==='#'){const e=closeParen(body,body.indexOf('(',pos));if(e<0)return;pos=e+1;while(/\s/.test(body[pos]))pos++}
   let end=pos,head='';
   if(body[pos]==='('){end=closeParen(body,pos);if(end<0)return;head=body.slice(pos+1,end);end++}
   while(end<body.length&&/\s/.test(body[end]))end++;
   if(body[end]!==';'&&body[end]!=='`')issue('RTL.HEADER','review',f.stage,f,f.line(from+end),'Module header may lack a semicolon','Expected ; after the port list for '+name+'.','End the module header before declaring signals or logic.');
   let dir='',width=null,range=null;
   const declared=new Map(), drivers=new Map(),instNames=new Map();
   const defaults=new Map();
   for(const p of body.slice(0,pos).matchAll(/\b([a-zA-Z_$][\w$]*)\s*=\s*(\d+)\s*(?=[,)])/g))defaults.set(p[1],+p[2]);
   function bound(text){
     const m=text.trim().match(/^([A-Za-z_$][\w$]*|\d+)(?:\s*([+-])\s*(\d+))?$/);if(!m)return null;
     const n=defaults.has(m[1])?defaults.get(m[1]):Number(m[1]);
     if(!Number.isSafeInteger(n))return null;
     if(defaults.has(m[1]))note(f,'Uses simple parameter defaults. Check overrides in the elaborated design.');
     return n+(m[2]==='-'?-1:1)*(+m[3]||0)
   }
   function limits(s){
      const b=s.match(/\[\s*([^:\[\]]+)\s*:\s*([^\[\]]+)\s*\]/);
      if(!b||s.indexOf('[')!==s.lastIndexOf('['))return null;
      let a=bound(b[1]),c=bound(b[2]);return a===null||c===null?null:[Math.min(a,c),Math.max(a,c),a,c]
   }
   const widthOf=s=>{const b=limits(s);return b?b[1]-b[0]+1:s.includes('[')?null:1};
   let offset=pos+1;
   for(const t of head.split(',')){
     const part=t.split('=')[0].trim(),d=part.match(/\b(input|output|inout|ref)\b/);
     if(d){dir=d[1];width=widthOf(part);range=limits(part)}
     const escaped=part.match(/\\([^\s]+)$/);
     const id=escaped?.[1]||part.match(/([a-zA-Z_$][\w$]*)\s*(?:\[[^\]]*\]\s*)*$/)?.[1];
     if(escaped&&dir){const prefix=part.slice(0,escaped.index);if(d){width=widthOf(prefix);range=limits(prefix)}}
     if(!id&&part)note(f,'Some port declarations could not be interpreted.');
     if(id){
       const line=f.line(from+offset+Math.max(0,t.lastIndexOf(id)));
       if(rec.ports.has(id))issue('RTL.DUPPORT','review',f.stage,f,line,'Repeated port '+id,name+' declares this port twice.','Check the module interface and conditional branches.',rec.ports.get(id));
       const p={f,line,dir,width,range};rec.ports.set(id,p);declared.set(id,p)
     }
     offset+=t.length+1
   }
   const tail=body.slice(end+1),base=from+end+1;
   const lineAt=i=>f.line(base+i);
   for(const m of tail.matchAll(/\b(input|output|inout|wire|tri|logic|reg|bit)\s+([^;]{1,4096});/g)){
     const w=widthOf(m[2]);
     for(const t of m[2].split(',')){
       const id=t.split('=')[0].trim().match(/([a-zA-Z_$][\w$]*)\s*$/)?.[1];if(!id)continue;
       const p={f,line:lineAt(m.index),dir:m[1],width:w,range:limits(m[2])};
       if(/^(input|output|inout)$/.test(m[1])&&rec.ports.has(id))rec.ports.set(id,p);
       declared.set(id,p)
     }
   }
   for(const m of tail.matchAll(/^[ \t]*(assign\s+[^;\n]+|(?:wire|reg|logic|input|output)\s+[^;\n]+)[ \t]*\n[ \t]*(?=assign\b|wire\b|reg\b|logic\b|always\w*\b|input\b|output\b|initial\b)/gm)){
     if(!/[=,+\-&|*?:\\]$/.test(m[1].trim()))issue('RTL.SEMI','review',f.stage,f,lineAt(m.index),'Statement may lack a semicolon','Another declaration or statement starts on the next line.','Review the end of this statement and preprocessor expansion.')
   }
   if(/\bassign\s+[\w$]+\s*=[^;]*$/.test(tail))issue('RTL.SEMI','review',f.stage,f,lineAt(tail.lastIndexOf('assign')),'Assignment may lack a semicolon','A continuous assignment reaches the module boundary.','Check the final assignment.');
   rec.arcs=[];rec.cells=[];
   const simpleWidth=x=>{
     if(declared.has(x))return declared.get(x).width;
     const sel=x.match(/^[\w$]+\s*\[\s*(\d+)\s*(?::\s*(\d+)\s*)?\]$/);
     if(sel)return sel[2]?Math.abs(+sel[1]- +sel[2])+1:1;
     const literal=x.match(/^(\d+)'s?[bodh][\w?]+$/i);return literal?+literal[1]:null
   };
   for(const m of tail.matchAll(/\bassign\s+([a-zA-Z_$][\w$]*)\s*=\s*([^;]{1,4096});/g)){
     const a=m[1],rhs=m[2].trim(),line=lineAt(m.index);
     if(drivers.has(a))issue('RTL.DRIVER','review',f.stage,f,line,'Multiple continuous drivers on '+a,'Two whole-signal assign statements are visible. Resolved or tri-state nets can be intentional.','Review drive enables or combine the intended source logic.',drivers.get(a));
     drivers.set(a,{f,line});
     const l=declared.get(a);let r=declared.get(rhs);
     if(!r){
       const fields=/^\{[^{}]+\}$/.test(rhs)?rhs.slice(1,-1).split(','):[rhs];
       const bits=fields.map(x=>simpleWidth(x.trim()));
       if(bits.every(x=>x>0))r={width:bits.reduce((a,b)=>a+b,0),f,line}
     }
     if(l?.width&&r?.width&&l.width<r.width)issue('RTL.TRUNC','review',f.stage,f,line,'Possible truncation on '+a,rhs+' is '+r.width+' bits. '+a+' is '+l.width+' bits.','Confirm the intended bit slice and signedness.',r);
     if(/^[\w$\s()~&^|!]+$/.test(rhs)){
       for(const b of new Set(rhs.match(/[a-zA-Z_$][\w$]*/g)||[]))
         if(rec.arcs.length<120000)rec.arcs.push([a,b,line]);else note(f,'Structural graph limited to 120,000 RTL arcs.')
     }
   }
   if(!tb&&/\balways(?:_ff)?\s*@\s*\(\s*(?:pos|neg)edge/.test(tail))rec.sequential=true;
   // This narrow check only handles a single identifier RHS in a simple scope.
   if(rec.strict&&!/`|\b(?:import|typedef|generate|function|task|class)\b/.test(body)){
     const symbols=new Set([...declared.keys(),...defaults.keys()]);
     for(const m of body.matchAll(/\b(?:parameter|localparam|integer|int|genvar)\b[^;]*?(\w+)\s*(?=[=;,])/g))symbols.add(m[1]);
     for(const m of tail.matchAll(/\b(?:assign|always_comb)\s+(?:begin\s+)?([a-zA-Z_$][\w$]*)\s*=\s*([a-zA-Z_$][\w$]*)\s*;/g)){
       if(!symbols.has(m[2]))issue('RTL.UNDECLARED','review',1,f,lineAt(m.index+m[0].lastIndexOf(m[2])),'No visible declaration for '+m[2],
         'A simple assignment reads this name with default_nettype none. Imported and external declarations require elaboration.',
         'Check declarations, spelling and compile order in the active design.')
     }
   }
   const skip=new Set('if else for foreach while always always_ff always_comb begin end function task unique priority case assign property assert cover and nand or nor not buf xor xnor supply0 supply1 bufif0 bufif1 tran notif0 notif1 return wait repeat initial input output parameter localparam wire reg logic generate'.split(' '));
   // A declaration shares the type and parameter override across all instances.
   // Scan each connection list once and split only at top-level commas.
   const local=new Map(),generated=rec.conditional||/\bgenerate\b/.test(tail);
   const start=/(?:^|\bbegin\s*:\s*[\w$]+\s+|[;:\n])\s*([a-zA-Z_$][\w$]*)(?=\s|#)\s*/g;
   const member=/\s*([a-zA-Z_$][\w$]*|\\\S+)\s*(\[[^\]\n]+\]\s*)?\(/y;
   const delimiter=/\\\S+|[()[\]{},]/g;
   function storeInstance(cell,id,at,stop,line,offset){
     if(instNames.has(id)&&!generated)issue('NET.DUPINST','review',f.stage,f,line,'Repeated instance '+id,'This name is reused inside '+name+'.','Confirm instance scopes and generate labels.',instNames.get(id),name+'|'+id);
     if(instNames.size<200000)instNames.set(id,{f,line});
     else note(f,'Instance name checks limited to 200,000 names.');
     let item=local.get(cell);
     if(!item){item={f,line,cell,id,parent:rec,pins:new Map(),positional:[],count:0};local.set(cell,item);inst.push(item)}
     item.count++;
     const occurrence=name+'/'+id+'@'+offset;
     const pinSeen=new Set(),nets=new Map();
     const connections=tail.slice(at+1,stop);
     let depth=0,begin=0,positions=0,named=false;
     function port(end){
       const arg=connections.slice(begin,end),part=arg.trim();
       if(!part.startsWith('.')){positions++;return}
       named=true;
       if(part==='.*'){note(f,'Wildcard port connections require elaboration.');return}
       const pin=part.match(/^\.\s*([a-zA-Z_$][\w$]*)\s*(?:\(|$)/)?.[1];
       if(!pin){note(f,'Unsupported connection syntax requires elaboration.');return}
       const atLine=lineAt(at+1+begin+arg.indexOf('.'));
       const net=part.match(/^\.\s*[\w$]+\s*\(\s*([a-zA-Z_$][\w$]*)\s*\)$/)?.[1];
       if(net)nets.set(pin,net);
       else if(!part.includes('('))nets.set(pin,pin);
       if(pinSeen.has(pin))issue('NET.DUPPIN','review',f.stage,f,atLine,'Repeated named pin '+pin,id+' connects this pin more than once.','Review named port connections.',null,occurrence+'|'+pin);
       else {
         if(!item.pins.has(pin))item.pins.set(pin,[]);
         item.pins.get(pin).push({line:atLine,id,occurrence});pinSeen.add(pin)
       }
     }
     if(connections.trim()){
       for(const t of connections.matchAll(delimiter)){
         if(t[0][0]==='\\')continue;
         if(t[0]===','){if(depth===0){port(t.index);begin=t.index+1}}
         else depth+='([{'.includes(t[0])?1:-1
       }
       port(connections.length)
     }
     if(positions&&!named)item.positional.push({positions,line,id,occurrence});
     if(positions&&named)note(f,'Mixed named and positional connections require elaboration.');
     if(nets.size&&rec.cells.length<60000)rec.cells.push({nets,line,cell,id});
     else if(nets.size)note(f,'Structural graph limited to 60,000 simple instances per module.')
   }
   let m;
   while((m=start.exec(tail))){
     const cell=m[1];if(skip.has(cell)||cell.startsWith('$'))continue;
     let cursor=start.lastIndex;
     if(tail[cursor]==='#'){
       cursor++;while(/\s/.test(tail[cursor]))cursor++;
       if(tail[cursor]!=='(')continue;
       const last=closeParen(tail,cursor);if(last<0)break;
       cursor=last+1
     }
     let more=false;
     for(;;){
       member.lastIndex=cursor;
       const hit=member.exec(tail);
       if(!hit){if(more)note(f,'Incomplete instance list requires elaboration.');break}
       const at=member.lastIndex-1,stop=closeParen(tail,at);
       if(stop<0){note(f,'Incomplete instance connections.');start.lastIndex=tail.length;break}
       let next=stop+1;while(/\s/.test(tail[next]))next++;
       if(tail[next]!==';'&&tail[next]!==',')break;
       const offset=hit.index+hit[0].indexOf(hit[1]);
       if(hit[2])note(f,'Instance arrays count as one declaration. Expansion requires elaboration.');
       storeInstance(cell,hit[1],at,stop,lineAt(offset),base+offset);
       start.lastIndex=next;
       if(tail[next]===';')break;
       more=true;cursor=next+1
     }
   }
 }
