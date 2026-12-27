'use strict';
const Flow=[
 ['Requirements','Specification','spec:Readable requirements'],
 ['RTL','RTL design','rtl:RTL source'],
 ['Verification','Functional verification','tb:Testbench or assertions|sim:Simulation results|lint:Lint results|cdc:CDC review|rdc:RDC review|cov:Coverage report'],
 ['Technology','PDK & libraries','tech:Technology LEF|macro:Cell or macro LEF|lib:Liberty timing model|rc:Extraction technology'],
 ['Constraints','Timing & power intent','sdc:Timing constraints|clock:Clock definition|mmmc:Analysis scenarios|power:Power intent if applicable'],
 ['Synthesis','Synthesis & DFT','gate:Mapped netlist|synth:Synthesis report|lec:Equivalence results|dft:Scan or ATPG results'],
 ['Floorplan','Floorplan & placement','def:DEF floorplan|rows:Placement rows|place:Placed cells or report|pdn:Power grid evidence'],
 ['CTS','Clock tree synthesis','cts:Clock tree report|skew:Clock skew metric'],
 ['Routing','Routing & extraction','route:Routing evidence|spef:Parasitic data|antenna:Antenna report'],
 ['Timing','Static timing analysis','setup:Setup report|hold:Hold report|uc:Unconstrained paths summary|drcTiming:Transition, fanout or capacitance check'],
 ['Sign-off','Physical & power sign-off','gds:Layout stream|drc:DRC summary|lvs:LVS summary|ir:IR drop results|em:Electromigration results|watts:Power results']
].map(([short,title,items],id)=>({id,short,title,needs:items.split('|').map(x=>x.split(':'))}));
const stages={Spec:0,RTL:1,Header:1,VHDL:1,Testbench:2,Liberty:3,LEF:3,SPICE:3,Technology:3,SDC:4,Tcl:4,UPF:4,MMMC:4,Filelist:1,Netlist:5,DEF:6,SPEF:8,SDF:9,Stream:10,Report:10};
const TYPES={
 sv:'RTL',v:'RTL',vlog:'RTL',verilog:'RTL',vh:'Header',svh:'Header',vg:'Netlist',vhd:'VHDL',vhdl:'VHDL',vho:'VHDL',svt:'Testbench',
 lib:'Liberty',lef:'LEF',tlef:'LEF',def:'DEF',sdc:'SDC',tcl:'Tcl',xdc:'SDC',upf:'UPF',cpf:'UPF',mmmc:'MMMC',view:'MMMC',
 spef:'SPEF',spf:'SPICE',dspf:'SPICE',sdf:'SDF',sp:'SPICE',spi:'SPICE',spice:'SPICE',cdl:'SPICE',cir:'SPICE',scs:'SPICE',ckt:'SPICE',
 f:'Filelist',flist:'Filelist',vlist:'Filelist',filelist:'Filelist',rtl:'Filelist',gds:'Stream',gdsii:'Stream',oas:'Stream',oasis:'Stream',
 rpt:'Report',report:'Report',log:'Report',out:'Report',sta:'Report',timing:'Report',summary:'Report',violations:'Report',sum:'Report',
 spec:'Spec',md:'Spec',csv:'Spec',yaml:'Spec',yml:'Spec',json:'Spec',txt:'Spec',docx:'Spec',xlsx:'Spec',toml:'Spec',
 itf:'Technology',tluplus:'Technology',ict:'Technology',tech:'Technology',tf:'Technology',map:'Technology',layermap:'Technology',qrc:'Technology',
 db:'Binary',ndm:'Binary',enc:'Binary',libdb:'Binary',dbs:'Binary',odb:'Binary',ddc:'Binary',milkyway:'Binary',nlib:'Binary',sdb:'Binary',fsdb:'Binary',saif:'Activity',vcd:'Activity',vpd:'Binary',pdf:'PDF',zip:'ZIP'
};
function classify(path){
 const n=path.toLowerCase().replace(/\.gz$/,''), ext=n.split('.').pop();
 let k=Object.prototype.hasOwnProperty.call(TYPES,ext)?TYPES[ext]:'Other';
 if(/qrc.?tech|cap.?table|\.tlu\+/.test(n)&&k==='Other')k='Technology';
 if(k==='RTL'&&/(?:^|[_/.-])(?:tb|testbench|uvm|sva|assertions?|test)(?:$|[_/.-])/.test(n))k='Testbench';
 if(k==='RTL'&&/(?:^|[_/.-])(?:netlists?|post[_-]?(?:cts|route|syn|synth|pnr)|mapped|gates?|synthesized|syn|synth|gl|pnr)(?:[_.\/-]|$)/.test(n))k='Netlist';
 if(k==='Spec'&&/^(?:txt|csv|md)$/.test(ext)&&/(?:^|[_/.-])(?:timing|report|summary|signoff|drc|lvs|sta|setup|hold|lint|cts|sim|atpg|cdc|rdc|violations|coverage)(?:[_/.-]|$)/.test(n))k='Report';
 if(k==='Spec'&&/(?:^|\/)(?:6_report|6_finish|finish|5_2_route|5_2_route_drt|route)\.json$/.test(n))k='Report';
 if(k==='Tcl'&&/mmmc|analysis_views/.test(n))k='MMMC';
 return k
}
function analyze(records,opt={},progress=()=>{}){
 const gateReports=[],toolEvidence=[],issues=[],seen=new Map(),evidence=new Map(),facts=[],counts=new Map(), files=[];
 const modules=[],vhdl=[],inst=[],clocks=[],clkRefs=[],portRefs=[],views=[],refs=[],specs=[],metrics=[],techs=[],dbus=[],defs=[],sites=new Map(),layers=new Map(),layerRefs=[],siteRefs=[],macros=new Map(),libs=new Map(),units=new Map(),designs=[],subckts=new Map(),cats=new Map(),powerDomains=new Set(),powerRefs=[];
 let hidden=0;
 function mark(key,f,line=1,info=''){
    if(!evidence.has(key))evidence.set(key,[]);
    const arr=evidence.get(key);
    if(arr.length<20&&!arr.some(a=>a.file===f.path&&a.line===line)) arr.push({file:f.path,line,info});
    const stage=Flow.find(s=>s.needs.some(a=>a[0]===key));
    if(stage&&!f.used.includes(stage.id))f.used.push(stage.id)
 }
 function loc(f,line){return {file:f.path,line:Math.max(line||1,1),context:f.snippet(line||1)}}
 function issue(code,level,stage,f,line,title,why,fix,related=null,key=null){
   let uid=code+'|'+f.path+'|'+(key??(line+'|'+title));
   if(seen.has(uid)){seen.get(uid).hits++;return}
   let c=counts.get(code)||0;counts.set(code,c+1);
   if(issues.length>=(opt.benchmark?60000:1200)||c>=(opt.benchmark?20000:60)){hidden++;return}
   let obj={code,level,stage,origin:f.kind==='Report'?'Report':'Static',...loc(f,line),title,why,fix,hits:1};
   if(related?.f)obj.related=loc(related.f,related.line);
   seen.set(uid,obj);issues.push(obj)
 }
 function note(f,s){if(!f.notes.includes(s))f.notes.push(s)}
 function addNode(f,line,n,tag){if(n>0&&!techs.some(x=>x.f===f&&x.n===n))techs.push({f,line,n,tag})}
 function detect(f,s,line=1){
   for(const m of s.matchAll(/(?:^|[^a-z0-9])(?:(sky130(?:a|b)?|gf180(?:mcu)?|nangate45|asap7|ihp[-_]?sg13(?:g2)?)|(\d{1,3}(?:\.\d+)?)\s*nm)(?=$|[^a-z0-9])/ig)){
     const n=m[2]?+m[2]:/sky|ihp/i.test(m[1])?130:/gf/i.test(m[1])?180:/45/i.test(m[1])?45:7;
     addNode(f,line,n,m[0].trim())
   }
 }
 function spec(f,line,key,value,raw){
   const val=String(value).trim().replace(/[,"']+$/,'').trim();
   const rows=specs.filter(x=>x.key===key);
   if(rows.some(x=>x.value===val&&x.f===f))return;
   if(rows.length<120){specs.push({f,line,key,value:val,raw});mark('spec',f,line,key+' = '+val)}
 }
 function readSpec(f){
   const re=/(?:^|[|,;{\s#"])(top(?:[\s_-]*module|[\s_-]*design)?|design_name|process(?:[\s_-]*node)?(?:_nm)?|technology(?:[\s_-]*node)?(?:_nm)?|node(?:_nm)?|pdk|clock[\s_-]*port|clock[\s_-]*(?:period|frequency)(?:_ns|_ps|_mhz|_ghz)?|frequency(?:_mhz|_ghz)?|target[\s_-]*frequency|period(?:_ns|_ps)?|(?:supply[\s_-]*)?voltage(?:_v)?|vdd(?:_v)?|(?:max[\s_-]*)?power(?:[\s_-]*budget)?(?:_mw)?|(?:target[\s_-]*)?coverage(?:_pct)?|(?:max[\s_-]*)?skew(?:_ns)?|(?:max[\s_-]*)?ir[\s_-]*drop(?:_mv)?|(?:target[\s_-]*)?utilization(?:_pct)?)["'*\s]*[:=,|]\s*["'`*]*([+\-\w.$/]+)(?:[ \t,]*((?:[gmk]?hz|[pnu]s|[mu]?w|[mu]?v|nm|%))\b)?/ig;
   const raw=f.text;
   if(/\.json$/i.test(f.path)){try{JSON.parse(raw)}catch(e){issue('SPEC.JSON','error',0,f,+(e.message.match(/line (\d+)/)?.[1]||1),'Invalid JSON',e.message.slice(0,180),'Correct the JSON syntax before using these requirements.');return}}
   f.lines((s,line)=>{
     for(const m of s.matchAll(re)){
       let k=m[1].toLowerCase(),v=m[2],u=(m[3]||k.split('_').pop()).toLowerCase();
       if(/^(top|design)/.test(k)){spec(f,line,'Top',v,m[0]);continue}
       if(/port/.test(k)){spec(f,line,'Clock port',v,m[0]);continue}
       if(/node|process|tech|pdk/.test(k)){
         detect(f,' '+v,line);const n=Number(v.replace(/nm$/i,''));
         if(Number.isFinite(n)&&n>0)addNode(f,line,n,v);
         spec(f,line,'Technology',v,m[0]);continue
       }
       const num=Number.parseFloat(v); if(!Number.isFinite(num))continue;
       const suffix=v.match(/[a-z]+$/i); if(suffix)u=suffix[0].toLowerCase();
       let key,number=num;
       if(/freq/.test(k)){
         if(!/^(ghz|mhz|khz|hz)$/.test(u)){note(f,'Frequency without a unit was skipped.');continue}
         key='Period (ns)';number=num>0?({ghz:1,mhz:1e3,khz:1e6,hz:1e9}[u])/num:0;
       }else if(/period|skew/.test(k)){
         if(!['ns','ps','us'].includes(u)){note(f,'Time without an explicit unit was skipped.');continue}
         key=/skew/.test(k)?'Max skew (ns)':'Period (ns)';number*=({ns:1,ps:.001,us:1000})[u]
       }else if(/ir/.test(k)){if(!['mv','v'].includes(u))continue;key='IR limit (mV)';number*=u==='v'?1000:1}
       else if(/power/.test(k)){if(!['w','mw','uw'].includes(u))continue;key='Power limit (mW)';number*=({w:1000,mw:1,uw:.001})[u]}
       else if(/coverage/.test(k))key='Coverage (%)';
       else if(/util/.test(k))key='Utilization (%)';
       else {key='Voltage (V)';number*=u==='mv'?.001:1}
       if((key==='Period (ns)'&&number<=0)||(key.endsWith('(%)')&&(number<0||number>100)))
          issue('SPEC.RANGE','error',0,f,line,'Invalid specification value',k+' = '+v,'Check sign, range and units.');
       else spec(f,line,key,+number.toPrecision(9),m[0])
     }
   });
   if(!specs.some(x=>x.f===f))note(f,'No supported requirement fields found. Use labeled values or the project fields.')
 }
 // Lexer helper preserves line positions. Comments, literals and Tcl command
 // comments are masked without running scripts or evaluating expressions.
 function clean(f,style){
   const s=f.text,tcl=style==='tcl',v=style==='v',lib=style==='lib';
   let re=tcl?/^[ \t]*#[^\n]*|"(?:\\[\s\S]|[^"\\])*"|\\[^\n]/gm:
     /\/\*[\s\S]*?(?:\*\/|(?![\s\S]))|\/\/[^\n]*|"(?:\\[\s\S]|[^"\\])*(?:"|$)|^[ \t]*#[^\n]*/gm;
   return s.replace(re,(x,idx)=>{
     if(x.startsWith('"')){
       if(!x.endsWith('"')||x.length===1)issue('LEX.STRING','review',f.stage,f,f.line(idx),'String may be unterminated','A double-quoted value extends to the end of this file.','Check escaping, includes and the closing quote.');
       if(tcl||lib)return x
     }else if(x.startsWith('/*')&&(x.length<4||!x.endsWith('*/'))){
        issue('LEX.COMMENT','error',f.stage,f,f.line(idx),'Unterminated block comment','A comment begins here and reaches the end of the file.','Close the comment with */.')
     }else if(v&&x.trim().startsWith('#'))return x;
     else if(tcl&&x.startsWith('\\'))return x;
     return x.replace(/[^\n]/g,' ')
   })
 }
 function balance(f,s,mode){
   let stack=[],pair={')':'(',']':'[','}':'{'},bad=0;
   const tokens=mode==='tcl'?/\\[\s\S]|[\[\]{}]/g:mode==='lib'?/"(?:\\[\s\S]|[^"\\])*"|[(){}]/g:/\\\S+|[()[\]{}]/g;
   for(const m of s.matchAll(tokens)){
     let c=m[0];if(c.length!==1)continue;
     if('([{'.includes(c)){if(stack.length>10000){note(f,'Nesting limit exceeded');return}stack.push([c,m.index]);continue}
     const p=stack.pop();if(!p||p[0]!==pair[c]){
       issue('LEX.BALANCE','review',f.stage,f,f.line(m.index),'Unexpected “'+c+'”','The visible delimiter sequence is inconsistent. Conditional code or literal syntax can affect this check.','Review nearby delimiters and preprocess the active configuration.');if(++bad===3)return
     }
   }
   if(stack.length){let [o,i]=stack.at(-1);issue('LEX.BALANCE','review',f.stage,f,f.line(i),'Unclosed “'+o+'”','No matching delimiter was found in the supplied text.','Check the current scope and any conditional branches.')}
 }
 function getline(f,idx){return f.line(idx)}
 function ref(f,line,path){path=path.replace(/^[{"']+|[}"';]+$/g,'');if(!path)return;
   if(/[$*?\[\]]/.test(path))note(f,'Dynamic path could not be resolved.');
   else if(refs.length>=15000)note(f,'Path checks limited to 15,000 references.');
   else refs.push({f,line,path})}
 function getMap(name,dict,object){if(!dict.has(name))dict.set(name,[]);dict.get(name).push(object)}
 function similar(name,choices){
   if(!name||name.length>80)return '';
   let found='',score=3;
   for(const n of choices.slice(0,1200)){
     if(n===name||Math.abs(n.length-name.length)>2)continue;
     let row=Array.from({length:n.length+1},(_,i)=>i);
     for(let i=1;i<=name.length;i++){
       let prev=row;row=[i];
       for(let j=1;j<=n.length;j++)row.push(Math.min(prev[j]+1,row[j-1]+1,prev[j-1]+(name[i-1].toLowerCase()===n[j-1].toLowerCase()?0:1)))
     }
     if(row[n.length]<score){score=row[n.length];found=n}
   }
   return found?' Closest visible name: '+found+'.':''
 }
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

function constraints(f){
   if(f.kind==='Filelist'){
     f.lines((s,i)=>{for(let a of s.replace(/\/\/.*|#.*/,'').trim().split(/\s+/))if(/\.(?:svh?|v[gh]?|vhdl?|f|flist)$/i.test(a))ref(f,i,a)});f.used.push(1);note(f,'Checks literal file references only.');return
   }
   const s=clean(f,'tcl');balance(f,s,'tcl');
   let vars=new Map(),time=null;
   function scalar(x){let v=(x||'').replace(/^[{"]|[}"]$/g,'');return v.startsWith('$')?(vars.get(v.slice(1))||v):v}
   const attr=(cmd,name)=>scalar(cmd.match(new RegExp('(?:^|\\s)-'+name+'\\s+("[^"]*"|\\{[^}]*\\}|[^\\s;]+)'))?.[1]);
   if(f.kind==='UPF')mark('power',f);
   let cmd='',start=1,depth=0,quote=false;
   const policy=new Map();
   function process(t,line){
     t=t.trim();if(!t||t[0]==='#')return;
     const word=t.split(/\s+/)[0],words=t.match(/\{[^}]*\}|"[^"]*"|\[[^\]]*\]|[^\s]+/g)||[];
     if(word==='set'&&words.length===3)vars.set(words[1],scalar(words[2]));
     if(/^set_units$|^set_cmd_units$/.test(word)){const v=attr(t,'time');if(v)time=v}
     if(/^(create_clock|create_generated_clock|set_(input_delay|output_delay|clock_\w+|false_path|multicycle_path|load|driving_cell|uncertainty|timing_derate|path_group|case_analysis))$/.test(word))mark('sdc',f,line);
     if(/^create_(analysis_view|library_set|rc_corner|delay_corner|constraint_mode|timing_condition|opcond)$|^set_analysis_view$/.test(word)){
       mark('mmmc',f,line);
       const n=attr(t,'name');if(n)views.push({f,line,n,type:word.slice(7),ref:false});
       const allowed=word==='set_analysis_view'?['setup','hold']:['library_set','rc_corner','delay_corner','constraint_mode','early_library_set','late_library_set','early_timing_condition','late_timing_condition'];
       for(const a of allowed)for(const v of attr(t,a).split(/\s+/))if(v&&/^[\w./:-]+$/.test(v))views.push({f,line,n:v,type:/setup|hold/.test(a)?'analysis_view':a.replace(/^(early|late)_/,''),ref:true})
     }
     if(word==='create_power_domain'){mark('power',f,line);if(words[1])powerDomains.add(scalar(words[1]))}
     if(/^set_(isolation|level_shifter|retention|domain_supply_net)/.test(word)){
       const n=attr(t,'domain')||(word==='set_domain_supply_net'?words[1]:'');if(n&&/^[\w.]+$/.test(n))powerRefs.push({f,line,n});
       mark('power',f,line)
     }
     if(/^source$|^read_(sdc|verilog|liberty|lef|def|spef|lib|hdl|power_intent|mmmc|netlist|upf)$|^create_(library_set|constraint_mode|rc_corner)$/.test(word)){
       for(let a of words.slice(1)){
         for(let x of scalar(a).split(/\s+/)){
           const p=scalar(x);if(/\.(?:tcl|sdc|v|sv|vhd|lib|lef|tlef|spef|upf|def|mmmc|db|qrc|ict)(?:\.gz)?$/i.test(p))ref(f,line,p)
         }
       }
     }
     const pp=[];
     for(let m of t.matchAll(/\[\s*get_ports\s+(?:-quiet\s+)?(\{[^}]*\}|"[^"]*"|[a-zA-Z_][\w./$]*(?:\[\d+\])?)\s*\]/g)){
       for(const p of scalar(m[1]).split(/\s+/))if(/^[a-zA-Z_][\w.$]*(?:\[\d+\])?$/.test(p)){
         portRefs.push({f,line,p,cmd:word});pp.push(p)
       }
     }
     for(const m of t.matchAll(/\[get_clocks\s+\{?([\w./:]+)\}?\]/g))clkRefs.push({f,line,n:m[1]});
     if(/^create_(generated_)?clock$/.test(word)){
       const name=attr(t,'name')||pp[0]||'';
       let raw=attr(t,'period');
       // Only fold a single binary operation on two decimal literals. Never
       // evaluate Tcl text, arbitrary expressions, functions or substitutions.
       const e=t.match(/-period\s+\[\s*expr\s+\{\s*(\d+(?:\.\d+)?)\s*([*/+-])\s*(\d+(?:\.\d+)?)\s*\}\s*\]/);
       if(e){
         const a=+e[1],b=+e[3],op=e[2];
         if(op!=='/'||b!==0)raw=String(op==='+'?a+b:op==='-'?a-b:op==='*'?a*b:e[1].includes('.')||e[3].includes('.')?a/b:Math.floor(a/b))
       }
       const period=raw!==''&&Number.isFinite(Number(raw))?+raw:null;
       mark('clock',f,line,name);
       clocks.push({f,line,name,period,time,port:pp[0],generated:word==='create_generated_clock'});
       if(word==='create_clock'){
         if(!raw)issue('SDC.PERIOD','review',4,f,line,'No clock period found','The visible create_clock command lacks a literal -period option.','Check the complete command after Tcl substitution.');
         else if(period===null)note(f,'Computed clock periods were left unresolved.');
         else if(period<=0)issue('SDC.PERIOD','error',4,f,line,'Nonpositive clock period','The declared period is '+period+'.','Use the positive period from the clock specification.');
         const w=attr(t,'waveform');
         if(w&&/^[\s0-9.+-]+$/.test(w)){
           const a=w.trim().split(/\s+/).map(Number);
           if(a.length%2||a.some((v,i)=>i&&v<=a[i-1])||(period>0&&a.at(-1)-a[0]>=period))issue('SDC.WAVE','review',4,f,line,'Check clock waveform edges','Waveform '+w+' does not form ordered pairs within one period.','Verify active edges, time unit and duty cycle.')
         }
         if(name&&policy.has(name)&&period!==null&&policy.get(name).period!==period&&!/\s-add\b/.test(t))
           issue('SDC.REDEF','review',4,f,line,'Clock '+name+' is redefined','Two different periods are visible in the same file.','Confirm mode separation and command order.',policy.get(name));
         if(name)policy.set(name,{f,line,period})
       }else{
         for(const a of ['divide_by','multiply_by']){const n=attr(t,a);if(n&&+n<=0)issue('SDC.FACTOR','error',4,f,line,'Nonpositive generated-clock factor',a+' = '+n,'Use a valid clock ratio.')}
       }
     }
     if(/^set_(input|output)_delay$/.test(word)){const n=attr(t,'clock');if(n&&/^[\w./:]+$/.test(n))clkRefs.push({f,line,n})}
     if(word==='set_false_path'&&(/\[all_(?:inputs|outputs|registers)\]/.test(t)||/\[get_(?:ports|cells|clocks|pins)\s+\{?\*\}?\]/.test(t)))issue('SDC.BROAD','review',4,f,line,'Broad false-path exception','A wildcard or an all-object collection is excluded from timing.','Review the exact endpoints, CDC strategy and exception coverage.');
     if(['set_max_transition','set_max_capacitance','set_max_fanout'].includes(word)&&+words[1]<=0)issue('SDC.LIMIT','review',4,f,line,'Nonpositive design bound',word+' uses '+words[1]+'.','Confirm the intended library limit and units.');
     if(t.includes('$')||/\[\s*(?:expr|list|glob|file)\b/.test(t))note(f,'Only simple set substitutions are resolved. No Tcl is executed.');
   }
   for(const [ix,l] of s.split('\n').entries()){
     if(!cmd.trim())start=ix+1;
     if(l.length>80000||cmd.length>160000){note(f,'Oversized Tcl command omitted.');cmd='';depth=0;quote=false;continue}
     for(let j=0;j<l.length;j++){
       const c=l[j];
       if(c==='\\'){if(j===l.length-1){cmd+=' ';break}cmd+=c+l[++j];continue}
       if(c==='"'&&depth===0)quote=!quote;
       if(!quote){if(c==='{')depth++;if(c==='}')depth=Math.max(0,depth-1)}
       if(c===';'&&depth===0&&!quote){process(cmd,start);cmd='';start=ix+1;continue}
       cmd+=c
     }
     if(!depth&&!quote&&!/\\\s*$/.test(l)){process(cmd,start);cmd=''}else cmd+=' '
   }
   if(cmd.trim())note(f,'An incomplete Tcl command was not evaluated.');
   if(!f.used.length)note(f,'Lexical and literal path checks only. No recognized commands.')
 }

function physical(f,entry){
   if(f.kind==='Stream'){
     f.state='Header only';
     if(entry.header){mark('gds',f);note(f,'Layout signature recognized. Geometry and connectivity are not decoded.')}
     else issue('PV.STREAM','review',10,f,1,'Layout header not recognized','The file does not match the expected GDSII or OASIS prefix.','Check compression, format and export integrity.');
     return
   }
   if(f.kind==='Technology'){
     if(/qrc|tluplus|tlu\+|\.ict|\.itf|cap.?table/i.test(f.path))mark('rc',f);
     note(f,'Technology file inventory and node hints only. Validate the deck in its native tool.');f.state='Inventory';return
   }
   if(f.kind==='Activity'){note(f,'Activity file inventory only.');f.state='Inventory';return}
   if(f.kind==='Liberty'){
     const s=clean(f,'lib');balance(f,s,'lib');
     let stack=[],cell=null,pin=null,group=null;
     const token=/\b(library|cell|pin|bus|pg_pin)\s*\(\s*(?:"([^"]+)"|([^()\s]+))\s*\)\s*\{|\b(time_unit|direction|nom_voltage|nom_temperature|nom_process)\s*:\s*"?([^";\s]+)"?\s*;|\bfunction\s*:\s*"([^"]+)"\s*;|\b((?:ff|latch)(?:_bank)?|statetable)\s*\(|"(?:\\[\s\S]|[^"\\])*"|[{}]/g;
     for(const m of s.matchAll(token)){
       if(m[1]){
         const n=m[2]||m[3],line=f.line(m.index);
         stack.push([group,cell,pin]);group=m[1];
         if(group==='library'){mark('lib',f,line,n);detect(f,n,line)}
         if(group==='cell'){
           cell={f,line,n,pins:new Map()};getMap(n,libs,cell);pin=null;
           if(!techs.some(x=>x.f===f))detect(f,n,line)
         }
         if(['pin','pg_pin','bus'].includes(group)&&cell){
           pin={f,line,dir:'',pg:group==='pg_pin'};cell.pins.set(n,pin)
         }
       }else if(m[4]){
         const key=m[4],v=m[5],line=f.line(m.index);
         if(key==='time_unit')units.set(f.path,{f,line,v});
         if(key==='direction'&&pin)pin.dir=v.toLowerCase();
         if(key==='nom_voltage'||key==='nom_temperature')metrics.push({file:f.path,line,label:key,value:v,stage:3})
       }else if(m[6]&&pin)pin.fn=m[6];
       else if(m[7]&&cell)cell.sequential=true;
       else if(m[0]==='{'){stack.push([group,cell,pin]);group='other'}
       else if(m[0]==='}'&&stack.length)[group,cell,pin]=stack.pop()
     }
     if(!f.used.length)note(f,'No Liberty library group recognized. Check whether this is a SPICE .lib file.');
     return
   }
   if(f.kind==='LEF'){
     const s=f.text.replace(/#[^\n]*/g,x=>' '.repeat(x.length));
     let macro=null,pin=null,layer=null,site=null;
     const tokens=/\b(DATABASE\s+MICRONS|MANUFACTURINGGRID|VERSION|TYPE|DIRECTION|WIDTH|USE|SIZE|LAYER|SITE|MACRO|PIN|END)[ \t]+([^\s;]+)(?:[ \t]+BY[ \t]+([^\s;]+))?/gi;
     for(const m of s.matchAll(tokens)){
       const k=m[1].toUpperCase(),n=m[2],line=f.line(m.index);
       if(/^DATABASE/.test(k)){if(+n>0)dbus.push({f,line,v:+n});else issue('LEF.UNITS','error',3,f,line,'Invalid LEF database scale',n,'Check DATABASE MICRONS against the technology LEF.');continue}
       if(k==='MANUFACTURINGGRID'){mark('tech',f,line);if(+n<=0)issue('LEF.GRID','error',3,f,line,'Manufacturing grid is nonpositive',n,'Use the PDK grid.')}
       if(k==='END'){
         if(pin&&pin.n===n)pin=null;
         else if(macro&&macro.n===n){macro=null;pin=null}
         else if(layer&&layer.n===n)layer=null;
         else if(site&&site.n===n)site=null;
         continue
       }
       if(k==='MACRO'){
         if(macro)issue('LEF.END','review',3,f,macro.line,'Unclosed LEF macro '+macro.n,'Another MACRO began before its END name.','Check the macro terminator.');
         macro={f,line,n,pins:new Map()};pin=null;getMap(n,macros,macro);mark('macro',f,line,n);if(!techs.some(x=>x.f===f))detect(f,n,line)
       }else if(k==='PIN'&&macro){pin={f,line,n,dir:''};macro.pins.set(n,pin)}
       else if(k==='DIRECTION'&&pin)pin.dir=n.toLowerCase();
       else if(k==='USE'&&pin)pin.pg=/power|ground/i.test(n);
       else if(k==='SIZE'&&m[3]&&(macro||site)){
         let target=macro||site;target.w=+n;target.h=+m[3];
         if(target.w<=0||target.h<=0)issue('LEF.SIZE','review',3,f,line,'Nonpositive LEF dimensions',target.n+' has size '+n+' by '+m[3]+'.','Check this abstract against the physical library. Special cells may have zero area.')
       }
       else if(k==='SITE'){
         if(macro){macro.site=n;siteRefs.push({n,f,line,stage:3})}
         else {site={n,f,line};sites.set(n,site);mark('tech',f,line)}
       }
       else if(k==='LAYER'){
         if(macro){if(layerRefs.length<100000)layerRefs.push({n,f,line,stage:3})}
         else if(!/^\s*;/.test(s.slice(m.index+m[0].length,m.index+m[0].length+30))){layer={n,f,line};layers.set(n,layer);mark('tech',f,line)}
       }
       else if(k==='TYPE'&&layer)layer.type=n;
       else if(k==='WIDTH'&&layer&&+n<=0)issue('LEF.WIDTH','review',3,f,line,'Nonpositive layer width',layer.n+' width = '+n,'Verify against the correct technology release.')
     }
     if(macro)issue('LEF.END','review',3,f,macro.line,'Unclosed LEF macro '+macro.n,'No matching END was found.','Check for truncation or a wrong END name.');
     if(!f.used.length)note(f,'No supported LEF blocks found.');return
   }
   if(f.kind==='DEF'){
     const s=f.text.replace(/#[^\n]*/g,x=>' '.repeat(x.length));
     const design=s.match(/\bDESIGN\s+(\S+?)\s*;/i);
     const scale=s.match(/\bUNITS\s+DISTANCE\s+MICRONS\s+(\d+)/i);
     const d={f,units:scale?+scale[1]:null,line:scale?f.line(scale.index):1,components:new Map(),pins:new Map()};
     if(design){designs.push({n:design[1],f,line:f.line(design.index)});mark('def',f,f.line(design.index))}
     else issue('DEF.DESIGN','review',6,f,1,'DEF design name not visible','No DESIGN name was found.','Check this is a full export.');
     if(!/\bEND\s+DESIGN\b/i.test(s))issue('DEF.END','review',6,f,1,'No END DESIGN found','The DEF may be incomplete.','Check the export or transferred file.');
     if(d.units===0)issue('DEF.SCALE','error',6,f,d.line,'Invalid database units','DEF units cannot be zero.','Check the technology export.');
     const die=s.match(/\bDIEAREA\s*\(\s*(-?\d+)\s+(-?\d+)\s*\)\s*\(\s*(-?\d+)\s+(-?\d+)\s*\)\s*;/i);
     if(die){
       d.box=die.slice(1).map(Number);let [x,y,u,v]=d.box;
       if(u<=x||v<=y){d.box=null;issue('DEF.DIE','error',6,f,f.line(die.index),'Invalid rectangular die area','Upper-right coordinates must be above and to the right of the lower-left corner.','Check die units and coordinate order.');}
       else if(d.units>0)metrics.push({file:f.path,line:f.line(die.index),label:'Die (µm)',value:((u-x)/d.units).toFixed(2)+' × '+((v-y)/d.units).toFixed(2),stage:6})
     }
     for(const row of s.matchAll(/^\s*ROW\s+\S+\s+(\S+)\s+(-?\d+)\s+(-?\d+)/gmi)){
       let line=f.line(row.index+row[0].indexOf('ROW'));mark('rows',f,line);
       if(!d.rowSites)d.rowSites=new Set();
       if(!d.rowSites.has(row[1])){d.rowSites.add(row[1]);siteRefs.push({n:row[1],line,f,stage:6})}
     }
     if(/\bSPECIALNETS\s+[1-9]/i.test(s)&&/\bUSE\s+(?:POWER|GROUND)\b/i.test(s))mark('pdn',f);
     for(const block of s.matchAll(/\b(COMPONENTS|PINS|NETS)\s+(\d+)\s*;([\s\S]*?)\bEND\s+\1\b/gi)){
       const k=block[1].toUpperCase(),body=block[3],off=block.index+block[0].indexOf(';')+1;
       let count=0;const names=new Set();
       for(const m of body.matchAll(/(?:^|;)\s*-\s+([^\s;]+)\s*([^;]*)(?=;)/g)){
         count++;let line=f.line(off+m.index+m[0].indexOf('-')),n=m[1],rest=m[2];
         if(names.has(n))issue('DEF.DUP','error',6,f,line,'Repeated '+k+' name '+n,'Two entries have the same identifier in one section.','Regenerate this DEF from the intended database.');
         names.add(n);
         if(k==='PINS')d.pins.set(n,{f,line});
         if(k==='COMPONENTS'){
           let cell=rest.split(/\s+/)[0];if(!d.components.has(cell))d.components.set(cell,{n:cell,id:n,f,line});
           const p=rest.match(/\+\s*(PLACED|FIXED|COVER)\s*\(\s*(-?\d+)\s+(-?\d+)\s*\)/i);
           if(p){mark('place',f,line);if(d.box){
             const [x,y,u,v]=d.box;
             if(+p[2]<x||+p[2]>u||+p[3]<y||+p[3]>v)issue('DEF.OUTSIDE','review',6,f,line,'Placement origin outside die',n+' at ('+p[2]+', '+p[3]+') lies outside DIEAREA.','Review pad locations, orientation and placement origin.')
           }}
         }
         if(k==='NETS'){
           const route=rest.match(/\+\s*(?:ROUTED|FIXED|COVER)\s+([^\s;]+)/i);
           if(route){mark('route',f,line);if(layerRefs.length<150000)layerRefs.push({f,line,n:route[1],stage:8})}
         }
       }
       if(count!==+block[2])issue('DEF.COUNT','review',6,f,f.line(block.index),k+' count differs from the header',block[2]+' declared and '+count+' records recognized.','Check section boundaries, syntax and possible truncation.')
     }
     defs.push(d);return
   }
   if(f.kind==='SPEF'||f.kind==='SDF'){
     const sp=f.kind==='SPEF';let networks=0,ends=0,head=false;
     f.lines((s,line)=>{
       let n=sp?s.match(/^\s*\*DESIGN\s+"?([^\s"]+)/):s.match(/\(\s*DESIGN\s+"([^"]+)"/i);
       if(n){designs.push({f,line,n:n[1]});head=true}
       if(/^\s*\*D_NET\b/.test(s)){networks++;if(networks===1)mark('spef',f,line);if(+s.trim().split(/\s+/)[2]<0)issue('RC.CAP','review',8,f,line,'Negative total capacitance',s.trim().slice(0,100),'Check extracted values and the parasitic units.')}
       if(/^\s*\*END\b/.test(s))ends++;
       if(sp&&/^\s*\*[RCT]_UNIT\s+/.test(s)&&+s.trim().split(/\s+/)[1]<=0)issue('RC.UNIT','error',8,f,line,'Nonpositive SPEF unit scale',s.trim(),'Review the SPEF header and export settings.')
     });
     if(!head)note(f,'Design identity was not extracted.');
     if(sp&&networks>ends)issue('RC.END','review',8,f,1,'Incomplete parasitic networks',networks+' D_NET blocks and '+ends+' END markers.','Check truncation and net sections.');
     if(!sp){balance(f,clean(f,'lib'),'lib');note(f,'SDF identity and delimiter checks only.')}return
   }
   if(f.kind==='SPICE'){
     const stack=[];
     f.lines((s,line)=>{
       if(/^\s*\*/.test(s))return;
       let m=s.match(/^\s*\.?subckt\s+(\S+)/i);
       if(m){stack.push({n:m[1],f,line});subckts.set(m[1].toLowerCase(),{f,line})}
       m=s.match(/^\s*\.?ends(?:\s+(\S+))?\s*$/i);
       if(m){const x=stack.pop();if(!x||(m[1]&&x.n.toLowerCase()!==m[1].toLowerCase()))issue('SPICE.END','review',3,f,line,'Subcircuit end does not match','Check .SUBCKT and .ENDS names in this view.','Match subcircuit boundaries and included models.',x)}
       const inc=s.match(/^\s*\.?inc(?:lude)?\s+["']?([^"'\s]+)/i);if(inc)ref(f,line,inc[1])
     });
     for(const x of stack)issue('SPICE.OPEN','review',3,f,x.line,'Open subcircuit '+x.n,'No .ENDS line found.','Check subcircuit closure and includes.');
     note(f,'Subcircuit boundaries and literal include paths only.')
   }
 }

function report(f){
   const name=f.path.split('/').pop().toLowerCase();
   const tests=[
    ['lint',/\blint\b/i,2,'Lint'],['cdc',/\bcdc\b|clock domain crossing/i,2,'CDC'],['rdc',/\brdc\b|reset domain crossing/i,2,'RDC'],
    ['sim',/\bsimulation\b|uvm_(?:error|fatal)|\bsim\b/i,2,'Simulation'],['cov',/\bcoverage\b/i,2,'Coverage'],
    ['synth',/\bsynth(?:esis)?\b|report_area|cell area/i,5,'Synthesis'],['lec',/\b(?:equivalence|lec|formality)\b/i,5,'Equivalence'],
    ['dft',/\b(?:atpg|dft|scan chain|fault coverage)\b/i,5,'DFT'],
    ['place',/\bplacement\b|place_design/i,6,'Placement'],['pdn',/\bpdn\b|power grid/i,6,'Power grid'],
    ['cts',/\bcts\b|clock tree|ccopt/i,7,'CTS'],['route',/\brout(?:ing|e)\b|congestion|wire length/i,8,'Routing'],['antenna',/\bantenna\b/i,8,'Antenna'],
    ['setup',/\bsetup\b|\bpath type\s*:\s*max\b/i,9,'Setup'],['hold',/\bhold\b|\bpath type\s*:\s*min\b/i,9,'Hold'],
    ['uc',/\bunconstrained\b/i,9,'Unconstrained paths'],['drcTiming',/max[_ ](?:transition|fanout|capacitance)/i,9,'Electrical limits'],
    ['drc',/\bdrc\b|total results generated|rulecheck results/i,10,'DRC'],['lvs',/\blvs\b|netlists match|circuits match/i,10,'LVS'],
    ['em',/\belectromigration\b|\bem\b/i,10,'EM'],['ir',/\bir[ -]?drop\b/i,10,'IR drop'],['watts',/\btotal\s+(?:on-chip\s+)?power\b/i,10,'Power']
   ];
   const hint=tests.find(x=>x[1].test(name.replace(/[_-]/g,' ')));
   let timing=hint?.[2]===9?hint[0]:'',touched=false,seenTime=0;
   const num='([+-]?(?:\\d+(?:\\.\\d*)?|\\.\\d+)(?:[eE][+-]?\\d+)?)';
   const slack=new RegExp('\\b(wns|tns|worst(?: negative)? slack|total negative slack|slack)\\b\\s*(?:\\((?:VIOLATED|MET|ns|ps)\\))?\\s*[:=|]?\\s*'+num,'ig');
   const targets=[['Coverage (%)',/\b(?:functional |code |overall |total )?coverage\s*[:=]\s*([\d.]+)\s*%/i,'cov',2],['Power limit (mW)',/\btotal (?:on-chip )?power\s*[:=]\s*([\d.e+-]+)\s*(uw|mw|w)\b/i,'watts',10],['IR limit (mV)',/\b(?:worst |max(?:imum)? )?ir[ -]?drop\s*[:=]\s*([\d.e+-]+)\s*(mv|v)\b/i,'ir',10],['Max skew (ns)',/\b(?:maximum |max |clock )?skew\s*[:=]\s*([\d.e+-]+)\s*(ps|ns)\b/i,'skew',7],['Utilization (%)',/\b(?:core )?utilization\s*[:=]\s*([\d.]+)\s*%/i,'place',6]];
   let prev='',lint=false,area=false,gateTable=false,design='',record=false;
   const gates=new Map(),pathStats=new Map();
   const observation=(line,label,value,stage)=>{
      if(toolEvidence.length<1000)toolEvidence.push({file:f.path,line,label,value:String(value),stage});
      measured(line,label,value,stage)
   };

   const measured=(line,label,value,stage)=>{
     if(metrics.length<1000)metrics.push({file:f.path,line,label,value:String(value),stage});touched=true
   };
   // Keep JSON provenance separate from the text report that it can cross-check.
   if(/\.json(?:\.gz)?$/i.test(name)){
     let data;
     try{data=JSON.parse(f.text)}catch{issue('RPT.JSON','review',9,f,1,'Unreadable flow metrics','The metrics file is not complete JSON.','Export the final tool metrics again.');return}
     const expected=[
       ['finish__timing__setup__ws','Setup worst slack','setup',9],
       ['finish__timing__hold__ws','Hold worst slack','hold',9],
       ['finish__timing__setup__tns','Setup TNS','setup',9],
       ['finish__timing__hold__tns','Hold TNS','hold',9],
       ['finish__timing__drv__setup_violation_count','Setup violation count','setup',9],
       ['finish__timing__drv__hold_violation_count','Hold violation count','hold',9],
       ['finish__timing__drv__max_slew','Max slew violation count','drcTiming',9],
       ['finish__timing__drv__max_cap','Max cap violation count','drcTiming',9],
       ['finish__timing__drv__max_fanout','Max fanout violation count','drcTiming',9],
       ['finish__design__instance__area','Area','place',6],
       ['finish__design__instance__count','Instances','place',6],
       ['detailedroute__route__drc_errors','DRC violations','drc',10],
       ['detailedroute__route__wirelength','Wire length','route',8]
     ];
     for(const [key,label,marker,stage] of expected){
       const value=data?.[key];if(typeof value!=='number'||!isFinite(value)||Math.abs(value)>1e20)continue;
       const line=f.line(Math.max(0,f.text.indexOf('"'+key+'"')));
       mark(marker,f,line);observation(line,label,value,stage);
       const bad=/violation/i.test(label)?value>0:stage===9&&value<0;
       if(bad)issue(stage===10?'RPT.DRC':/count/.test(label)?'STA.COUNT':'STA.NEGATIVE','error',stage,f,line,label+' · '+value,'OpenROAD metric '+key+' in native report units.','Check the same run, stage and analysis corner in the detailed report.');
     }
     if(!touched)note(f,'No supported OpenROAD final or route metrics found.');
     return
   }
   f.lines((s,line)=>{
     if(!s.trim())return;
     if(s.trim().length>2400)note(f,'Report interpretation truncated at 2,400 characters per line.');
     const x=s.trim().slice(0,2400),clean=x.replace(/_/g,' ');
     const matches=tests.filter(t=>t[1].test(clean));
     if(/\b(?:setup|path type\s*:\s*max)\b/i.test(clean))timing='setup';
     if(/\b(?:hold|path type\s*:\s*min)\b/i.test(clean))timing='hold';
     if(/\b(?:actual|target|limit|period)\b/i.test(x)&&/^\s*#/.test(s))return;
     const result=/[:=]\s*[-+\d]|(?:pass(?:ed)?|fail(?:ed)?|clean|correct|incorrect|match(?:ed)?|mismatch(?:ed)?|violated|verified|wns|tns|slack|successful(?:ly)?)\b|\d+\s+(?:errors|violations|warnings)/i.test(x);
     if(result)for(const [key]of matches){mark(key,f,line);touched=true}
     const context=matches.find(m=>m[0]!=='cov')||hint;
     function flagged(code,stage,title,detail,fix,key){issue(code,'error',stage,f,line,title,'Report evidence: '+detail,fix,null,key);touched=true}
     // Read explicit measurement headers. Do not interpret delay components as timing summaries.
     if(line===1&&x==='ChipScope EDA record v1'){record=true;return}
     if(record){
       const kv=x.match(/^(Design|Scope|Image|Config SHA256|Flow completed|Final stream present|Yosys control|Control cell\/pin findings|Other control findings|Suppressed control findings|Controlled edits caught|Setup worst slack|Hold worst slack|Setup TNS|Hold TNS|Setup violations|Hold violations|Max slew violations|Max cap violations|Max fanout violations|Area|Instances|DRC violations|Wire length): (.+)$/);
       if(kv){
         const [,k,v]=kv,st=/^(Setup|Hold|Max )/.test(k)?9:k==='DRC violations'?10:k==='Wire length'?8:5;
         observation(line,k,v,st);
         if((k==='Flow completed'||k==='Final stream present')&&v==='no')flagged('FLOW.INCOMPLETE',10,'Incomplete implementation evidence',x,'Inspect the flow log and missing outputs.',k);
         if(k==='Suppressed control findings'&&+v>0)issue('REF.LIMIT','review',5,f,line,'Control findings were suppressed',x,'Run with sufficient analysis capacity before scoring this case.');
         if(k==='Yosys control'&&v!=='accepted')issue('REF.CONTROL','review',5,f,line,'Yosys reference is inconclusive',x,'Resolve baseline linking issues before measuring the edited designs.');
         if(k==='Controlled edits caught'){
           const m=v.match(/^(\d+) of (\d+) evaluated \((\d+) attempted\)/);
           if(m&&(+m[1]!==+m[2]||+m[2]!==+m[3]||!+m[3]))issue('REF.COVERAGE','review',5,f,line,'Controlled edits missed or inconclusive',x,'Check individual cases in comparison.json.');
         }
         if(k==='Control cell/pin findings'&&+v>0)issue('REF.EXTRA','review',5,f,line,'Unexpected control findings',x,'Inspect design linkage and the library model.');
         if(st===9&&k.endsWith('violations')){
           const key=k.startsWith('Max ')?'drcTiming':k.split(' ')[0].toLowerCase();
           mark(key,f,line);
           if(parseFloat(v)>0)flagged('STA.COUNT',9,k+' · '+parseFloat(v),x,'Inspect the detailed timing report at the same corner.',k);
           return
         }
         if(st!==9&&st!==10)return;
       }else if(/^(Yosys |[a-f0-9]{6,}[ -]|v\d+\.)/.test(x)){observation(line,'Tool build',x,5);return}
     }
     const native=x.match(/^(tns|wns|worst slack)\s+(max|min)\s+([+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?)$/i);
     if(native){
       const kind=native[2].toLowerCase()==='max'?'setup':'hold',v=Number(native[3]);
       const label=(kind==='setup'?'Setup ':'Hold ')+(native[1].includes(' ')?'worst slack':native[1].toUpperCase());
       if(!isFinite(v))return;
       mark(kind,f,line);observation(line,label,native[3],9);
       if(v<0)flagged('STA.NEGATIVE',9,label+' below zero',x,'Review failed paths in the same corner and path group.',kind+'|'+(/tns/i.test(label)?'tns':'worst'));
       return
     }
     const countRow=x.match(/^(setup|hold|max slew|max fanout|max cap)\s+violation count\s+(\d+)$/i);
     if(countRow){
       const key=countRow[1].toLowerCase(),v=+countRow[2];
       const label=key[0].toUpperCase()+key.slice(1)+' violation count';
       mark(key.startsWith('max')?'drcTiming':key,f,line);observation(line,label,v,9);
       if(v>0)flagged('STA.COUNT',9,label+' · '+v,x,'Review timing and electrical constraints at the reported corner.',key);
       return
     }
     const sl=x.match(/^([+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?)\s+slack\s+\((MET|VIOLATED)\)$/i);
     if(sl){
       const kind=timing==='setup'||timing==='hold'?timing:'timing';
       if(kind!=='timing')mark(kind,f,line);
       if(seenTime++<30)measured(line,kind+' path slack',sl[1]+' (report units)',9);
       if(+sl[1]<0||sl[2].toUpperCase()==='VIOLATED')flagged('STA.VIOLATED',9,kind+' path reported violated',x,'Check the original path group. Repeated paths can appear in different report sections.',kind+'|native-path');
       return
     }
     const path=x.match(/^Path\s+\d+\s*:\s*(MET|VIOLATED)\s*\(\s*([+-]?(?:\d+\.?\d*|\.\d+))\s*(fs|ps|ns|us)\s*\)\s*(Setup|Hold)\b/i);
     if(path){
       const type=path[4].toLowerCase(),unit=path[3].toLowerCase(),value=+path[2],ns=value*({fs:1e-6,ps:.001,ns:1,us:1000})[unit];
       const st=pathStats.get(type)||{count:0,worst:Infinity};
       if(ns<st.worst)Object.assign(st,{worst:ns,line,raw:path[2]+' '+unit});
       st.count++;pathStats.set(type,st);timing=type;mark(type,f,line);
       if(st.count<=30)measured(line,type+' path slack',path[2]+' '+unit,9);
       if(value<0||/^violated$/i.test(path[1]))flagged(value<0?'STA.NEGATIVE':'STA.VIOLATED',9,type+' path reported violated',x,'Check this path and the analysis scenario.',type+'|genus');
       return
     }
     if(/^Module:\s+\S+/.test(x)){design=x.split(/\s+/)[1];return}
     if(/^Lint summary$/i.test(x)){lint=true;return}
     if(lint&&/^Total:\s*\d+$/i.test(x)){
       const count=+x.split(':')[1];observation(line,'Timing lint findings',count,9);mark('lint',f,line);
       if(count)flagged('RPT.TIMINGLINT',9,'Timing lint reported '+count+' issues',x,'Review unconstrained ports, clocks and invalid exceptions.','lint');
       lint=false;return
     }
     if(/^Instance\s+Module\s+Cell-Count\s+Cell-Area\s+Net-Area\s+Total-Area/i.test(x)){area=true;return}
     if(area){
       const a=x.split(/\s+/);
       if(a.length>=6&&a[0]===design&&/^\d+$/.test(a[2])&&isFinite(+a[5])){
         observation(line,'Synthesis cell count',+a[2],5);observation(line,'Total area (report units)',a[5],5);
         mark('synth',f,line);area=false;return
       }
     }
     if(/^Gate\s+Instances\s+Area\s+Library\b/i.test(x)){gateTable=true;return}
     if(gateTable&&/^(?:total|type)\b/i.test(x))gateTable=false;
     if(gateTable){
        const a=x.match(/^(\S+)\s+(\d+)\s+[\d.]+\s+(\S+)$/);
        if(a){gates.set(a[1],(gates.get(a[1])||0)+Number(a[2]));mark('synth',f,line);touched=true;return}
     }
     for(const m of x.matchAll(slack)){
       const v=+m[2];if(!isFinite(v))continue;
       const label=timing==='hold'?'Hold':timing==='setup'?'Setup':'Timing';
       if(timing==='setup'||timing==='hold')mark(timing,f,line);
       if(seenTime++<30)measured(line,label+' '+m[1],m[2]+' (report units)',9);
       if(v<0)flagged('STA.NEGATIVE',9,label+' '+m[1]+' below zero',x,'Identify the path group, mode and corner. Confirm clocks and exceptions before fixing data paths.',label+'|'+m[1].toLowerCase())
     }
     const row=x.match(/^([+-]?\d+(?:\.\d+)?)\s+([+-]?\d+(?:\.\d+)?)(?:\s|$)/);
     if(row&&/^wns(?:\s*\([^)]*\))?\s+tns/i.test(prev)&&(+row[1]<0||+row[2]<0))
       flagged('STA.NEGATIVE',9,'Negative timing summary',prev+' → '+x,'Inspect the setup and hold path reports for this scenario.','table');
     if(!/^[-= ]+$/.test(x))prev=x;
     if(/\bslack\b.*\(VIOLATED\)/i.test(x)&&!/-\s*[\d.]/.test(x))flagged('STA.VIOLATED',9,'Timing path reported violated',x,'Inspect the violating path and its constraints.','slack');
     // Read a structured test count before the generic status classifier.
     const failedTests=x.match(/\bfailed\s+tests?\s*[:=]\s*(\d[\d,]*)\b/i);
     if(failedTests){
       const n=Number(failedTests[1].replace(/,/g,''));
       mark('sim',f,line);observation(line,'Failed tests',n,2);
       if(n>0)flagged('RPT.FAIL',2,'Simulation reports '+n+' failed tests',x,'Check the failing tests and the run configuration.','sim');
     }
     const count=x.match(/(?:\b(?:violations?|errors?|mismatches|shorts|opens|failures|unrouted nets|unconstrained (?:paths|endpoints)|total results generated|failing points|unmatched points|uvm_(?:fatal|error))\b(?:\s*\([^)]*\))?\s*(?:[:=|]|is)?\s*([\d,]+))|(?:\b([\d,]+)\s+(?:unconstrained (?:paths|endpoints)|unrouted nets|(?:DRC |LVS |antenna |CDC |RDC |EM )?(?:errors?|violations?|mismatches|failing points))\b)/i);
     const total=count?Number((count[1]||count[2]).replace(/,/g,'')):null;
     if(total!==null&&!/\b(?:limit|threshold|maximum allowed|allowed)\b/i.test(x)){
       const ctx=/unconstrained/i.test(x)?tests.find(a=>a[0]==='uc'):context;
       const label=ctx?.[3]||'Reported',stage=ctx?.[2]??10;
       if(ctx)mark(ctx[0],f,line);
       const subset=/\b(?:waived|ignored|suppressed)\s+(?:(?:DRC|CDC|LVS|RDC)\s+)?(?:violations?|errors?|mismatches?)\b/i.test(x);
       const countOf=key=>{
         const rows=[...x.matchAll(new RegExp('\\b'+key+'\\s*[:=]?\\s*(\\d[\\d,]*)\\b|\\b(\\d[\\d,]*)\\s+'+key+'\\b','ig'))];
         return rows.length===1?Number((rows[0][1]||rows[0][2]).replace(/,/g,'')):null
       };
       const waived=countOf('waived'),open=countOf('unwaived');
       let remaining=total;
       if(subset&&!/\bunwaived\b/i.test(x)){
         observation(line,label+' excluded count',total,stage);
         note(f,'An excluded subset does not specify an outstanding count.');remaining=null
       }else if(/\bunwaived\s+(?:violations?|errors?)\b/i.test(x)&&!/\bwaived\b/i.test(x)){
         observation(line,label+' unwaived count',total,stage);
       }else if(/\b(?:waived|ignored|suppressed|unwaived)\b/i.test(x)){
         const unclear=subset||(/\bwaived\b/i.test(x)&&waived===null)||(/\bunwaived\b/i.test(x)&&open===null)||(waived===null&&open===null)||waived>total||open>total||
           (waived!==null&&open!==null&&waived+open!==total)||/\b(?:ignored|suppressed)\b/i.test(x);
         observation(line,label+' total count',total,stage);
         if(waived!==null)observation(line,label+' waived count',waived,stage);
         if(unclear){
           remaining=null;
           issue('RPT.WAIVER','review',stage,f,line,label+' waiver balance unclear',x,
             'Compare total, waived and unwaived counts in a single report section. Check the scope of the waiver.')
         }else{
           remaining=open??(total-waived);
           observation(line,label+' unwaived count',remaining,stage)
         }
       }
       if(remaining!==null)measured(line,label+' count',remaining,stage);
       if(remaining>0)flagged('RPT.'+(ctx?.[0]||'COUNT').toUpperCase(),stage,label+' · '+remaining+' reported',x,'Check the latest run, exact violation categories and applicable waivers. Review the original report.',ctx?.[0]||'count')
     }
     if(/^(?:\*\*)?\s*(?:error|fatal)(?:\s*:|\s+\[|\s+\()|^UVM_(?:ERROR|FATAL)\s+[@\w]/i.test(x)&&total===null)flagged('RPT.ERROR',context?.[2]??f.stage,'Tool error in the supplied log',x,'Resolve the first originating error and rerun the affected stage.',x.replace(/\d+/g,'@').slice(0,65));
     const statusText=x.replace(/\bfailed\s+tests?\s*[:=]\s*[\d,]+|\b(?:did|does|has|have)\s+not\s+fail(?:ed)?\b/ig,'');
     if(/\b(?:LVS|verification|simulation|equivalence|compare|formal(?:ity)?|DRC|CDC|RDC|ATPG|test|netlists?|circuits?|result|status)\b.{0,55}\b(?:fail(?:ed)?|incorrect|not equivalent|mismatch(?:ed)?|do not match|not matched)\b/i.test(statusText)&&!/\b(?:0|no)\s+(?:failed|mismatch|incorrect)|(?:mismatches?|failed)\s*[:=]\s*0\b/i.test(x)||
          (hint?.[0]==='lvs'&&/^\s*(?:#\s*)?INCORRECT\b/i.test(x))){
       if(context)mark(context[0],f,line);
       flagged('RPT.FAIL',context?.[2]??10,(context?.[3]||'Reported check')+' reports a failure',x,'Confirm report version and scope. Resolve the mismatch or failed check before accepting this run.',context?.[0]||'status')
     }
     for(const [key,re,k,stage]of targets){
       const m=x.match(re);if(!m||!Number.isFinite(+m[1]))continue;
       if(key==='Coverage (%)'&&/fault|toggle|branch|assertion|line coverage/i.test(x))continue;
       const u=(m[2]||'').toLowerCase();const value=+m[1]*({uw:.001,w:1000,v:1000,ps:.001}[u]||1);
       mark(k,f,line);if(k==='skew')mark('cts',f,line);
       measured(line,key.replace(/limit |Max /,''),+value.toPrecision(10),stage);
       if(!cats.has(key))cats.set(key,[]);if(cats.get(key).length<300)cats.get(key).push({f,line,value,stage})
     }
   });
   for(const [type,st] of pathStats){
      observation(st.line,type+' paths shown',st.count,9);
      observation(st.line,'Minimum shown '+type+' slack',st.raw,9);
   }
   if(gates.size)gateReports.push({f,gates});
   if(!touched)note(f,'No supported result pattern recognized. This report provides no automatic clearance.');
   if(!f.used.length&&hint)f.used.push(hint[2])
 }

 function makeFile(entry){
    const text=(entry.text||'').replace(/\r\n?/g,'\n').replace(/^\ufeff/,'');
    const path=entry.path,kind=entry.kind||classify(path);
    const f={path,kind,size:entry.size??text.length,stage:stages[kind]??0,used:[],notes:[],state:entry.skip?'Skipped':'Read'};
    if(entry.root)f.root=entry.root;
    if(opt.sourceOnly&&kind==='Report'){f.state='Skipped';f.notes.push('Excluded in inputs-only mode.');files.push(f);return}
    if(entry.skip){f.notes.push(entry.skip);files.push(f);return}
    if(entry.note)f.notes.push(entry.note);
    // A sparse line index avoids keeping a copy of each source line in memory.
    let idx=[0],num=1;
    for(let i=text.indexOf('\n');i!==-1;i=text.indexOf('\n',i+1))if(++num%128===1)idx.push(i+1);
    const start=n=>{if(n<1||n>num)return -1;let i=idx[Math.floor((n-1)/128)];for(let j=(n-1)%128;j>0;j--)i=text.indexOf('\n',i)+1;return i};
    Object.defineProperties(f,{
      text:{value:text},
      line:{value:pos=>{let l=0,r=idx.length;while(l+1<r){let m=(l+r)>>1;if(idx[m]<=pos)l=m;else r=m}
        let a=idx[l],n=l*128+1;for(let j=text.indexOf('\n',a);j>=0&&j<pos;j=text.indexOf('\n',j+1))n++;return n}},
      lines:{value:fn=>{let i=0,n=0;while(i<=text.length){let j=text.indexOf('\n',i);let end=j<0?text.length:j;if(end-i>16384)note(f,'Line processing truncated at 16,384 characters.');fn(text.slice(i,Math.min(end,i+16384)),++n,i);if(j<0)break;i=j+1}}},
      snippet:{value:line=>{const a=[];for(let n=Math.max(1,line-2);n<=Math.min(num,line+2);n++){const i=start(n);let j=text.indexOf('\n',i);if(j<0)j=text.length;a.push([n,text.slice(i,Math.min(i+320,j))+(j-i>320?'…':'')])}return a}}
    });
    f.lineCount=num;files.push(f);detect(f,path);
    if(!text.trim()&&kind!=='Stream'){f.state='Empty';issue('FILE.EMPTY','review',f.stage,f,1,'Empty input file','No text was available to inspect.','Check whether this is an intentional stub or an incomplete export.');return}
    try{
     if(kind==='Spec')readSpec(f);
     else if(['RTL','Netlist','Header','Testbench','VHDL'].includes(kind))hdl(f);
     else if(['Tcl','UPF','SDC','MMMC','Filelist'].includes(kind))constraints(f);
     else if(['LEF','Liberty','DEF','SPICE','Technology','SPEF','SDF','Stream','Activity'].includes(kind))physical(f,entry);
     else if(kind==='Report')report(f);
     else {f.state='Skipped';note(f,'Unsupported input type.')}
    }catch(e){f.state='Partial';note(f,'Parser interrupted. '+e.message.slice(0,100))}
 }
 records.forEach((entry,i)=>{progress(entry.path,i,records.length);makeFile(entry)});
 const specOnly=k=>{const a=specs.filter(x=>x.key===k);return new Set(a.map(x=>x.value)).size===1?a[0]:null};
 for(const k of new Set(specs.map(x=>x.key))){
    const a=specs.filter(x=>x.key===k),other=a.find(x=>x.value!==a[0].value);
    if(other&&k!=='Technology')issue('SPEC.CONFLICT','review',0,other.f,other.line,'Multiple values for '+k,a[0].value+' and '+other.value+' were found.','Separate clock domains, operating modes or revisions before comparing.',a[0]);
    if(!other)facts.push([k,a[0].value])
 }
 const profiles=new Map(),byName=new Map();
 for(const r of [...modules,...vhdl]){
   getMap(r.name,byName,r);
   const id=(r.type||'vhdl')+' '+r.name;
   if(profiles.has(id))issue('RTL.DUPMOD','review',r.f.stage,r.f,r.line,'Multiple definitions of '+r.name,'Two modules share a name within the same inferred view.','Check the compile list and distinguish RTL, mapped and simulation variants.',profiles.get(id));
   else profiles.set(id,r)
 }
 const usedCells=new Set(inst.filter(i=>i.parent.type!=='tb').map(i=>i.cell)),roots=[...byName.keys()].filter(n=>!usedCells.has(n)&&byName.get(n).some(x=>x.type!=='tb'));
 const desired=specOnly('Top'),topName=desired?.value||(roots.length===1?roots[0]:null);
 const tops=(byName.get(topName)||[]).filter(t=>t.type!=='tb'),top=tops.find(x=>x.type==='rtl')||tops[0];
 if(desired&&byName.size&&!top)issue('SPEC.TOP','review',0,desired.f,desired.line,'Requested top not found: '+desired.value,'No matching design unit in the supplied HDL.'+similar(desired.value,[...byName.keys()]),'Check the top name, file list and compile defines.');
 if(!desired&&roots.length>1){let t=byName.get(roots[0])[0];issue('RTL.ROOT','review',1,t.f,t.line,'More than one possible top',roots.slice(0,10).join(', '),'Enter the intended top in Project settings or supply a specification.')}
 if(topName)for(const x of designs)if(x.n!==topName)issue('LINK.DESIGN','review',x.f.stage,x.f,x.line,'Design identity differs: '+x.n,'Expected '+topName+' from '+(desired?'the requirements':'the inferred HDL root')+'.','Check block versus full-chip context and export revisions.',desired||top);
 if(top)for(const alt of tops.filter(t=>t!==top&&t.type!==top.type)){
    const missing=[...top.ports.keys()].filter(n=>!alt.ports.has(n));
    const extra=[...alt.ports.keys()].filter(n=>!top.ports.has(n));
    for(const [port,p] of top.ports){
      const q=alt.ports.get(port);if(!q)continue;
      const diff=[];
      if(p.dir&&q.dir&&p.dir!==q.dir)diff.push('direction '+p.dir+' vs '+q.dir);
      if(p.width!=null&&q.width!=null){
        if(p.width!==q.width)diff.push('width '+p.width+' vs '+q.width);
        if(p.range&&q.range&&(p.range[2]!==q.range[2]||p.range[3]!==q.range[3]))
          diff.push('bounds ['+p.range[2]+':'+p.range[3]+'] vs ['+q.range[2]+':'+q.range[3]+']');
        else if(!!p.range!==!!q.range&&p.width===q.width)diff.push('scalar vs packed port');
      }else note(alt.f,'Interface width could not be compared for all ports. Check elaborated types.');
      if(diff.length)issue('LINK.INTERFACE','review',5,alt.f,q.line,'Top port differs across views: '+port,
          diff.join(', ')+'.','Verify bit order, declared range, parameter overrides and intended port direction.',p,topName+'|'+port);
    }
    if(missing.length||extra.length)issue('LINK.INTERFACE','review',5,alt.f,alt.line,'Top interface changed across views',
      [missing.length?'Absent here: '+missing.slice(0,12).join(', '):'',extra.length?'Additional here: '+extra.slice(0,12).join(', '):''].filter(Boolean).join('. ')+'.',
      'Review bus expansion, renaming, scan ports and synthesis boundary changes.',top)
 }
 if(top)for(const r of portRefs){
    const name=r.p.replace(/\[\d+\]$/,''),p=top.ports.get(name);
    if(!p)issue('SDC.PORT','review',4,r.f,r.line,'Unresolved port '+r.p,'No matching port on '+topName+'.'+similar(name,[...top.ports.keys()]),'Check the SDC against the selected top and any port renaming.',top,r.p);
    else if((p.dir==='input'&&r.cmd==='set_output_delay')||(p.dir==='output'&&r.cmd==='set_input_delay'))
      issue('SDC.DIRECTION','review',4,r.f,r.line,r.cmd+' targets an '+p.dir+' port',r.p+' has the opposite direction in '+topName+'.','Align the delay constraint with the actual interface.',p);
    else if(r.p!==name){
      const index=+r.p.match(/\[(\d+)\]$/)[1];
      if(p.range?(index<p.range[0]||index>p.range[1]):p.width===1)
        issue('SDC.BIT','review',4,r.f,r.line,'Bit selection outside visible port '+r.p,p.range?'Declared indices span '+p.range[0]+' to '+p.range[1]+'.':'The visible port is scalar.','Check the elaborated bus range.',p)
    }
 }
 const port=specOnly('Clock port');
 if(port&&top&&!top.ports.has(port.value))issue('SPEC.CLOCKPORT','review',0,port.f,port.line,'Clock input missing from top',port.value+' is absent from '+topName+'.','Check the clock port name and top selection.',top);
 const period=specOnly('Period (ns)'),primary=clocks.filter(x=>!x.generated&&(!port||x.port===port.value));
 const tUnits=new Set([...units.values()].map(x=>x.v));
 if(tUnits.size>1){
   const a=[...units.values()],x=a.find(t=>t.v!==a[0].v);
   issue('LIB.TIMEUNIT','review',3,x.f,x.line,'Library time units differ',a[0].v+' and '+x.v+' are both present. Tools may normalize these values.','Verify scenario order and explicitly set the command time unit.',a[0])
 }
 if(period&&primary.length){
   if(new Set(primary.map(c=>c.port||c.name)).size>1)note(period.f,'Select a clock port to compare multiple clocks.');
   else for(const c of primary)if(c.period>0){
     const u=c.time||opt.timeUnit||(tUnits.size===1?[...tUnits][0]:'');
     const parts=u.match(/^(\d*\.?\d*)\s*(fs|ps|ns|us|ms|s)$/i);
     if(!parts){note(c.f,'Clock comparison skipped. Choose the SDC time unit or supply a Liberty time_unit.');continue}
     const value=c.period*(+parts[1]||1)*({fs:1e-6,ps:.001,ns:1,us:1e3,ms:1e6,s:1e9})[parts[2].toLowerCase()];
     if(Math.abs(value- +period.value)>Math.max(.000001,+period.value*.0001))
       issue('SDC.TARGET','review',4,c.f,c.line,'Clock period differs from target',String(+value.toPrecision(9))+' ns in constraints versus '+period.value+' ns requested. Time basis: '+u+'.','Confirm derating, selected mode and units. Review the create_clock period.',period)
   }
 }else if(port&&clocks.length&&clocks.some(c=>c.port)&&!primary.length)issue('SDC.CLOCKPORT','review',4,port.f,port.line,'No primary clock on '+port.value,'Clock constraints point to other visible ports.','Confirm virtual clocks, pin clocks and the selected mode.',clocks[0]);
 if(!clocks.length&&modules.some(m=>m.sequential)&&evidence.has('sdc')){
    const t=modules.find(m=>m.sequential);issue('SDC.NOCLOCK','review',4,t.f,t.line,'Sequential logic without a visible clock definition','Clocked RTL is present but no create_clock was resolved.','Add all applicable SDC or MMMC scripts and check generated clocks.')
 }
 const cn=new Set(clocks.map(c=>c.name));
 for(const a of clkRefs)if(!cn.has(a.n))issue('SDC.CLOCKREF','review',4,a.f,a.line,'Unknown clock '+a.n,'The referenced name was not found in static clock definitions.','Check generated clocks and externally sourced constraints.',null,a.n);
 const vv=new Set(views.filter(v=>!v.ref).map(v=>v.type+'|'+v.n));
 for(const v of views)if(v.ref&&!vv.has(v.type+'|'+v.n))issue('MMMC.REF','review',4,v.f,v.line,'Missing '+v.type+' '+v.n,'The referenced scenario object was not resolved.','Check order, spelling and external MMMC includes.',null,v.type+v.n);
 for(const p of powerRefs)if(!powerDomains.has(p.n))issue('UPF.DOMAIN','review',4,p.f,p.line,'Power domain not found: '+p.n,'Static power intent references an undeclared domain.','Review hierarchy and load the relevant parent power intent.');
 for(const [key,rows] of cats){
    const t=specOnly(key);if(!t)continue;
    for(const r of rows){
      if((key==='Coverage (%)'?r.value<+t.value:r.value> +t.value))
        issue('SPEC.METRIC','review',r.stage,r.f,r.line,key+' outside target','Measured '+(+r.value.toPrecision(8))+' against '+t.value+'.','Confirm the metric type, units, corner, mode and report revision.',t,key)
    }
 }
 const origin=techs.find(x=>x.f.kind==='Spec')||techs[0];
 if(origin)for(const t of techs)if(t.n!==origin.n)issue('PDK.NODE','review',3,t.f,t.line,'Different technology labels',origin.n+' nm and '+t.n+' nm are both indicated by names or fields. This is a hint, not a process identification.','Verify the foundry, exact process option, metal stack and library release.',origin,t.n);
 if(origin)facts.push(['Node hints',[...new Set(techs.map(t=>t.n+' nm'))].join(', ')]);
 if(tUnits.size)facts.push(['Liberty time',[...tUnits].join(', ')]);
 for(const d of defs){
   if(d.units>0)for(const u of dbus)if(u.v%d.units!==0)issue('DEF.UNITS','review',6,d.f,d.line,'Incompatible LEF and DEF scales','LEF '+u.v+' is not an integer multiple of DEF '+d.units+' database units per micron.','Confirm these files belong together and export compatible scales. Different scales can be valid.',u,u.v+'');
   if(macros.size)for(const c of d.components.values())if(!macros.has(c.n))issue('DEF.MACRO','review',6,d.f,c.line,'No LEF abstract for '+c.n,'Component '+c.id+' uses this master.','Add the correct macro LEF for this design.',null,c.n);
   if(top&&d.pins.size)for(const [n,t] of d.pins){
     if(!top.ports.has(n.replace(/\[\d+\]$/,''))&&!/^(?:vdd|vss|vcc|gnd|vpb|vnb|vccd|vssd)\w*/i.test(n))issue('DEF.PORT','review',6,d.f,t.line,'DEF pin absent from HDL: '+n,'This pin is absent from the selected top.','Check scan or power pins, port renaming and bus syntax.',top)
   }
 }
 for(const [items,dict,code,what]of [[siteRefs,sites,'LEF.SITE','site'],[layerRefs,layers,'LEF.LAYER','layer']])
    if(dict.size)for(const r of items)if(!dict.has(r.n))issue(code,'review',r.stage,r.f,r.line,'Unknown '+what+' '+r.n,'No such '+what+' appears in the supplied technology views.','Verify matching technology LEF and naming conventions.',null,r.n);
 const limits=new Set(),libNames=[...libs.keys()],macroNames=[...macros.keys()];
 // Reconcile only a single matching pair. Multiple corners or runs need separate scans.
 const rawReports=files.filter(x=>x.state==='Read'&&x.kind==='Report');
 const orfsText=rawReports.filter(x=>/(?:^|\/)(?:6_finish|6_finish_report|final-timing)\.rpt(?:\.gz)?$/i.test(x.path));
 const orfsJson=rawReports.filter(x=>/(?:^|\/)(?:6_report|6_finish|finish)\.json(?:\.gz)?$/i.test(x.path));
 if(orfsText.length===1&&orfsJson.length===1){
    const f=orfsText[0],g=orfsJson[0];
    let agree=0,total=0;
    for(const label of ['Setup worst slack','Setup TNS','Setup violation count','Hold violation count','Max slew violation count','Max cap violation count','Max fanout violation count']){
      const a=toolEvidence.filter(x=>x.file===f.path&&x.label===label);
      const b=toolEvidence.filter(x=>x.file===g.path&&x.label===label);
      if(a.length!==1||b.length!==1)continue;
      const v=a[0].value.match(/^[-+]?\d+(?:\.(\d+))?$/);if(!v)continue;
      const tol=label.endsWith('count')?0:0.5*10**(-(v[1]?.length||0))+1e-10;
      total++;
      if(Math.abs(+a[0].value- +b[0].value)<=tol)agree++;
      else issue('RPT.DISAGREE','review',9,f,a[0].line,label+' differs across reports',
         a[0].value+' shown in the text and '+b[0].value+' in the metrics JSON. The difference exceeds the displayed precision.',
         'Verify that these files share a run, corner, mode and units before comparing values.',{f:g,line:b[0].line});
    }
    if(total)toolEvidence.unshift({file:f.path,line:1,label:'Text / JSON agreement',value:agree+' of '+total+' compared · '+(7-total)+' unavailable',stage:9});
    if(total!==7)note(f,'Not all seven comparison fields are uniquely readable.');
 }else if(orfsText.length&&orfsJson.length)note(orfsText[0],'Multiple possible timing pairs. Compare one run and corner at a time.');
 const missingViews=new Map(),mappedCounts=new Map();
 for(const c of clocks){
   const time=/^(\d+(?:\.\d+)?)?(fs|ps|ns|us)$/i.exec(c.time||opt.timeUnit||'');
   if(!c.generated&&time&&c.period>0&&toolEvidence.length<1000)
     toolEvidence.push({file:c.f.path,line:c.line,label:'SDC period · '+c.name,value:+(c.period*(+time[1]||1)*({fs:1e-6,ps:.001,ns:1,us:1000})[time[2].toLowerCase()]).toPrecision(10)+' ns',stage:4});
 }
 for(const i of inst){
   if(i.parent.type==='tb')continue;
   const targets=(byName.get(i.cell)||[]).filter(o=>o.type!=='tb'),lib=libs.get(i.cell)?.[0],macro=macros.get(i.cell)?.[0];
   const mapped=i.parent.type==='gate'||!!macro||!!lib;
   if(mapped)mark('gate',i.f,i.line,i.cell);
   if(i.parent.type==='gate'&&!targets.length)mappedCounts.set(i.cell,(mappedCounts.get(i.cell)||0)+i.count);
   if(!targets.length&&!lib&&!macro&&!subckts.has(i.cell.toLowerCase())){
      if(mapped&&!libs.size&&!macros.size&&!subckts.size){
        if(!missingViews.has(i.f))missingViews.set(i.f,[]);
        missingViews.get(i.f).push(i);continue
      }
      if(limits.size<50&&!limits.has(i.cell)){limits.add(i.cell);
       issue('NET.UNRESOLVED','review',mapped?5:1,i.f,i.line,'Unresolved design unit '+i.cell,i.id+' instantiates this type '+i.count+' time(s) in '+i.parent.name+'.'+similar(i.cell,[...byName.keys(),...libNames,...macroNames]),'Include the correct HDL, hard macro or library view. Check black boxes and mapping.',null,i.cell)}
      else if(!limits.has(i.cell))hidden++;
      continue
   }
   if(!targets.length&&macro&&!lib&&libs.size)issue('NET.LIB','review',5,i.f,i.line,'No timing view for '+i.cell,'A physical abstract exists without a matching Liberty cell.','Include the correct PVT timing library or review the black-box model.',macro,i.cell);
   if(!targets.length&&lib&&!macro&&macros.size)issue('NET.LEF','review',5,i.f,i.line,'No physical view for '+i.cell,'A timing cell exists without a matching LEF macro.','Provide the matching LEF abstract for implementation.',lib,i.cell);
   const known=targets.find(m=>m.type===i.parent.type)||targets[0];
   if(i.positional.length){
     if(known&&!known.conditional&&targets.length===1){
       for(const site of i.positional)if(site.positions>known.ports.size)
        issue('NET.ARITY','review',mapped?5:1,i.f,site.line,'Too many positional ports on '+site.id,
          'The instance has '+site.positions+' connections. '+i.cell+' has '+known.ports.size+' visible ports.',
          'Check module order and expand macros before elaboration.',known,site.occurrence);
     }else note(i.f,'Positional pin order requires an unambiguous HDL module.');
   }
   const logical=libs.get(i.cell)||[],physical=macros.get(i.cell)||[];
   if(logical.some(v=>!v.pins.size)||physical.some(v=>!v.pins.size))note(i.f,'Some pin lists could not be verified because a supplied view has no readable pins.');
   for(const [pin,sites] of i.pins){
     // A physical-only supply is allowed. A signal must be present in each relevant view.
     const supply=physical.some(v=>v.pins.get(pin)?.pg)||logical.some(v=>v.pins.get(pin)?.pg);
     const absent=[];
     if(known&&!known.ports.has(pin)&&!supply)absent.push(['HDL',known,known.ports]);
     if(supply&&logical.some(v=>v.pins.has(pin)&&!v.pins.get(pin).pg)&&physical.some(v=>v.pins.get(pin)?.pg))
       issue('LIB.SUPPLY','review',3,i.f,sites[0].line,'Inconsistent supply role for '+i.cell+'.'+pin,
         'LEF labels a supply pin that Liberty lists as a signal.','Review power pin associations and pin naming.',lib);
     if(!supply){
       const timing=logical.find(v=>v.pins.size&&!v.pins.has(pin));
       if(timing)absent.push(['Liberty',timing,timing.pins]);
       const layout=physical.find(v=>v.pins.size&&!v.pins.has(pin)&&![...v.pins.keys()].some(k=>k.startsWith(pin+'[')));
       if(layout)absent.push(['LEF',layout,layout.pins]);
     }
     if(!absent.length)continue;
     const [,where,look]=absent[0],views=absent.map(v=>v[0]).join(', '),hint=similar(pin,[...look.keys()]);
     for(const p of sites)issue('NET.PIN','review',mapped?5:1,i.f,p.line,'Pin '+pin+' missing on '+i.cell,
       'Instance '+p.id+' refers to a pin absent from '+views+'.'+hint,'Review port spelling, bus notation and the cell revision.',where,p.occurrence+'|'+pin)
   }
 }
 for(const [n,group]of libs){
    const lib=group[0],macro=macros.get(n)?.[0];
    if(!macro||!macro.pins.size)continue;
    for(const [name,p]of lib.pins){
      if(p.pg)continue;
      const q=macro.pins.get(name);
      if(q&&p.dir&&q.dir&&p.dir!==q.dir&&['input','output','inout'].includes(p.dir)&&['input','output','inout'].includes(q.dir))
        issue('LIB.DIRECTION','review',3,p.f,p.line,n+'.'+name+' direction mismatch','Liberty declares '+p.dir+' and LEF declares '+q.dir+'.','Compare the logical function and physical view from the same release.',q);
      if(!q&&!name.includes('[')&&![...macro.pins.keys()].some(x=>x.startsWith(name+'[')))issue('LIB.PIN','review',3,p.f,p.line,n+'.'+name+' absent from LEF','This non-power timing pin has no matching physical pin.','Review bus conventions and special logical pins before replacing the abstract.',macro)
    }
 }
 // Resolve literal references within the supplied inventory, never the host filesystem.
 const normalizePath=name=>{
   const out=[];
   for(const part of name.replace(/\\/g,'/').split('/')){
     if(!part||part==='.')continue;
     if(part==='..'&&out.length&&out.at(-1)!=='..')out.pop();else out.push(part)
   }
   return out.join('/')
 };
 const paths=new Map(),baseNames=new Map();
 for(const f of files){
   const path=normalizePath(f.path);getMap(path,paths,f);getMap(path.split('/').pop(),baseNames,f)
 }
 for(const r of refs){
   const p=normalizePath(r.path),base=p.split('/').pop(),folder=r.f.path.replace(/\\/g,'/').split('/').slice(0,-1);
   const absolute=/^(?:[A-Za-z]:)?[\\/]/.test(r.path);
   const matches=new Set(),candidates=baseNames.get(base)||[];
   const add=path=>{for(const entry of paths.get(normalizePath(path))||[])matches.add(entry)};
   if(absolute){
     const root=normalizePath(opt.projectRoot||'');
     if(root&&p.startsWith(root+'/'))add(p.slice(root.length+1));
     else if(!root&&candidates.length===1&&candidates[0].path===base){
       note(r.f,'Absolute path could not be verified without a declared root.');add(base)
     }
   }else{
     const archive=folder.findLastIndex(n=>/\.zip$/i.test(n));
     const prefix=archive>=0?folder.slice(0,archive+1):r.f.root?[r.f.root]:[];
     add([...prefix,p].join('/'));
     add([...folder,p].join('/'))
   }
   if(matches.size>1||(!matches.size&&candidates.length>1))
      issue('PATH.AMBIGUOUS','review',r.f.stage,r.f,r.line,'Multiple candidate files: '+base,'More than one selected file could match '+r.path+'.','Confirm search order and active library version.',null,p);
   else if(!matches.size)issue('PATH.MISSING','review',r.f.stage,r.f,r.line,'Referenced path not supplied: '+p,r.path+' does not resolve in the project or referencing directory.'+(candidates.length?' A different path shares this filename.':''),'Verify execution directory, include search paths and file selection.',null,p);
   else{
     const [target]=matches;
     if(target.state!=='Read'||target.notes.some(n=>/no complete module|no liberty|no supported|unsupported input/i.test(n)))
       issue('PATH.UNREAD','review',r.f.stage,r.f,r.line,'Reference could not be checked: '+p,target.path+' is present but its content was unavailable or incomplete.','Load a readable text view and check the file status.',null,p)
   }
 }
 for(const [f,items] of missingViews){
    const names=[...new Set(items.map(i=>i.cell))],n=items.reduce((a,i)=>a+i.count,0);
    issue('NET.VIEWS','review',5,f,items[0].line,'Missing definitions for '+names.length+' mapped cell types',
      n+' instances cannot be linked. No cell library or macro views were supplied. Examples include '+names.slice(0,5).join(', ')+'.',
      'Load matching Liberty, LEF or module definitions. A synthesis count alone cannot validate pins or behavior.');
    note(f,'Pin checks incomplete. Unverified types include '+names.slice(0,50).join(', ')+(names.length>50?' …':''));
 }
 if(gateReports.length===1&&mappedCounts.size&&modules.filter(x=>x.type==='gate').length===1){
   const {f,gates}=gateReports[0];
   const all=new Set([...mappedCounts.keys(),...gates.keys()]);
   const diff=[...all].filter(k=>mappedCounts.get(k)!==gates.get(k));
   const line=f.line(f.text.search(/Gate\s+Instances\s+Area\s+Library/i));
   toolEvidence.push({file:f.path,line,stage:5,label:'Netlist / report counts by cell type',value:(all.size-diff.length)+' of '+all.size+' match'});
   if(diff.length)issue('SYN.COUNTS','review',5,f,line,'Cell counts differ for '+diff.length+' types',
      diff.slice(0,5).map(k=>k+' (netlist '+(mappedCounts.get(k)||0)+', report '+(gates.get(k)||0)+')').join(', '),
      'Check hierarchy, parser coverage and design revisions. Use a flat mapped design and matching gate report.');
 }
 facts.push(['Design units',modules.length+vhdl.length],['Timing cells',libs.size],['Physical macros',macros.size],['Technology layers',layers.size],['Sites',sites.size],['Clock definitions',clocks.length],['Analysis views',views.filter(v=>!v.ref&&v.type==='analysis_view').length]);

// Directed, module-local dependency graph. Project files are never executed.
 // Do not infer arcs through sequential primitives or unknown black boxes.
 for(const rec of modules){
   if(rec.type==='tb')continue;
   const f=rec.f,adj=new Map(),writers=new Map();
   let arcs=0;
   function edge(a,b,line,gate){
     if(arcs>=180000){note(f,'Structural graph truncated at 180,000 edges.');return}
     if(!adj.has(a))adj.set(a,[]);
     adj.get(a).push({b,line,gate});arcs++
   }
   for(const [a,b,line] of rec.arcs||[])edge(a,b,line,'');
   for(const c of rec.cells||[]){
     const cells=libs.get(c.cell);
     if(!cells||cells.some(x=>x.sequential))continue;
     const model=cells[0];
     for(const [key,out]of model.pins){
       if(out.dir!=='output'||!out.fn||out.pg||!c.nets.has(key))continue;
       const driver=c.nets.get(key),prev=writers.get(driver);
       if(prev&&prev.id!==c.id)issue('NET.DRIVERS','review',5,f,c.line,'Shared cell output net '+driver,prev.id+' and '+c.id+' appear to drive the same net in '+rec.name+'.','Check tri-state enables, hierarchy and library direction.',prev,rec.name+':'+driver);
       writers.set(driver,{f,line:c.line,id:c.id});
       if(cells.some(x=>x.pins.get(key)?.fn!==out.fn))continue;
       for(const field of new Set(out.fn.match(/[a-zA-Z_][\w$]*/g)||[])){
         if(model.pins.get(field)?.dir==='input'&&c.nets.has(field))edge(driver,c.nets.get(field),c.line,c.id)
       }
     }
   }
   const status=new Map(),path=new Map();
   for(const a of adj.keys()){
     if(status.has(a))continue;
     const pending=[{n:a,i:0}];path.set(a,0);status.set(a,1);
     while(pending.length){
       const node=pending.at(-1),list=adj.get(node.n);
       if(!list||node.i===list.length){status.set(node.n,2);path.delete(node.n);pending.pop();continue}
       const e=list[node.i++],b=e.b;
       if(status.get(b)===1){
         const j=path.get(b),chunk=pending.slice(j,j+12).map(p=>p.n);
         const sample=pending.length-j>12?chunk.join(' → ')+' → … → '+b:[...chunk,b].join(' → ');
         const arc=adj.get(b)?.[pending[j].i-1];
         issue('RTL.LOOP','review',rec.type==='gate'?5:1,f,e.line,'Possible combinational loop in '+rec.name,'Dependency cycle: '+sample+'. Simple assignments and known Liberty output functions only.','Trace the cycle in the elaborated design. Confirm mode constraints and intended feedback before changing RTL.',arc&&arc.line!==e.line?{f,line:arc.line}:null,rec.name+':'+b)
       }else if(!status.has(b)){
          status.set(b,1);path.set(b,pending.length);pending.push({n:b,i:0})
       }
     }
   }
   rec.arcs=null;rec.cells=null;
 }
 for(const [n,group] of libs){
   const head=group[0];if(group.length<2||!head.pins.size)continue;
   for(const other of group.slice(1)){
     if(!other.pins.size)continue;
     const mismatch=[...head.pins].find(([name,p])=>!p.pg&&(!other.pins.has(name)||(p.dir&&other.pins.get(name).dir&&p.dir!==other.pins.get(name).dir)));
     if(mismatch)issue('LIB.CORNER','review',3,other.f,other.line,'Inconsistent interface for '+n,'Pin '+mismatch[0]+' is absent or has a different direction between Liberty views.','Match the same cell release, pin naming and operating corners before assembling the library set.',head,n)
   }
 }

 const sort={error:0,review:1};
 issues.sort((a,b)=>sort[a.level]-sort[b.level]||a.stage-b.stage||a.file.localeCompare(b.file)||a.line-b.line);
 const flow=Flow.map(st=>({...st,needs:st.needs.map(([k,label])=>({k,label,src:evidence.get(k)||[]})),errors:issues.filter(x=>x.stage===st.id&&x.level==='error').length,reviews:issues.filter(x=>x.stage===st.id&&x.level==='review').length}));
 const incomplete=files.filter(f=>!(opt.sourceOnly&&f.kind==='Report')&&
   (f.state!=='Read'||f.notes.some(n=>/limited to|truncated|exceeded|could not|unsupported|no complete module|no supported|no liberty|replaced some|requires? elaboration|incomplete|read together|unambiguous HDL|does not specify/i.test(n))));
 const coverage={status:incomplete.length||hidden||!files.some(f=>f.state==='Read')?'incomplete':'processed',
   limitedFiles:incomplete.map(f=>f.path),suppressed:hidden,scope:'Visible static checks only. Missing stage evidence is reported separately.'};
 return {version:'1.2',coverage,toolEvidence,files:files.map(f=>({...f})),flow,issues,hidden,facts,metrics:metrics.slice(0,100),specs:specs.slice(0,120).map(({f,line,key,value})=>({file:f.path,line,key,value})),summary:{top:topName||'Not resolved',nodes:[...new Set(techs.map(t=>t.n))],modules:modules.length,cells:libs.size,macros:macros.size,clocks:clocks.length,instances:inst.reduce((a,i)=>a+i.count,0),errors:issues.filter(x=>x.level==='error').length,reviews:issues.filter(x=>x.level==='review').length}};
}
if(typeof module!=='undefined'&&module.exports)module.exports={analyze,classify,Flow};
