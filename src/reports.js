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
   let prev='';
   const measured=(line,label,value,stage)=>{
     if(metrics.length<1000)metrics.push({file:f.path,line,label,value:String(value),stage});touched=true
   };
   f.lines((s,line)=>{
     if(!s.trim())return;
     const x=s.trim().slice(0,2400),clean=x.replace(/_/g,' ');
     const matches=tests.filter(t=>t[1].test(clean));
     if(/\b(?:setup|path type\s*:\s*max)\b/i.test(clean))timing='setup';
     if(/\b(?:hold|path type\s*:\s*min)\b/i.test(clean))timing='hold';
     if(/\b(?:actual|target|limit|period)\b/i.test(x)&&/^\s*#/.test(s))return;
     const result=/[:=]\s*[-+\d]|(?:pass(?:ed)?|fail(?:ed)?|clean|correct|incorrect|match(?:ed)?|mismatch(?:ed)?|violated|verified|wns|tns|slack|successful(?:ly)?)\b|\d+\s+(?:errors|violations|warnings)/i.test(x);
     if(result)for(const [key]of matches){mark(key,f,line);touched=true}
     const context=matches.find(m=>m[0]!=='cov')||hint;
     function flagged(code,stage,title,detail,fix,key){issue(code,'error',stage,f,line,title,'Report evidence: '+detail,fix,null,key);touched=true}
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
     const count=x.match(/(?:\b(?:violations?|errors?|mismatches|shorts|opens|failures|unrouted nets|unconstrained (?:paths|endpoints)|total results generated|failing points|unmatched points|uvm_(?:fatal|error))\b(?:\s*\([^)]*\))?\s*(?:[:=|]|is)?\s*([\d,]+))|(?:\b([\d,]+)\s+(?:unconstrained (?:paths|endpoints)|unrouted nets|(?:DRC |LVS |antenna |CDC |RDC |EM )?(?:errors?|violations?|mismatches|failing points))\b)/i);
     const total=count?Number((count[1]||count[2]).replace(/,/g,'')):null;
     if(total!==null&&!/\b(?:waived|ignored|suppressed|allowed|limit|threshold|maximum allowed)\b/i.test(x)){
       let ctx=/unconstrained/i.test(x)?tests.find(a=>a[0]==='uc'):context;
       if(ctx)mark(ctx[0],f,line);
       measured(line,(ctx?.[3]||'Reported')+' count',total,ctx?.[2]??10);
       if(total>0)flagged('RPT.'+(ctx?.[0]||'COUNT').toUpperCase(),ctx?.[2]??10,(ctx?.[3]||'Report')+' · '+total+' reported',x,'Check the latest run, exact violation categories and applicable waivers. Review the original report.',ctx?.[0]||'count')
     }
     if(/^(?:\*\*)?\s*(?:error|fatal)(?:\s*:|\s+\[|\s+\()|^UVM_(?:ERROR|FATAL)\s+[@\w]/i.test(x)&&total===null)flagged('RPT.ERROR',context?.[2]??f.stage,'Tool error in the supplied log',x,'Resolve the first originating error and rerun the affected stage.',x.replace(/\d+/g,'@').slice(0,65));
     if(/\b(?:LVS|verification|simulation|equivalence|compare|formal(?:ity)?|DRC|CDC|RDC|ATPG|test|netlists?|circuits?|result|status)\b.{0,55}\b(?:fail(?:ed)?|incorrect|not equivalent|mismatch(?:ed)?|do not match|not matched)\b/i.test(x)&&!/\b(?:0|no)\s+(?:failed|mismatch|incorrect)|(?:mismatches?|failed)\s*[:=]\s*0\b/i.test(x)||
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
   if(!touched)note(f,'No supported result pattern recognized. This report provides no automatic clearance.');
   if(!f.used.length&&hint)f.used.push(hint[2])
 }
