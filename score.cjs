'use strict';
// Compare an inputs-only scan with independently reviewed, location-level labels.
// No matching by free text. Multiple findings on one key remain distinct.
const fs=require('node:fs');
const read=f=>JSON.parse(fs.readFileSync(f,'utf8'));
if(process.argv.length!==4){console.error('node score.cjs REVIEW.json TRUTH.json');process.exit(2)}
const scan=read(process.argv[2]),gold=read(process.argv[3]);
if(scan.mode!=='Inputs only'||scan.issues.some(x=>x.origin==='Report')||scan.hidden)throw Error('Use an unsuppressed inputs-only scan.');
if(!Array.isArray(gold.labels)||gold.exhaustive!==true)throw Error('Supply labels reviewed exhaustively within the declared scope.');
const key=x=>JSON.stringify([x.code,x.file,x.line]);
const keep=x=>(!gold.rules||gold.rules.includes(x.code))&&(!gold.files||gold.files.includes(x.file));
const positives=gold.labels.filter(keep);
const matched=[],extra=[],pool=positives.slice();
const location=x=>({code:x.code,file:x.file,line:x.line});
for(const x of scan.issues.filter(keep)){
 const i=pool.findIndex(y=>key(x)===key(y));
 if(i<0)extra.push(location(x));else{matched.push(location(x));pool.splice(i,1)}
}
const ratio=(p,q)=>q?p/q:null, tp=matched.length,fp=extra.length,fn=pool.length;
const precision=ratio(tp,tp+fp),recall=ratio(tp,tp+fn);
const ruleNames=[...new Set([...matched,...extra,...pool].map(x=>x.code))].sort();
const byRule=ruleNames.map(code=>{
 const count=arr=>arr.filter(x=>x.code===code).length;
 return {code,truePositive:count(matched),falsePositive:count(extra),falseNegative:count(pool)}
});
console.log(JSON.stringify({name:gold.name,scope:{rules:gold.rules||'all',files:gold.files||'all'},skippedInputs:scan.files.filter(f=>f.state!=='Read').map(f=>f.path),truePositive:tp,falsePositive:fp,falseNegative:fn,precision,recall,f1:ratio(2*tp,2*tp+fp+fn),byRule,unmatchedPredictions:extra,missedLabels:pool},null,2));
