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
