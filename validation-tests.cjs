'use strict';
const assert=require('node:assert/strict');
const {analyze}=require('./checker.cjs');
const {qualify}=require('./validate.cjs');
const scan=(data,opt={})=>analyze(Object.entries(data).map(([path,text])=>({path,text})),opt);
const record='ChipScope EDA record v1\nDesign: example\nFlow completed: yes\nFinal stream present: yes\nSetup worst slack: -0.25 [finish__timing__setup__ws]\nHold worst slack: 0.1\nSetup TNS: -2\nDRC violations: 3\nControlled edits caught: 5 of 6 evaluated (6 attempted)';
const report={'evidence.rpt':record};
const check=scan(report);
assert.equal(check.issues.filter(x=>x.code==='STA.NEGATIVE').length,2);
assert(check.issues.some(x=>x.code==='RPT.DRC'));
assert(check.issues.some(x=>x.code==='REF.COVERAGE'));
assert.equal(scan(report,{sourceOnly:true}).toolEvidence.length,0);
assert(scan({'a.rpt':record.replace('completed: yes','completed: no')}).issues.some(x=>x.code==='FLOW.INCOMPLETE'));
const demo={'chip_mapped.v':'module chip(input d, output q);\nBUF b (.A(d),.Y(q));\nendmodule',
 'summary.rpt':'Gate Instances Area Library\nBUF 1 0.01 mylib\ntotal 1 0.01',
 'checks.rpt':'Lint summary\nTotal: 4','timing.rpt':'Path 1: MET (0.1 ns) Setup Check\nPath 2: MET (80 ps) Setup Check\nPath 3: VIOLATED (-1 ps) Hold Check',
 'top.sdc':'set_units -time 1000ps\ncreate_clock -period 2 [get_ports d]'};
const a=scan(demo);
assert(a.issues.some(x=>x.code==='NET.VIEWS'));
assert(a.issues.some(x=>x.code==='RPT.TIMINGLINT'));
assert(a.issues.some(x=>x.code==='STA.NEGATIVE'&&x.line===3));
assert(a.toolEvidence.some(x=>x.value==='80 ps'));
assert(a.toolEvidence.some(x=>x.value==='2 ns'));
assert(a.toolEvidence.some(x=>x.value==='1 of 1 match'));
assert(scan({...demo,'summary.rpt':demo['summary.rpt'].replace('BUF 1','BUF 2')}).issues.some(x=>x.code==='SYN.COUNTS'));
assert.equal(qualify({completed:false}),false);
const closed='/* Multi-line license\n cell(ghost) { \n } \n */\nlibrary(demo) { cell(AND2) {} }';
const real=scan({'demo.lib':closed});
assert.equal(real.summary.cells,1);
assert.equal(real.issues.length,0);
assert.equal(scan({'demo.lib':closed.repeat(150)}).hidden,0);
for(const text of ['/*','/*/','/* unclosed\nmore text'])assert(scan({'chip.v':text}).issues.some(x=>x.code==='LEX.COMMENT'));
assert.equal(scan({'chip.v':'/*\nmodule fake;\n*/\nmodule real;\nendmodule'}).summary.modules,1);
assert.equal(scan({'chip.v':'/*\nfoo\n*/\nmodule real;'}).issues.find(x=>x.code==='RTL.UNTERMINATED').line,4);
console.log('Report, measurement and multiline lexer checks passed');
