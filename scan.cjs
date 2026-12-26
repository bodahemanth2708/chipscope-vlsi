'use strict';
// Node 18+ command-line frontend. No network, EDA calls or project script execution.
const fs=require('node:fs'),path=require('node:path'),zlib=require('node:zlib');
const {analyze,classify}=require('./checker.cjs');
const args=process.argv.slice(2),opt={sourceOnly:args.includes('--inputs-only'),timeUnit:args.find(x=>x.startsWith('--time='))?.slice(7)||''};
const folder=args.find(x=>!x.startsWith('--'));
if(!folder||args.includes('--help')){
 console.error('node scan.cjs PROJECT_DIRECTORY [--inputs-only] [--time=ns|ps|us] [--fail-on-error]\nWrites a JSON review to stdout. Save it outside the input directory.');
 process.exit(folder?0:2)
}
const root=path.resolve(folder),limit=40*1024*1024;
let used=0,omitted=0,records=[];
function visit(dir){
 for(const entry of fs.readdirSync(dir,{withFileTypes:true}).sort((a,b)=>a.name.localeCompare(b.name))){
   if(['.git','node_modules','__pycache__'].includes(entry.name))continue;
   const file=path.join(dir,entry.name),rel=path.relative(root,file).split(path.sep).join('/');
   if(records.length>=2500){omitted++;continue}
   if(entry.isDirectory()){visit(file);continue}
   let f={path:rel,kind:classify(rel)};records.push(f);
   if(entry.isSymbolicLink()||!entry.isFile()){f.skip='Skipped symlink or special file.';continue}
   try{
     f.size=fs.statSync(file).size;
     if(opt.sourceOnly&&f.kind==='Report'){f.skip='Inputs only';continue}
     if(['Other','PDF','ZIP','Binary','Activity'].includes(f.kind)||/\.(docx|xlsx)$/i.test(file)){f.skip='Unsupported by CLI. Use text views or the browser app.';continue}
     if(f.kind==='Stream'&&!/\.gz$/i.test(file)){
       const fd=fs.openSync(file,'r'),b=Buffer.alloc(16);
       try{fs.readSync(fd,b,0,16,0)}finally{fs.closeSync(fd)}
       f.header=/\.oas(is)?$/i.test(file)?b.toString().startsWith('%SEMI-OASIS'):b.readUInt32BE(0)===0x60002;continue
     }
     if(f.size>limit||used+f.size>4*limit){f.skip='Size budget exceeded.';continue}
     let buf=fs.readFileSync(file);
     if(/\.gz$/i.test(file))buf=zlib.gunzipSync(buf,{maxOutputLength:limit});
     used+=buf.length;
     if(used>limit*4){f.skip='Total size budget exceeded.';continue}
     if(f.kind==='Stream'){f.skip='Extract the layout for a signature check.';continue}
     if(buf.subarray(0,4096).includes(0)){f.skip='Binary data. Use UTF-8 text.';continue}
     f.text=buf.toString('utf8');
   }catch(e){f.skip='Unreadable input. '+e.code}
 }
}
try{
 visit(root);
 if(omitted)records.push({path:'Additional entries',skip:'2,500 entry budget reached. Some directories or files were omitted.'});
 const r=analyze(records,opt);r.mode=opt.sourceOnly?'Inputs only':'Inputs and reports';
 process.stdout.write(JSON.stringify(r,null,2)+'\n');
 if(args.includes('--fail-on-error')&&r.summary.errors)process.exitCode=1
}catch(e){console.error(e.message);process.exitCode=2}
