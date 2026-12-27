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
