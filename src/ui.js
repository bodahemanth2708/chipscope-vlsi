'use strict';
const $=id=>document.getElementById(id),esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;',"'":'&#39;'}[c]));
const icon=n=>'<svg class="ico" aria-hidden="true"><use href="#'+n+'"/></svg>';
document.querySelectorAll('[data-icon]').forEach(e=>e.innerHTML=icon(e.dataset.icon));
const flow=bundle.Flow;
let measuredDemo=false;
let last=null,items=[],result=null,worker=null,example=false,stage='',tab='Findings',selected=-1,labels={},cfg={target:'',timeUnit:''},limit=100;
const tabs=['Findings','Stage coverage','Files','Design data','Tool evidence'];
const pathEnd=p=>p.split('/').pop(),tag=(text,cls='')=>'<span class="tag '+cls+'">'+esc(text)+'</span>';
const matches=(text,q)=>String(text).toLowerCase().includes(q);
const size=x=>x>=1048576?(x/1048576).toFixed(1)+' MiB':x>=1024?(x/1024).toFixed(1)+' KiB':x+' B';
function modal(title,html){$('title').textContent=title;$('dialogBody').innerHTML=html;if(!$('modal').open)$('modal').showModal()}
function state(s){['home','busy','result'].forEach(id=>$(id).hidden=id!==s);$('export').hidden=s!=='result';$('clear').hidden=s!=='result';$('crumb').textContent=s==='home'?'No project loaded':s==='busy'?'Scanning locally':(measuredDemo?'Public '+measuredDemo+' measurement':example?'Example project':'Project workspace')+'  /  '+result.files.length+' entries'}
function nav(){
 $('nav').innerHTML='<button data-do="all" class="'+(!stage?'active':'')+'">'+icon('scan')+'Project overview</button><div class="sect">DESIGN FLOW</div>'+flow.map((a,i)=>{
  const s=result?.flow[i],n=s?s.errors+s.reviews:0;
  return '<button data-do="stage" data-n="'+i+'" class="'+(stage===String(i)?'active':'')+'"><span class="idx">'+String(i+1).padStart(2,'0')+'</span>'+a.short+(s?(n?'<span class="cnt '+(s.errors?'red':'')+'">'+n+'</span>':'<span class="dot '+(s.needs.some(n=>n.src.length)?'':'none')+'"></span>'):'')+'</button>'
 }).join('')
}
$('stage').innerHTML='<option value="">All stages</option>'+flow.map(x=>'<option value="'+x.id+'">'+x.short+'</option>').join('');
function scan(){
 if(!items.length&&!cfg.target){reset();return}
 if(worker)worker.terminate();
 state('busy');$('busyText').textContent='Preparing files…';$('bar').value=0;
 const url=URL.createObjectURL(new Blob([bundle.worker],{type:'text/javascript'}));worker=new Worker(url);URL.revokeObjectURL(url);
 const which=worker;
 function fail(msg){if(worker!==which)return;cancel();modal('Scan interrupted','<p>'+esc(msg)+'</p><p>Try a smaller set of files or open the downloaded app directly in current Chrome or Edge.</p>')}
 worker.onerror=e=>fail(e.message||'This browser could not start the local checker.');
 worker.onmessage=e=>{
   if(worker!==which)return;
   const d=e.data;
   if(d.error)return fail(d.error);
   if(d.progress){$('busyText').textContent=d.progress;$('bar').value=100*(d.i+1)/d.n;return}
   last={items,cfg,example,measuredDemo};result=d.report;result.mode=cfg.sourceOnly?'Inputs only':'Inputs and reports';worker.terminate();worker=null;labels={};selected=-1;stage='';$('stage').value='';$('search').value='';$('severity').value='';limit=100;
   tab=measuredDemo?'Tool evidence':result.issues.length?'Findings':result.toolEvidence.some(x=>!x.label.startsWith('SDC period'))&&result.files.some(x=>x.kind==='Report'&&x.state==='Read')?'Tool evidence':'Stage coverage';
   state('result');draw()
 };
 worker.postMessage({items:cfg.target?[{path:'Project settings.spec',text:cfg.target},...items]:items,opt:{timeUnit:cfg.timeUnit,sourceOnly:cfg.sourceOnly}})
}
function cancel(){if(worker)worker.terminate();worker=null;if(last){items=last.items;cfg=last.cfg;example=last.example;measuredDemo=last.measuredDemo}else{items=[];cfg={target:'',timeUnit:''};example=false}state(result?'result':'home');nav()}
function reset(){measuredDemo=false;last=null;for(const key of ['dialogBody','stats','project','notice','busyText','content','tabs','designLabel'])$(key).replaceChildren();$('search').value='';items=[];example=false;result=null;stage='';labels={};cfg={target:'',timeUnit:''};cancel()}
function add(files){
 if(!files.length)return;
 if(example){items=[];example=false;measuredDemo=false}
 const map=new Map(items.map(e=>[e.path,e]));
 for(const file of files){
   let path=file.webkitRelativePath||file.name;map.set(path,{path,blob:file})
 }
 items=Array.from(map.values());scan()
}
function draw(){
 nav();const r=result,s=r.summary;
 $('project').textContent=s.top==='Not resolved'?(measuredDemo?(measuredDemo==='Ibex'?'Ibex · SKY130 HD':'GCD · Nangate45'):example?'Example project':'Project review'):s.top;
 $('designLabel').textContent=(example?'SAMPLE':'LOCAL')+(cfg.sourceOnly?' / INPUTS ONLY':'')+'   /   '+(s.nodes.length?s.nodes.join(' · ')+' nm hint':'node unknown')+'   /   '+s.clocks+' clock'+(s.clocks===1?'':'s');
 const missed=r.flow.flatMap(x=>x.needs).filter(x=>!x.src.length).length,skip=r.files.filter(f=>['Skipped','Partial','Inventory','Header only','Empty'].includes(f.state)).length;
 $('stats').innerHTML=[[s.errors,'Errors','err','errors'],[s.reviews,'To review','warn','reviews'],[missed,'Evidence gaps','','gaps'],[r.files.length,'Input entries','','inventory']].map(([n,t,c,a])=>'<button data-do="'+a+'" class="stat '+c+'"><strong>'+n+'</strong><span>'+t+'</span></button>').join('');
 $('notice').textContent=[r.coverage?.status==='incomplete'?'Incomplete scan. Some inputs or checks were limited. Review Files and stage coverage before relying on a zero count.':'',measuredDemo?'Public report excerpts from run 52045429959. Matching text and JSON confirm the reported values. Errors count individual report entries, so one violation can appear in both files.':'',skip?skip+' entries had limited or no content checks. See Files.':'',r.hidden?r.hidden+' additional finding occurrences were suppressed by display limits. Narrow the input set.':'',r.files.some(f=>f.state==='Read'&&f.notes.length)?'Some inputs have parser notes in Files.':'',r.files.some(f=>f.path==='Project settings.spec')?'Project settings were included in this run.':''].filter(Boolean).join(' ');
 $('tabs').innerHTML=tabs.map((n,i)=>'<button data-do="tab" data-n="'+i+'" class="'+(n===tab?'sel':'')+'">'+n+'</button>').join('');
 $('severity').hidden=tab!=='Findings';$('stage').value=stage;
 $('search').placeholder=['Find a rule, file or signal…','Filter evidence…','Search paths and formats…','Find a metric or target…','Find a measured result.'][tabs.indexOf(tab)];
 render()
}
function codeBox(a){
 if(!a)return '';
 return '<div class="codeTitle">'+esc(a.file)+' · '+a.line+'</div><div class="codeblock">'+a.context.map(([n,t])=>'<div class="'+(n===a.line?'hl':'')+'"><b>'+n+'</b>'+esc(t)+'</div>').join('')+'</div>'
}
const label=(i)=>labels[i]==='confirmed'?'Confirmed':labels[i]==='false'?'False alarm':'Unreviewed';
function detail(i){
 const x=result.issues[i];if(!x)return;
 $('detail').innerHTML='<div>'+tag(x.level==='error'?'Error':'Review',x.level)+'<span class="rule">'+esc(x.code)+' · '+flow[x.stage].short+' · '+x.origin+'</span></div><h3>'+esc(x.title)+'</h3><p>'+esc(x.why)+'</p>'+codeBox(x)+(x.related?'<div class="cap">Related evidence</div>'+codeBox(x.related):'')+'<div class="cap">Next check</div><p>'+esc(x.fix)+'</p>'+(x.hits>1?'<p>'+x.hits+' grouped observations. First location shown.</p>':'')+'<label for="verdict" class="cap">Engineering review</label><select id="verdict"><option value="">Unreviewed</option><option value="confirmed">Confirmed finding</option><option value="false">False alarm</option></select>';
 $('verdict').value=labels[i]||'';
 $('verdict').onchange=e=>{labels[i]=e.target.value;const row=$('issue'+i);if(row)row.querySelector('.ver').innerHTML=labels[i]?tag(label(i),labels[i]==='false'?'none':''):'';if($('severity').value&&['confirmed','pending','false'].includes($('severity').value))render()}
}
function empty(t,p){return '<div class="panel empty"><b>'+t+'</b>'+p+'</div>'}
function more(n){return n>limit?'<button class="more" data-do="more">Show more ('+(n-limit)+')</button>':''}
function render(){
 const q=$('search').value.trim().toLowerCase(), sev=$('severity').value,box=$('content'),r=result;
 let keep=n=>stage===''||+stage===n;
 if(tab==='Findings'){
   const ids=[];r.issues.forEach((x,i)=>{if(keep(x.stage)&&(!sev||sev===x.level||sev===(labels[i]||'pending'))&&matches([x.title,x.code,x.file,x.why,x.fix,x.related?.file].join(' '),q))ids.push(i)});
   if(!ids.length){box.innerHTML=empty('No matching findings','Review stage coverage and skipped files before drawing conclusions.');return}
   if(!ids.includes(selected))selected=ids[0];
   box.innerHTML='<div class="split"><section class="panel"><div class="head">'+ids.length+' finding'+(ids.length===1?'':'s')+'<span>By severity</span></div><div class="scroll">'+ids.slice(0,limit).map(i=>{
     let x=r.issues[i];return '<button id="issue'+i+'" data-do="issue" data-n="'+i+'" class="find '+(i===selected?'selected':'')+'">'+tag(x.level==='error'?'Error':'Review',x.level)+' <span class="ver">'+(labels[i]?tag(label(i),'none'):'')+'</span><span class="rule">'+esc(x.code)+'</span><b>'+esc(x.title)+'</b><small>'+esc(pathEnd(x.file))+' · line '+x.line+(x.hits>1?' · ×'+x.hits:'')+'</small></button>'
   }).join('')+more(ids.length)+'</div></section><article id="detail" class="panel detail"></article></div>';detail(selected)
 }else if(tab==='Stage coverage'){
   const html=r.flow.filter(st=>keep(st.id)).map(st=>{
     let rows=st.needs.filter(n=>matches(st.title+' '+n.label+' '+n.src.map(x=>x.file).join(' '),q));if(!rows.length)return '';
     return '<section class="panel"><h3>'+String(st.id+1).padStart(2,'0')+' &nbsp; '+st.title+'</h3>'+rows.map(n=>'<div class="item">'+(n.src.length?tag('Found'):tag('No evidence','none'))+' '+esc(n.label)+(n.src.length?'<em>'+esc(n.src[0].file)+' · '+n.src[0].line+(n.src.length>1?' and '+(n.src.length-1)+' more':'')+'</em>':'')+'</div>').join('')+((st.errors+st.reviews)?'<div class="pad"><button class="plain accent" data-do="stage" data-n="'+st.id+'">View '+(st.errors+st.reviews)+' findings'+'</button></div>':'')+'</section>'
   }).join('');
   box.innerHTML='<p class="pad">Found means a marker or input was recognized. A gap can be intentional. These checks do not certify stage completion.</p><div class="grid">'+(html||empty('No matches','Change filters.'))+'</div>'
 }else if(tab==='Tool evidence'){
   const rows=r.toolEvidence.filter(x=>keep(x.stage)&&matches([x.label,x.value,x.file].join(' '),q));
   const groups=new Map();
   for(const x of rows){if(!groups.has(x.file))groups.set(x.file,[]);groups.get(x.file).push(x)}
   box.innerHTML='<div class="footline evidenceInfo"><span>Values come from your selected files. Check the revision, corner, units and analysis stage.</span><button data-do="eda" class="plain accent">Tool validation</button></div><div class="grid">'+([...groups].map(([name,list])=>'<section class="panel evidenceCard"><h3>'+esc(name)+'</h3>'+list.map(x=>'<div class="item">'+esc(x.label)+' &nbsp; <b>'+esc(x.value)+'</b><em>'+esc(flow[x.stage].short)+' · line '+x.line+'</em></div>').join('')+'</section>').join('')||empty('No matching measurements',cfg.sourceOnly?'Switch to Inputs and reports in Project settings to include measurements.':'Load evidence.rpt from the command-line runner or supported reports, or clear your filters.'))+'</div>'
 }else if(tab==='Files'){
   const rows=r.files.filter(f=>(!stage||f.used.includes(+stage)||f.stage===+stage)&&matches([f.path,f.kind,f.state,...f.notes].join(' '),q));
   box.innerHTML='<div class="panel"><div class="head">'+rows.length+' input entries<span>Select files again to replace the same paths</span></div>'+rows.slice(0,limit).map(f=>'<div class="item">'+tag(f.kind,'none')+tag(f.state,f.state==='Read'?'':'review')+' <b class="filetitle">'+esc(f.path)+'</b><em>'+size(f.size)+' · '+(f.lineCount?f.lineCount+' lines · ':'')+(f.used.map(x=>flow[x].short).join(', ')||'No evidence markers')+'</em>'+f.notes.map(n=>'<em>'+esc(n)+'</em>').join('')+'</div>').join('')+more(rows.length)+'</div>'
 }else{
   const cards=[['Design inventory',r.facts.map(([k,v])=>({label:k,value:v}))],['Specification targets',r.specs.map(s=>({...s,label:s.key,stage:0}))],['Extracted metrics',r.metrics]];
   box.innerHTML='<div class="grid">'+cards.map(([title,arr])=>'<section class="panel"><h3>'+title+'</h3>'+ (arr.filter(x=>(x.stage==null||keep(x.stage))&&matches([x.label,x.value,x.file].join(' '),q)).map(x=>'<div class="item">'+esc(x.label)+' &nbsp; <b>'+esc(x.value)+'</b>'+(x.file?'<em>'+esc(x.file)+' · '+x.line+'</em>':'')+'</div>').join('')||'<p class="pad">No matching values.</p>')+'</section>').join('')+'</div>'
 }
}
function showSettings(){
 modal('Project settings','<p>Enter labeled targets here or load a specification file. These fields supplement the supplied documents. Conflicting targets are flagged rather than silently overridden.</p><label>Scan mode<select id="mode"><option value="all">Inputs and existing tool reports</option><option value="inputs">Inputs only — skip recognized reports</option></select></label><label>Requirements<textarea id="targets" rows="8" placeholder="Top module: chip_top&#10;Process node: 130 nm&#10;Clock port: clk&#10;Clock frequency: 200 MHz&#10;Power budget: 6 mW&#10;Max IR drop: 55 mV&#10;Coverage: 95 %">'+esc(cfg.target)+'</textarea></label><label>SDC time unit, when the script does not specify it<select id="tu"><option value="">Infer from consistent Liberty units, else skip</option><option>ns</option><option>ps</option><option>us</option></select></label><div class="actions"><button class="primary" data-do="apply">Apply &amp; scan</button><button data-do="close">Cancel</button></div><p>New scans clear review labels. Export your review first.</p>');$('tu').value=cfg.timeUnit;$('mode').value=cfg.sourceOnly?'inputs':'all'
}
function help(){modal('Checks & limits','<p>ChipScope 1.2 inspects local files using deterministic rules. The checker never runs project code, invokes a remote service or saves your design in browser storage.</p><h3>Reading findings</h3><p>Errors identify an explicit failure in a report or a direct inconsistency in the visible text. Review items depend on design context. Evidence gaps identify missing or unrecognized inputs. No finding is a sign-off decision.</p><h3>Coverage by stage</h3>'+flow.map(a=>'<details><summary>'+a.title+'</summary><p>'+a.needs.map(x=>x[1]).join(' · ')+'</p></details>').join('')+'<h3>Inputs</h3><p>Text, CSV, Markdown, JSON, YAML, DOCX and XLSX labeled requirements. For PDFs, paste selectable text or use the optional offline helper. No OCR. HDL, Liberty, LEF, DEF, SDC, Tcl, MMMC, UPF, SPICE, SPEF, SDF and common text reports use selected patterns. Use mapped.v or netlist.v for gate-level HDL.</p><p>GDSII and OASIS are signature-only. Encrypted files, proprietary binaries and unsupported extensions are listed separately. No RTL elaboration, Tcl execution, simulation, timing calculation, extraction or physical rule checking occurs. Run your qualified tools.</p><h3>Practical limits</h3><p>2,500 entries, 40 MiB per text file, 160 MiB decoded budget. Select one design and one release at a time. ZIP and gzip are supported in modern browsers. Nested archives are skipped. Reports may include old runs. The first 60 results per rule and 1,200 overall are retained. Duplicate occurrences can be grouped.</p><p>Use Clear to release the current selection. Export before adding or replacing files. Review labels stay in memory until a new scan.</p>')}
function exporter(){
 let a=Object.values(labels).filter(x=>x==='confirmed').length,b=Object.values(labels).filter(x=>x==='false').length;
 modal('Export review','<p>'+a+' confirmed · '+b+' false alarms · '+(result.issues.length-a-b)+' unreviewed</p><p>JSON includes file paths and source snippets. CSV is a findings list without code blocks. Both can contain confidential names and values. Keep exports within your authorized environment.</p><div class="actions"><button class="primary" data-do="json">Save JSON report</button><button data-do="csv">Save CSV findings</button><button data-do="html">Printable HTML</button></div>')
}
function save(format){
 let r={...result,issues:result.issues.map((x,i)=>({...x,verdict:label(i)}))},text,type;
 if(format==='json'){type='application/json';text=JSON.stringify(r,null,2)}
 else if(format==='csv'){
   const cell=v=>{let x=String(v??'');if(/^[\s]*[+=@-]/.test(x))x="'"+x;return '"'+x.replaceAll('"','""')+'"'};
   const cols=['level','origin','stage','code','file','line','title','why','fix','hits','verdict'];
   text='\ufeff'+[cols.join(','),...r.issues.map(x=>cols.map(k=>cell(k==='stage'?flow[x.stage].title:x[k])).join(','))].join('\r\n');type='text/csv;charset=utf-8'
 }else{
  type='text/html';text='<!doctype html><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src \'none\'; style-src \'unsafe-inline\'"><title>ChipScope review</title><style>body{font:15px/1.55 Segoe UI,Arial,sans-serif;max-width:940px;color:#123044;padding:5%;margin:auto;overflow-wrap:anywhere}h1,h2{color:#00675e}article{border-top:1px solid #aac3cc;break-inside:avoid}small{color:#496272}code{white-space:pre-wrap}</style><h1>ChipScope · '+esc(r.summary.top)+'</h1><p>Static preflight, not sign-off. '+r.summary.errors+' errors · '+r.summary.reviews+' reviews · '+r.hidden+' suppressed.</p><h2>Findings</h2>'+r.issues.map(x=>'<article><h3>'+esc(x.origin+' | '+x.code+' · '+x.title)+'</h3><small>'+esc(x.file+' · line '+x.line+' / '+x.verdict)+'</small><p>'+esc(x.why)+'</p><p>'+esc(x.fix)+'</p></article>').join('')+'<h2>Evidence gaps</h2>'+r.flow.map(s=>'<p><b>'+s.title+'</b> '+esc(s.needs.filter(n=>!n.src.length).map(n=>n.label).join(', ')||'No missing markers')+'</p>').join('')+'<h2>File limitations</h2>'+r.files.filter(f=>f.notes.length).map(f=>'<p>'+esc(f.path+' · '+f.notes.join(' '))+'</p>').join('')
 }
 const link=document.createElement('a');link.href=URL.createObjectURL(new Blob([text],{type}));link.download='ChipScope-review.'+format;link.click();setTimeout(()=>URL.revokeObjectURL(link.href),2500);$('modal').close()
}
function filter(t='Findings',st='',sev=''){tab=t;stage=st;$('search').value='';$('severity').value=sev;limit=100;selected=-1;draw()}
document.addEventListener('click',e=>{
 const b=e.target.closest('[data-do]');if(!b)return;const a=b.dataset.do,n=+b.dataset.n;
 if(a==='close')return $('modal').close();
 if((a==='measured'||a==='ibex')&&!result){
  $('modal').close();
  cfg={target:'',timeUnit:'',sourceOnly:false};example=true;measuredDemo=a==='ibex'?'Ibex':'GCD';
  const key=measuredDemo.toLowerCase(),snapshot=recordedRuns[key];
  const prefix=key+'-excerpts/';
  items=[{path:prefix+'final-timing.rpt',text:snapshot.timing},
         {path:prefix+'finish.json',text:JSON.stringify(snapshot.finish,null,2)},
         {path:prefix+'route.json',text:JSON.stringify(snapshot.route,null,2)}];
  scan();return
 }
 if(a==='eda'){
  modal('Tool validation',''+(result?'':'<h3>Inspect a public OpenROAD run</h3><p>Both designs produced layouts with zero detailed routing DRC errors. Both failed setup timing. Open a sample to compare seven values from native text and JSON excerpts.</p><div class="actions"><button data-do="ibex" class="primary">Inspect Ibex result</button><button data-do="measured">Inspect GCD result</button></div><p><b>Ibex · SKY130 HD</b> had 523 setup, 37 slew and 4 capacitance violations. <b>GCD · Nangate45</b> had 51 setup violations. Neither reported hold violations.</p><p>The <a href="https://github.com/bodahemanth2708/chipscope-vlsi/actions/runs/52045429959" target="_blank" rel="noopener noreferrer">original workflow</a> failed its checker tests. The <a href="https://github.com/bodahemanth2708/chipscope-vlsi/actions/runs/52046391719" target="_blank" rel="noopener noreferrer">later gate test</a> matched Yosys on 513 GCD and 14,065 Ibex cells in the active hierarchy.</p>')+'<p>The browser reads files locally. Yosys and OpenROAD run separately in a Linux container on your machine. Use Node.js 20+ and Docker with Linux containers.</p><h3>1. Run the reference flow</h3><p>Get the <a href="https://github.com/bodahemanth2708/chipscope-vlsi" target="_blank" rel="noopener noreferrer">ChipScope repository</a> and open a terminal there. Choose a fresh output folder.</p><pre class="runCmd">node validate.cjs run ibex ibex-run</pre><p>For a smaller GCD test, use <code>node validate.cjs run gcd gcd-run</code>. For your own trusted project, see the <a href="https://github.com/bodahemanth2708/chipscope-vlsi/blob/main/EDA.md" target="_blank" rel="noopener noreferrer">local run guide</a>. Keep private inputs off public services.</p><h3>2. Select the report</h3><p>Open <b>evidence.rpt</b> from the run folder. You can also select native ORFS 6_finish.rpt, 6_report.json or 5_2_route.json files, or a mapped netlist, SDC and corresponding Genus reports together. Choose one matching final timing text and JSON pair to compare up to seven metrics in Tool evidence. Inspect Findings for discrepancies.</p><h3>3. Verify the scope</h3><p>Check the original logs and comparison.json. Six inserted cell and pin defects test two rule families. They do not establish production accuracy. Final layout generation alone cannot establish timing closure.</p><div class="actions"><button data-do="importEvidence" class="primary">Select report files</button><button data-do="close">Close</button></div>');return
 }
 if(a==='importEvidence'){$('modal').close();cfg.sourceOnly=false;return $('pick').click()}
 if(a==='help')return help();
 if(a==='settings')return showSettings();
 if(a==='apply'){cfg={target:$('targets').value.trim(),timeUnit:$('tu').value,sourceOnly:$('mode').value==='inputs'};$('modal').close();if(items.length||cfg.target)scan();else $('crumb').textContent=cfg.sourceOnly?'Inputs only':'No project loaded';return}
 if(a==='demo'){measuredDemo=false;items=bundle.walk;cfg={target:'',timeUnit:'',sourceOnly:cfg.sourceOnly};example=true;scan();return}
 if(a==='cancel')return cancel();
 if(a==='files'||a==='folder')return $(a==='files'?'pick':'folder').click();
 if(a==='clear')return reset();
 if(!result&&a==='stage'){modal(flow[n].title,'<p>Evidence this stage looks for</p>'+flow[n].needs.map(x=>'<div class="item">'+x[1]+'</div>').join('')+'<p>Add files or run the example to see what is present.</p>');return}
 if(!result)return;
 if(a==='export')return exporter();
 if(['csv','html','json'].includes(a))return save(a);
 if(a==='tab')filter(tabs[n],stage);
 if(a==='all')filter();
 if(a==='stage')filter(result.flow[n].errors+result.flow[n].reviews?'Findings':'Stage coverage',String(n));
 if(a==='gaps')filter('Stage coverage');
 if(a==='inventory')filter('Files');
 if(a==='errors'||a==='reviews')filter('Findings','',a==='errors'?'error':'review');
 if(a==='more'){limit+=100;const y=document.querySelector('.scroll')?.scrollTop;render();if(y)document.querySelector('.scroll').scrollTop=y}
 if(a==='issue'){document.querySelector('.selected')?.classList.remove('selected');b.classList.add('selected');selected=n;detail(n);if(innerWidth<691)$('detail').scrollIntoView({behavior:'smooth'})}
});
for(let id of ['pick','folder'])$(id).onchange=e=>{add(Array.from(e.target.files));e.target.value=''};
$('search').oninput=()=>{limit=100;render()};
$('severity').onchange=()=>{limit=100;render()};
$('stage').onchange=e=>{stage=e.target.value;limit=100;draw()};
document.addEventListener('dragover',e=>{if(e.dataTransfer.types.includes('Files')){e.preventDefault();document.body.classList.add('drag')}});
document.addEventListener('dragleave',e=>{if(!e.relatedTarget)document.body.classList.remove('drag')});
document.addEventListener('drop',e=>{e.preventDefault();document.body.classList.remove('drag');if([...e.dataTransfer.items].some(x=>x.webkitGetAsEntry?.()?.isDirectory)){modal('Select a folder','<p>Use Choose folder to include subdirectories and preserve their relative paths.</p><button data-do="folder" class="primary" onclick="document.getElementById(\'modal\').close()">Choose folder</button>');return}add([...e.dataTransfer.files])});
// Selected text lines and matching numeric fields from public run 52045429959.
// The normal worker parses these excerpts. No sample is merged into a private scan.
const recordedRuns={
  "gcd": {
    "timing": "tns max -7.51\nworst slack max -0.18\nmax slew violation count 0\nmax fanout violation count 0\nmax cap violation count 0\nsetup violation count 51\nhold violation count 0",
    "finish": {
      "finish__design__instance__count": 929,
      "finish__design__instance__area": 914.242,
      "finish__timing__setup__tns": -7.50994,
      "finish__timing__hold__tns": 0,
      "finish__timing__setup__ws": -0.177274,
      "finish__timing__hold__ws": 0.0868348,
      "finish__timing__drv__max_slew": 0,
      "finish__timing__drv__max_cap": 0,
      "finish__timing__drv__max_fanout": 0,
      "finish__timing__drv__setup_violation_count": 51,
      "finish__timing__drv__hold_violation_count": 0
    },
    "route": {
      "detailedroute__route__drc_errors": 0,
      "detailedroute__route__wirelength": 4998
    }
  },
  "ibex": {
    "timing": "tns max -44.18\nworst slack max -0.23\nmax slew violation count 37\nmax fanout violation count 0\nmax cap violation count 4\nsetup violation count 523\nhold violation count 0",
    "finish": {
      "finish__design__instance__count": 41409,
      "finish__design__instance__area": 160737,
      "finish__timing__setup__tns": -44.1805,
      "finish__timing__hold__tns": 0,
      "finish__timing__setup__ws": -0.232227,
      "finish__timing__hold__ws": 0.412664,
      "finish__timing__drv__max_slew": 37,
      "finish__timing__drv__max_cap": 4,
      "finish__timing__drv__max_fanout": 0,
      "finish__timing__drv__setup_violation_count": 523,
      "finish__timing__drv__hold_violation_count": 0
    },
    "route": {
      "detailedroute__route__drc_errors": 0,
      "detailedroute__route__wirelength": 642933
    }
  }
};
nav();state('home');
