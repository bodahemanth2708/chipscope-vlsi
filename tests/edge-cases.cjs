'use strict';
// Synthetic stress examples. This file also records gaps beyond the regression suite.
// A match requires the expected rule on the problematic input and no findings on its control.
const {analyze}=require('../checker.cjs'),fs=require('fs');
const rows=[];
const top='module chip(input clk, input [3:0] data_in, output y);\nendmodule';
function test(name,expected,file,broken,control,extra={},opt={}){
 function run(source){
  const all={...extra,[file]:source};
  return analyze(Object.entries(all).map(([path,text])=>({path,text})),opt).issues.map(i=>i.code)
 }
 const bad=run(broken),good=run(control);
 rows.push({name,expected,defect:bad,control:good,detected:bad.includes(expected),cleanControl:good.length===0})
}
const design={'chip.v':top},base='create_clock -period 10 [get_ports clk]';
test('Tcl set variables','SDC.TARGET','constraints.sdc','set period 7.5\ncreate_clock -period $period [get_ports clk]','set period 10\ncreate_clock -period $period [get_ports clk]',{...design,'req.txt':'Frequency: 100 MHz'},{timeUnit:'ns'});
test('Tcl expression','SDC.TARGET','constraints.sdc','create_clock -period [expr {8.0 / 2}] [get_ports clk]','create_clock -period [expr {20.0 / 2}] [get_ports clk]',{...design,'req.txt':'Frequency: 100 MHz'},{timeUnit:'ns'});
test('Escaped Tcl line continuation','SDC.PORT','constraints.sdc','create_clock -period 10 \\\n [get_ports {clkk}]',base,design);
test('Bus bit range','SDC.BIT','constraints.sdc','set_load 0.12 [get_ports {data_in[8]}]','set_load 0.12 [get_ports {data_in[2]}]',design);
test('Quoted pin names','NET.PIN','mapped.v','module m(input i, output y); BUF U(.X(i),.Z(y)); endmodule','module m(input i, output y); BUF U(.A(i),.Z(y)); endmodule',{'std.lib':'library("cells"){cell("BUF"){pin("A"){direction:input;}pin("Z"){direction:output;}}}'});
test('Literal concatenation truncation','RTL.TRUNC','cpu.v',"module c(input [3:0] a,output [3:0] y);assign y={a,a};endmodule","module c(input [3:0] a,output [3:0] y);assign y={a[1:0],a[3:2]};endmodule");
test('Two separate generate blocks','NET.DUPINST','chip.v','module c; BUF u(.A(a)); BUF u(.A(b)); endmodule','module c; generate if (A) begin : b1 BUF u(.A(a)); end else begin : b2 BUF u(.A(b)); end endgenerate endmodule',{'buf.v':'module BUF(input A);endmodule'});
test('Negative exponential slack','STA.NEGATIVE','hold.rpt','slack (VIOLATED) -3.14e-3','slack (MET) 2.3e-3');
test('Timing table with separator','STA.NEGATIVE','timing.rpt','WNS(ns) TNS(ns) Failing\n---------\n-0.250 -0.25 1','WNS(ns) TNS(ns) Failing\n---------\n0.250 0.00 0');
test('Compound status','RPT.FAIL','lvs.rpt','LVS SUMMARY : Netlists do not match','LVS SUMMARY : Netlists match');
test('Zero unwaived DRC','RPT.DRC','drc.rpt','DRC violations: 9 (after waivers)','DRC violations: 0 (after waivers)');
test('Quoted absolute include','PATH.MISSING','project.tcl','source "/proj/bad.tcl"','source "/proj/base.tcl"',{'base.tcl':'# setup'});
test('Truncated LEF macro','LEF.END','mac.lef','MACRO BUF\nPIN A\nDIRECTION INPUT ;\nEND A\nEND LIBRARY','MACRO BUF\nPIN A\nDIRECTION INPUT ;\nEND A\nEND BUF\nEND LIBRARY');
test('Multi-corner Liberty','LIB.CORNER','fast.lib','library(fast){cell(D){pin(A){direction: output;}}}','library(fast){cell(D){pin(A){direction: input;}}}',{'slow.lib':'library(slow){cell(D){pin(A){direction: input;}}}'});
test('Frequency and clock units','SDC.TARGET','demo.sdc','set_units -time ps\ncreate_clock -period 3000 [get_ports clk]','set_units -time ps\ncreate_clock -period 2000 [get_ports clk]',{...design,'req.yaml':'clock_frequency_ghz: 0.5'});
test('Current source path','PATH.MISSING','sources.f','+incdir+rtl\nrtl/gap.sv','+incdir+rtl\nrtl/core.sv',{'rtl/core.sv':top});
test('Multiple SPICE subcircuits','SPICE.END','logic.cdl','.SUBCKT A p q\n.ENDS A\n.SUBCKT B y z\n.ENDS D','.SUBCKT A p q\n.ENDS A\n.SUBCKT B y z\n.ENDS B');
test('Parameterized width','RTL.TRUNC','cpu.sv','module m #(parameter N=8)(input [N-1:0] x, output [3:0] y);assign y=x;endmodule','module m #(parameter N=4)(input [N-1:0] x, output [3:0] y);assign y=x;endmodule');
test('External constraints','SDC.CLOCKREF','io.sdc','set_output_delay -clock ghost 0.1 [get_ports y]','set_output_delay -clock sys 0.1 [get_ports y]',{...design,'clocks.sdc':'create_clock -name sys -period 10 [get_ports clk]'});
test('Unmatched named block','RTL.SCOPE','state.sv','module c;always_comb begin : a q=d; end : b endmodule','module c;always_comb begin : a q=d; end : a endmodule');
const summary={description:'Synthetic development stress tests. No commercial tool data.',defects:rows.length,detected:rows.filter(x=>x.detected).length,controls:rows.length,controlsWithFindings:rows.filter(x=>!x.cleanControl).length};
console.log(summary,rows.filter(x=>!x.detected||!x.cleanControl).map(x=>x.name));fs.writeFileSync('tests/edge-results.json',JSON.stringify({summary,rows},null,2));
