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
const raw={'6_finish.rpt':'tns max -4.80\nwns max -1.00\nworst slack max -1.00\nPath Type: min\n0.12 slack (MET)\nPath Type: max\n-1.00 slack (VIOLATED)\nsetup violation count 7\nhold violation count 0'};
assert.equal(scan(raw).issues.filter(x=>x.code==='STA.COUNT').length,1);
assert.equal(scan(raw).issues.filter(x=>x.code==='STA.NEGATIVE').length,2);
assert(scan(raw).issues.some(x=>x.code==='STA.VIOLATED'&&x.line===7));
const nativeJson={'6_report.json':'{"finish__timing__setup__ws":-0.127, "finish__timing__drv__setup_violation_count":3}'};
assert.equal(scan(nativeJson).issues.length,2);
assert.equal(scan(nativeJson,{sourceOnly:true}).issues.length,0);
assert.equal(scan({'5_2_route.json':'{"detailedroute__route__drc_errors":0}'}).issues.length,0);
const pair={...raw,'6_report.json':JSON.stringify({finish__timing__setup__ws:-1.00041,finish__timing__setup__tns:-4.804,finish__timing__drv__setup_violation_count:7,finish__timing__drv__hold_violation_count:0})};
assert(scan(pair).toolEvidence.some(x=>x.value.startsWith('4 of 4 compared')));
assert(scan({...pair,'6_finish.rpt':raw['6_finish.rpt'].replace('7','6')}).issues.some(x=>x.code==='RPT.DISAGREE'&&x.related.file==='6_report.json'));
assert(!scan({...pair,'other/6_finish.rpt':raw['6_finish.rpt']}).toolEvidence.some(x=>x.label==='Text / JSON agreement'));
const drv={...pair,'6_finish.rpt':raw['6_finish.rpt']+'\nmax slew violation count 3\nmax cap violation count 0\nmax fanout violation count 2',
'6_report.json':JSON.stringify({...JSON.parse(pair['6_report.json']),finish__timing__drv__max_slew:3,finish__timing__drv__max_cap:0,finish__timing__drv__max_fanout:2})};
assert(scan(drv).toolEvidence.some(x=>x.value.startsWith('7 of 7 compared')));
assert.equal(scan(drv).issues.filter(x=>x.code==='STA.COUNT').length,6);
assert.equal(scan({...drv,'6_finish.rpt':drv['6_finish.rpt'].replace('slew violation count 3','slew violation count 1')}).issues.filter(x=>x.code==='RPT.DISAGREE').length,1);
assert.equal(scan({'evidence.rpt':record+'\nMax cap violations: 4 [key]\nMax slew violations: 0 [key]'}).issues.filter(x=>x.code==='STA.COUNT').length,1);
// Replay only the embedded public measurements, using the same worker inputs as the browser.
const ui=require('node:fs').readFileSync(__dirname+'/src/ui.js','utf8');
const samples=JSON.parse(ui.split('const recordedRuns=')[1].split(';')[0]);
for(const [name,sample] of Object.entries(samples)){
 const files={'final-timing.rpt':sample.timing,'finish.json':JSON.stringify(sample.finish),'route.json':JSON.stringify(sample.route)};
 const measured=scan(files);
 assert(measured.toolEvidence.some(x=>x.value.startsWith('7 of 7 compared')));
 assert.equal(measured.issues.filter(x=>x.code==='RPT.DISAGREE').length,0);
 assert.equal(measured.issues.filter(x=>x.code==='STA.COUNT').length,name==='ibex'?6:2);
 assert.equal(scan(files,{sourceOnly:true}).toolEvidence.length,0);
}
const closed='/* Multi-line license\n cell(ghost) { \n } \n */\nlibrary(demo) { cell(AND2) {} }';
const real=scan({'demo.lib':closed});
assert.equal(real.summary.cells,1);
assert.equal(real.issues.length,0);
assert.equal(scan({'demo.lib':closed.repeat(150)}).hidden,0);
for(const text of ['/*','/*/','/* unclosed\nmore text'])assert(scan({'chip.v':text}).issues.some(x=>x.code==='LEX.COMMENT'));
assert.equal(scan({'chip.v':'/*\nmodule fake;\n*/\nmodule real;\nendmodule'}).summary.modules,1);
assert.equal(scan({'chip.v':'/*\nfoo\n*/\nmodule real;'}).issues.find(x=>x.code==='RTL.UNTERMINATED').line,4);
console.log('Report, measurement and multiline lexer checks passed');
