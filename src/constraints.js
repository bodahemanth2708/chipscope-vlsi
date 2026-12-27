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
