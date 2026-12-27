'use strict';
// Only synthetic HDL is sent to a local, network-isolated image, with no project mount.
const {spawnSync}=require('node:child_process');
const assert=require('node:assert/strict');
const {analyze}=require('../checker.cjs');
const image='openroad/orfs@sha256:4910de467a12326a2d78e0d8b8960fd75ffe5515f94bb51903cbeabf6c30da1b';
const start='module BUF(input A, output Y); assign Y=A; endmodule\nmodule chip(input a, output y,z);\n';
const instances=start+'BUF u0(.A(a),.Y(y)),\nu1(.A(a),.Y(z));\nendmodule\n';
const position=start+'BUF u(a,y);\nendmodule\n';
const strict='\x60default_nettype none\nmodule chip(input a,output logic y);\nalways_comb y=a;\nendmodule\n';
const examples=[
 ['two instances',instances,2],
 ['second instance pin',instances.replace('.Y(z)','.Z(z)'),2,'NET.PIN',4,/port[^\n]*\bZ\b/i],
 ['positional ports',position,1],
 ['extra position',position.replace('a,y);','a,y,a);'),1,'NET.ARITY',3,/port[^\n]*3\b/i],
 ['declared signal',strict,0],
 ['undeclared signal',strict.replace('y=a','y=typo'),0,'RTL.UNDECLARED',3,/\btypo\b/]
];
for(const [name,text,n,code,line,diagnostic] of examples){
 const r=analyze([{path:'example.sv',text}]);
 assert.equal(r.summary.instances,n,name);
 assert.deepEqual(r.issues.map(i=>[i.code,i.line]),code?[[code,line]]:[],name);
 const count=n&&!code?'; select -assert-count '+n+' chip/t:BUF':'';
 const cmd='set -eo pipefail; cd /OpenROAD-flow-scripts; source ./env.sh >/dev/null; cat > /tmp/example.sv; yosys -p "read_verilog -sv /tmp/example.sv; hierarchy -check -top chip'+count+'"';
 const out=spawnSync('docker',['run','--rm','-i','--network=none','--cap-drop=ALL','--security-opt=no-new-privileges','--entrypoint','/bin/bash',image,'-c',cmd],{input:text,encoding:'utf8',timeout:240000});
 if(out.error)throw out.error;
 const log=out.stdout+'\n'+out.stderr;
 const failure=log.split('\n').filter(s=>s.includes('ERROR:')).join(' ');
 console.log(name,'| Yosys exit',out.status,'|',failure||'accepted','| ChipScope',code||'clean');
 if(code){
   assert.equal(out.status,1,log.slice(-1200));
   assert.match(failure,diagnostic);
 }else assert.equal(out.status,0,log.slice(-1200));
}
console.log('Six HDL comparisons passed. These cases do not measure full-language coverage.');
