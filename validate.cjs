'use strict';
// Optional terminal-only ORFS integration. No web input can start a tool run.
const fs=require('node:fs'), path=require('node:path'), cp=require('node:child_process');
const {analyze}=require('./checker.cjs');
const read=f=>fs.readFileSync(f,'utf8');
const write=(f,x)=>fs.writeFileSync(f,x);
const libPath='cells.lib';
function assess(dir){
 const file=n=>path.join(dir,n);
 const get=n=>fs.existsSync(file(n))?read(file(n)).trim():'';
 const obj=n=>JSON.parse(get(n)||'null');
 const files=obj('files.json')||[], model=obj('run.json');
 const finish=obj('finish.json')||{}, route=obj('route.json')||{};
 const completed=get('exit.txt')==='0';
 const gds=files.some(s=>/\/6_final\.(gds|oas)$/.test(s));
 const metrics={};
 for(const [label,data,re] of [
  ['Setup slack',finish,/timing__setup__ws$/],['Hold slack',finish,/timing__hold__ws$/],
  ['Setup TNS',finish,/timing__setup__tns$/],['Hold TNS',finish,/timing__hold__tns$/],
  ['Setup violations',finish,/timing__drv__setup_violation_count$/],['Hold violations',finish,/timing__drv__hold_violation_count$/],
  ['Max slew violations',finish,/timing__drv__max_slew$/],['Max cap violations',finish,/timing__drv__max_cap$/],['Max fanout violations',finish,/timing__drv__max_fanout$/],
  ['Area',finish,/design__instance__area$/],['Instances',finish,/design__instance__count$/],
  ['Route DRC',route,/route__drc_errors$/],['Wire length',route,/route__wirelength$/]]){
   const found=Object.entries(data).filter(([k,v])=>re.test(k)&&typeof v==='number'&&Number.isFinite(v)&&Math.abs(v)<1e20);
   if(found.length===1)metrics[label]={key:found[0][0],value:found[0][1]};
 }
 if(!model)throw Error('No run.json. Supply the runner output folder.');
 const summary={model,tools:[get('yosys.txt'),get('openroad.txt')],config:get('config.txt').split(/\s+/)[0],
    completed,gds,metrics,control:null,trials:[],limitations:'Controlled edits test cell and pin recognition only. Sign-off and production accuracy are unmeasured.'};
 const refs=obj('reference.json')||[],active=obj('active.json');
 const good=refs.find(r=>r.tag==='control')?.exit===0;
 if(refs.length){
   const lib={path:libPath,text:read(file(libPath))};
   for(const r of refs){
     if(!/^(control|cell[0-2]|pin[0-2])$/.test(r.tag))throw Error('Invalid reference case');
     const a=analyze([lib,{path:'design_mapped.v',text:read(file(r.tag+'.v'))}],{sourceOnly:true,benchmark:true});
     const valid=!a.hidden&&a.files.every(f=>f.state==='Read')&&a.summary.cells>0;
     const hits=a.issues.filter(x=>['NET.UNRESOLVED','NET.PIN'].includes(x.code));
     if(r.tag==='control'){
       summary.control={valid,yosysAccepted:good,diagnostic:r.diagnostic,unexpected:hits.length,
         instances:a.summary.instances,yosysLeafCount:active?.leafCount,libraryCells:a.summary.cells,otherFindings:a.issues.length-hits.length,
         suppressed:a.hidden, byRule:a.issues.reduce((m,x)=>{m[x.code]=(m[x.code]||0)+1;return m},{}),
         examples:a.issues.slice(0,3).map(x=>[x.code,x.line,x.title,x.context?.[2]?.[1]?.slice(0,95)])};
       continue;
     }
     const marker=r.rule==='NET.PIN'?'CHIPSCOPE_UNKNOWN_PIN':'CHIPSCOPE_UNKNOWN_CELL';
     const confirmed=good&&r.exit>0&&r.diagnostic.includes(marker);
     const match=hits.some(x=>x.code===r.rule&&x.line===r.line&&x.title.includes(marker));
     summary.trials.push({...r,confirmed,valid,match,extra:hits.length-Number(match)});
   }
 }
 const evaluated=summary.trials.filter(t=>t.confirmed&&t.valid);
 summary.confirmed=evaluated.length;
 summary.caught=evaluated.filter(t=>t.match).length;
 const c=summary.control;
 const lines=['ChipScope EDA record v1','Design: '+model.design,'Scope: '+(model.mode==='probe'?'Synthesis and link tests only':'Implementation and link tests'),'Image: '+model.image,...summary.tools,
 'Config SHA256: '+summary.config,'Flow completed: '+(completed?'yes':'no'),'Final stream present: '+(model.mode==='probe'?'outside scope':gds?'yes':'no')];
 for(const [k,v] of Object.entries(metrics)){
   const key={'Setup slack':'Setup worst slack','Hold slack':'Hold worst slack','Route DRC':'DRC violations'}[k]||k;
   lines.push(key+': '+v.value+' ['+v.key+']');
 }
 if(c)lines.push('Yosys control: '+(good?'accepted':'inconclusive'),'Control cell/pin findings: '+c.unexpected,
  'Mapped instances: '+c.instances+' (ChipScope), '+(c.yosysLeafCount??'unavailable')+' (Yosys)','Other control findings: '+c.otherFindings,'Suppressed control findings: '+c.suppressed,
  'Controlled edits caught: '+summary.caught+' of '+summary.confirmed+' evaluated ('+summary.trials.length+' attempted)');
 lines.push(summary.limitations);
 const parsed=analyze([{path:'evidence.rpt',text:lines.join('\n')}]);
 const native=get('final-timing.rpt');
 if(native&&model.mode!=='probe'){
  const text=analyze([{path:'final-timing.rpt',text:native}]);
  summary.nativeAgreement=[];
  for(const [label,key] of [['Setup worst slack','Setup slack'],['Setup TNS','Setup TNS'],['Setup violation count','Setup violations'],['Hold violation count','Hold violations'],['Max slew violation count','Max slew violations'],['Max cap violation count','Max cap violations'],['Max fanout violation count','Max fanout violations']]){
    const rows=text.toolEvidence.filter(x=>x.label===label);
    const v=metrics[key]?.value,shown=rows.length===1?rows[0].value:null;
    const res=shown?.match(/^[-+]?\d+(?:\.(\d+))?$/);
    const tolerance=key.endsWith('violations')?0:0.5*10**(-(res?.[1]?.length||0))+1e-10;
    const match=Number.isFinite(v)&&!!res&&Math.abs(Number(shown)-v)<=tolerance;
    summary.nativeAgreement.push({label,shown,metric:v,match});
  }
  console.log('Native text versus JSON',summary.nativeAgreement);
 }
 const expectedNeg=Object.entries(metrics).filter(([k,v])=>/slack|TNS/.test(k)&&v.value<0);
 summary.ingestion={countErrors:parsed.issues.filter(x=>x.code==='STA.COUNT').length,
    expectedCountErrors:Object.entries(metrics).filter(([k,v])=>k.endsWith('violations')&&v.value>0).length,
    timingErrors:parsed.issues.filter(x=>x.code==='STA.NEGATIVE').length,expectedTimingErrors:expectedNeg.length,
   routeErrors:parsed.issues.filter(x=>x.code==='RPT.DRC').length,expectedRouteErrors:Number(metrics['Route DRC']?.value>0)};
 console.log('Report round trip',summary.ingestion);
 write(file('evidence.rpt'),lines.join('\n')+'\n');
 write(file('comparison.json'),JSON.stringify(summary,null,2)+'\n');
 console.log(lines.join('\n'));
 console.log('Control and cases:',JSON.stringify({control:c,trials:summary.trials}));
 if(process.env.GITHUB_STEP_SUMMARY&&['ibex','gcd'].includes(model.design)){
  fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY,'## '+model.design+' Ã‚Â· reference run\n\n    '+lines.join('\n    ')+'\n\n'+summary.trials.map(t=>'  - '+t.tag+' line '+t.line+': '+(!t.valid||!t.confirmed?'inconclusive':t.match?'detected':'missed')).join('\n')+'\n');
 }
 return summary;
}
function qualify(x){
 if(!x.completed)return false;
 if(x.model.mode!=='probe'&&(!x.gds||!x.metrics['Setup slack']||!x.metrics['Hold slack']||!x.metrics['Route DRC']))return false;
 if(x.nativeAgreement?.some(row=>!row.match))return false;
 if(x.model.mode!=='probe'&&x.model.design!=='trusted'&&x.nativeAgreement?.length!==7)return false;
 if(x.ingestion.countErrors!==x.ingestion.expectedCountErrors)return false;
 if(x.ingestion.timingErrors!==x.ingestion.expectedTimingErrors||x.ingestion.routeErrors!==x.ingestion.expectedRouteErrors)return false;
 if(x.model.design==='trusted')return true;
 if(x.control?.byRule?.['LEX.COMMENT']||!x.control?.yosysLeafCount||x.control.instances!==x.control.yosysLeafCount)return false;
 return x.control?.valid&&x.control.yosysAccepted&&x.control.unexpected===0&&x.confirmed===6&&x.caught===6&&x.trials.every(t=>t.extra===0);
}
function run(){
 const [verb,design,dest,input]=process.argv.slice(2);
 if(verb==='analyze'&&design)return assess(path.resolve(design));
 if(!['run','probe'].includes(verb)||verb==='probe'&&design==='trusted'||!['ibex','gcd','trusted'].includes(design)||!dest||design==='trusted'&&!input)
  throw Error('Usage: node validate.cjs run|probe gcd|ibex OUTPUT  OR  node validate.cjs run trusted OUTPUT TRUSTED_ORFS_FOLDER  OR  node validate.cjs analyze OUTPUT');
 const dir=path.resolve(dest);
 const mount=(src,target,ro)=>{if(src.includes(','))throw Error('Avoid commas in mount paths.');return ['--mount','type=bind,source='+src+',target='+target+(ro?',readonly':'')]};
 const mounts=[...mount(path.join(__dirname,'eda.sh'),'/runner.sh',true),...mount(dir,'/out',false)];
 if(design==='trusted'){
   const root=fs.realpathSync(input);
   if(!fs.statSync(path.join(root,'config.mk')).isFile()||dir===root||dir.startsWith(root+path.sep))throw Error('Supply a trusted ORFS project containing config.mk and a separate new output directory.');
   mounts.push(...mount(root,'/project',true));
 }
 const image=process.env.ORFS_IMAGE||'openroad/orfs@sha256:4910de467a12326a2d78e0d8b8960fd75ffe5515f94bb51903cbeabf6c30da1b';
 if(!/^openroad\/orfs(?::[a-zA-Z0-9_.-]+|@sha256:[a-f0-9]{64})$/.test(image))throw Error('Use an openroad/orfs image tag or digest.');
 if(fs.existsSync(dir))throw Error('Choose a new output directory.');
 const docker=(args,pipe=false)=>cp.execFileSync('docker',args,{encoding:'utf8',stdio:pipe?'pipe':'inherit',timeout:2650000});
 docker(['pull',image]);
 const pinned=image.includes('@sha256:')?image:docker(['image','inspect','--format','{{index .RepoDigests 0}}',image],true).trim();
 if(!/^(?:docker\.io\/)?openroad\/orfs@sha256:[a-f0-9]{64}$/.test(pinned))throw Error('Missing image digest');
 fs.mkdirSync(dir);
 write(path.join(dir,'run.json'),JSON.stringify({design,mode:verb,image:pinned,utc:new Date().toISOString(),revision:process.env.GITHUB_SHA||'local'}));
 console.log('Reference image',pinned);
 const uid=process.getuid?['--user',process.getuid()+':'+process.getgid()]:[];
 try{docker(['run','--rm','--network=none','--cap-drop=ALL','--security-opt=no-new-privileges','--pids-limit=2048',...uid,...mounts,'--entrypoint','/bin/bash',pinned,'/runner.sh',design,verb])}
 catch(e){console.error('Flow or measurement interrupted:',e.message);process.exitCode=1}
 return assess(dir);
}
if(require.main===module){
 const x=run();
 if(!qualify(x)){console.error('Evidence missing or comparison outside expectations. Review comparison.json and flow.log.');process.exitCode=1}
}
module.exports={assess,qualify};
