#!/usr/bin/env bash
# Executed only by the optional command-line runner in an isolated ORFS container.
set -eo pipefail
cd /OpenROAD-flow-scripts
source ./env.sh >/dev/null
cd flow
case "$1" in
  gcd)   cfg=./designs/nangate45/gcd/config.mk ;;
  ibex)  cfg=./designs/sky130hd/ibex/config.mk ;;
  trusted) cfg=/project/config.mk ;;
  *) exit 64 ;;
esac
test -f "$cfg"
yosys -V | tee /out/yosys.txt
openroad -version | tee /out/openroad.txt
sha256sum "$cfg" | tee /out/config.txt
export WORK_HOME=/out/work
mkdir -p "$WORK_HOME"
# Never reuse another run's results. The launcher creates an empty output directory.
set +e
goals=()
if [[ "$2" == "probe" ]]; then goals=(synth); fi
make "${goals[@]}" DESIGN_CONFIG="$cfg" WORK_HOME="$WORK_HOME" NUM_CORES=4 FLOW_VARIANT=base > /out/flow.log 2>&1
rc=$?
set -e
tail -n 20 /out/flow.log
printf '%s\n' "$rc" > /out/exit.txt
python3 - "$1" <<'PY'
from pathlib import Path
import re, sys, gzip, shutil, subprocess, json
out=Path('/out')
work=out/'work'
def pick(kind, names):
    for name in names:
        found=sorted((work/kind).glob('*/*/base/'+name))
        if len(found)==1: return found[0]
    return None
def take(kind, names, dest):
    src=pick(kind,names)
    if src: shutil.copyfile(src,out/dest)
take('logs',['6_report.json','6_finish.json'],'finish.json')
take('logs',['5_2_route.json','5_2_route_drt.json'],'route.json')
take('reports',['6_finish.rpt','6_finish_report.rpt'],'final-timing.rpt')
take('reports',['5_route_drc.rpt','5_2_route_drc.rpt'],'route-drc.rpt')
take('reports',['synth_stat.txt','1_2_yosys_stat.rpt'],'synthesis.txt')
take('results',['1_2_yosys.v','1_synth.v'],'mapped.v')
take('results',['1_2_yosys.sdc','1_synth.sdc'],'mapped.sdc')
files=[str(x.relative_to(work)) for x in work.glob('*/*/*/base/*') if x.is_file() and x.stat().st_size>0]
(out/'files.json').write_text(json.dumps(sorted(files),indent=2))
if sys.argv[1]=='trusted' or not (out/'mapped.v').exists(): sys.exit()
# Compare a clean mapped design and controlled edits against independent Yosys diagnostics.
platform='sky130hd' if sys.argv[1]=='ibex' else 'nangate45'
libs=sorted(Path('platforms',platform,'lib').rglob('*.lib*'))
libs=[x for x in libs if x.name.endswith(('.lib','.lib.gz'))]
if not libs: sys.exit()
lib=min(libs,key=lambda x: (not re.search('typical|tt_025C_1v80|tt_025C_1v8',x.name,re.I),len(x.name)))
print('Reference library:',lib)
read=gzip.open if lib.name.endswith('.gz') else open
with read(lib,'rb') as f: (out/'cells.lib').write_bytes(f.read())
# Ask Yosys to elaborate the intended hierarchy before choosing any fault location.
# Ignore library black boxes as designs and retain the raw mapped input separately.
top='ibex_core' if sys.argv[1]=='ibex' else 'gcd'
front='read_liberty -lib -ignore_miss_func cells.lib; read_verilog -sv '
elab=front+'mapped.v; hierarchy -check -top '+top+'; flatten; check -assert; write_verilog -noattr -noexpr active.v; write_json active.json'
with (out/'elaboration.log').open('w') as log:
    status=subprocess.run(['yosys','-Q','-p',elab],cwd=out,stdout=log,stderr=subprocess.STDOUT,timeout=180)
if status.returncode:
    print((out/'elaboration.log').read_text()[-1000:])
    sys.exit(status.returncode)
active=json.loads((out/'active.json').read_text())['modules'][top]
from collections import Counter
kinds=Counter(c['type'] for c in active['cells'].values() if not c['type'].startswith('$'))
(out/'active.json').write_text(json.dumps({'top':top,'leafCount':sum(kinds.values()),'byMaster':kinds},indent=2))
print('Active leaf instances:',sum(kinds.values()))
code=(out/'active.v').read_text()
pat=r'(?m)^[ \t]*([A-Za-z_][\w$]*)\s+(?:\\\S+|[\w$]+)\s*\(\s*\.([\w$]+)\s*\('
cells=[m for m in re.finditer(pat,code) if m[1] in kinds]
if not cells: sys.exit()
cases=[]
def run(tag,text,rule,line):
    (out/(tag+'.v')).write_text(text)
    cmd=front+tag+'.v; hierarchy -check -top '+top+'; check -assert'
    p=subprocess.run(['yosys','-Q','-p',cmd],cwd=out,stdout=subprocess.PIPE,stderr=subprocess.STDOUT,text=True,timeout=180)
    (out/(tag+'.log')).write_text(p.stdout)
    diag=[x for x in p.stdout.splitlines() if 'ERROR:' in x]
    cases.append(dict(tag=tag,rule=rule,line=line,exit=p.returncode,diagnostic=diag[-1] if diag else ''))
run('control',code,'',0)
for j,m in enumerate([cells[0],cells[len(cells)//2],cells[-1]]):
    for n,rule,marker in [(1,'NET.UNRESOLVED','CHIPSCOPE_UNKNOWN_CELL'),(2,'NET.PIN','CHIPSCOPE_UNKNOWN_PIN')]:
        a,b=m.span(n)
        run(('cell' if n==1 else 'pin')+str(j),code[:a]+marker+code[b:],rule,code.count('\n',0,a)+1)
(out/'reference.json').write_text(json.dumps(cases,indent=2))
PY
exit "$rc"
