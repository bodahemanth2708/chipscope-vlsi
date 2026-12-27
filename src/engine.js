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
 /* PARSERS */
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
 /* CROSS */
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
