function physical(f,entry){
   if(f.kind==='Stream'){
     f.state='Header only';
     if(entry.header){mark('gds',f);note(f,'Layout signature recognized. Geometry and connectivity are not decoded.')}
     else issue('PV.STREAM','review',10,f,1,'Layout header not recognized','The file does not match the expected GDSII or OASIS prefix.','Check compression, format and export integrity.');
     return
   }
   if(f.kind==='Technology'){
     if(/qrc|tluplus|tlu\+|\.ict|\.itf|cap.?table/i.test(f.path))mark('rc',f);
     note(f,'Technology file inventory and node hints only. Validate the deck in its native tool.');f.state='Inventory';return
   }
   if(f.kind==='Activity'){note(f,'Activity file inventory only.');f.state='Inventory';return}
   if(f.kind==='Liberty'){
     const s=clean(f,'lib');balance(f,s,'lib');
     let stack=[],cell=null,pin=null,group=null;
     const token=/\b(library|cell|pin|bus|pg_pin)\s*\(\s*(?:"([^"]+)"|([^()\s]+))\s*\)\s*\{|\b(time_unit|direction|nom_voltage|nom_temperature|nom_process)\s*:\s*"?([^";\s]+)"?\s*;|\bfunction\s*:\s*"([^"]+)"\s*;|\b((?:ff|latch)(?:_bank)?|statetable)\s*\(|"(?:\\[\s\S]|[^"\\])*"|[{}]/g;
     for(const m of s.matchAll(token)){
       if(m[1]){
         const n=m[2]||m[3],line=f.line(m.index);
         stack.push([group,cell,pin]);group=m[1];
         if(group==='library'){mark('lib',f,line,n);detect(f,n,line)}
         if(group==='cell'){
           cell={f,line,n,pins:new Map()};getMap(n,libs,cell);pin=null;
           if(!techs.some(x=>x.f===f))detect(f,n,line)
         }
         if(['pin','pg_pin','bus'].includes(group)&&cell){
           pin={f,line,dir:'',pg:group==='pg_pin'};cell.pins.set(n,pin)
         }
       }else if(m[4]){
         const key=m[4],v=m[5],line=f.line(m.index);
         if(key==='time_unit')units.set(f.path,{f,line,v});
         if(key==='direction'&&pin)pin.dir=v.toLowerCase();
         if(key==='nom_voltage'||key==='nom_temperature')metrics.push({file:f.path,line,label:key,value:v,stage:3})
       }else if(m[6]&&pin)pin.fn=m[6];
       else if(m[7]&&cell)cell.sequential=true;
       else if(m[0]==='{'){stack.push([group,cell,pin]);group='other'}
       else if(m[0]==='}'&&stack.length)[group,cell,pin]=stack.pop()
     }
     if(!f.used.length)note(f,'No Liberty library group recognized. Check whether this is a SPICE .lib file.');
     return
   }
   if(f.kind==='LEF'){
     const s=f.text.replace(/#[^\n]*/g,x=>' '.repeat(x.length));
     let macro=null,pin=null,layer=null,site=null;
     const tokens=/\b(DATABASE\s+MICRONS|MANUFACTURINGGRID|VERSION|TYPE|DIRECTION|WIDTH|USE|SIZE|LAYER|SITE|MACRO|PIN|END)[ \t]+([^\s;]+)(?:[ \t]+BY[ \t]+([^\s;]+))?/gi;
     for(const m of s.matchAll(tokens)){
       const k=m[1].toUpperCase(),n=m[2],line=f.line(m.index);
       if(/^DATABASE/.test(k)){if(+n>0)dbus.push({f,line,v:+n});else issue('LEF.UNITS','error',3,f,line,'Invalid LEF database scale',n,'Check DATABASE MICRONS against the technology LEF.');continue}
       if(k==='MANUFACTURINGGRID'){mark('tech',f,line);if(+n<=0)issue('LEF.GRID','error',3,f,line,'Manufacturing grid is nonpositive',n,'Use the PDK grid.')}
       if(k==='END'){
         if(pin&&pin.n===n)pin=null;
         else if(macro&&macro.n===n){macro=null;pin=null}
         else if(layer&&layer.n===n)layer=null;
         else if(site&&site.n===n)site=null;
         continue
       }
       if(k==='MACRO'){
         if(macro)issue('LEF.END','review',3,f,macro.line,'Unclosed LEF macro '+macro.n,'Another MACRO began before its END name.','Check the macro terminator.');
         macro={f,line,n,pins:new Map()};pin=null;getMap(n,macros,macro);mark('macro',f,line,n);if(!techs.some(x=>x.f===f))detect(f,n,line)
       }else if(k==='PIN'&&macro){pin={f,line,n,dir:''};macro.pins.set(n,pin)}
       else if(k==='DIRECTION'&&pin)pin.dir=n.toLowerCase();
       else if(k==='USE'&&pin)pin.pg=/power|ground/i.test(n);
       else if(k==='SIZE'&&m[3]&&(macro||site)){
         let target=macro||site;target.w=+n;target.h=+m[3];
         if(target.w<=0||target.h<=0)issue('LEF.SIZE','review',3,f,line,'Nonpositive LEF dimensions',target.n+' has size '+n+' by '+m[3]+'.','Check this abstract against the physical library. Special cells may have zero area.')
       }
       else if(k==='SITE'){
         if(macro){macro.site=n;siteRefs.push({n,f,line,stage:3})}
         else {site={n,f,line};sites.set(n,site);mark('tech',f,line)}
       }
       else if(k==='LAYER'){
         if(macro){if(layerRefs.length<100000)layerRefs.push({n,f,line,stage:3})}
         else if(!/^\s*;/.test(s.slice(m.index+m[0].length,m.index+m[0].length+30))){layer={n,f,line};layers.set(n,layer);mark('tech',f,line)}
       }
       else if(k==='TYPE'&&layer)layer.type=n;
       else if(k==='WIDTH'&&layer&&+n<=0)issue('LEF.WIDTH','review',3,f,line,'Nonpositive layer width',layer.n+' width = '+n,'Verify against the correct technology release.')
     }
     if(macro)issue('LEF.END','review',3,f,macro.line,'Unclosed LEF macro '+macro.n,'No matching END was found.','Check for truncation or a wrong END name.');
     if(!f.used.length)note(f,'No supported LEF blocks found.');return
   }
   if(f.kind==='DEF'){
     const s=f.text.replace(/#[^\n]*/g,x=>' '.repeat(x.length));
     const design=s.match(/\bDESIGN\s+(\S+?)\s*;/i);
     const scale=s.match(/\bUNITS\s+DISTANCE\s+MICRONS\s+(\d+)/i);
     const d={f,units:scale?+scale[1]:null,line:scale?f.line(scale.index):1,components:new Map(),pins:new Map()};
     if(design){designs.push({n:design[1],f,line:f.line(design.index)});mark('def',f,f.line(design.index))}
     else issue('DEF.DESIGN','review',6,f,1,'DEF design name not visible','No DESIGN name was found.','Check this is a full export.');
     if(!/\bEND\s+DESIGN\b/i.test(s))issue('DEF.END','review',6,f,1,'No END DESIGN found','The DEF may be incomplete.','Check the export or transferred file.');
     if(d.units===0)issue('DEF.SCALE','error',6,f,d.line,'Invalid database units','DEF units cannot be zero.','Check the technology export.');
     const die=s.match(/\bDIEAREA\s*\(\s*(-?\d+)\s+(-?\d+)\s*\)\s*\(\s*(-?\d+)\s+(-?\d+)\s*\)\s*;/i);
     if(die){
       d.box=die.slice(1).map(Number);let [x,y,u,v]=d.box;
       if(u<=x||v<=y){d.box=null;issue('DEF.DIE','error',6,f,f.line(die.index),'Invalid rectangular die area','Upper-right coordinates must be above and to the right of the lower-left corner.','Check die units and coordinate order.');}
       else if(d.units>0)metrics.push({file:f.path,line:f.line(die.index),label:'Die (µm)',value:((u-x)/d.units).toFixed(2)+' × '+((v-y)/d.units).toFixed(2),stage:6})
     }
     for(const row of s.matchAll(/^\s*ROW\s+\S+\s+(\S+)\s+(-?\d+)\s+(-?\d+)/gmi)){
       let line=f.line(row.index+row[0].indexOf('ROW'));mark('rows',f,line);
       if(!d.rowSites)d.rowSites=new Set();
       if(!d.rowSites.has(row[1])){d.rowSites.add(row[1]);siteRefs.push({n:row[1],line,f,stage:6})}
     }
     if(/\bSPECIALNETS\s+[1-9]/i.test(s)&&/\bUSE\s+(?:POWER|GROUND)\b/i.test(s))mark('pdn',f);
     for(const block of s.matchAll(/\b(COMPONENTS|PINS|NETS)\s+(\d+)\s*;([\s\S]*?)\bEND\s+\1\b/gi)){
       const k=block[1].toUpperCase(),body=block[3],off=block.index+block[0].indexOf(';')+1;
       let count=0;const names=new Set();
       for(const m of body.matchAll(/(?:^|;)\s*-\s+([^\s;]+)\s*([^;]*)(?=;)/g)){
         count++;let line=f.line(off+m.index+m[0].indexOf('-')),n=m[1],rest=m[2];
         if(names.has(n))issue('DEF.DUP','error',6,f,line,'Repeated '+k+' name '+n,'Two entries have the same identifier in one section.','Regenerate this DEF from the intended database.');
         names.add(n);
         if(k==='PINS')d.pins.set(n,{f,line});
         if(k==='COMPONENTS'){
           let cell=rest.split(/\s+/)[0];if(!d.components.has(cell))d.components.set(cell,{n:cell,id:n,f,line});
           const p=rest.match(/\+\s*(PLACED|FIXED|COVER)\s*\(\s*(-?\d+)\s+(-?\d+)\s*\)/i);
           if(p){mark('place',f,line);if(d.box){
             const [x,y,u,v]=d.box;
             if(+p[2]<x||+p[2]>u||+p[3]<y||+p[3]>v)issue('DEF.OUTSIDE','review',6,f,line,'Placement origin outside die',n+' at ('+p[2]+', '+p[3]+') lies outside DIEAREA.','Review pad locations, orientation and placement origin.')
           }}
         }
         if(k==='NETS'){
           const route=rest.match(/\+\s*(?:ROUTED|FIXED|COVER)\s+([^\s;]+)/i);
           if(route){mark('route',f,line);if(layerRefs.length<150000)layerRefs.push({f,line,n:route[1],stage:8})}
         }
       }
       if(count!==+block[2])issue('DEF.COUNT','review',6,f,f.line(block.index),k+' count differs from the header',block[2]+' declared and '+count+' records recognized.','Check section boundaries, syntax and possible truncation.')
     }
     defs.push(d);return
   }
   if(f.kind==='SPEF'||f.kind==='SDF'){
     const sp=f.kind==='SPEF';let networks=0,ends=0,head=false;
     f.lines((s,line)=>{
       let n=sp?s.match(/^\s*\*DESIGN\s+"?([^\s"]+)/):s.match(/\(\s*DESIGN\s+"([^"]+)"/i);
       if(n){designs.push({f,line,n:n[1]});head=true}
       if(/^\s*\*D_NET\b/.test(s)){networks++;if(networks===1)mark('spef',f,line);if(+s.trim().split(/\s+/)[2]<0)issue('RC.CAP','review',8,f,line,'Negative total capacitance',s.trim().slice(0,100),'Check extracted values and the parasitic units.')}
       if(/^\s*\*END\b/.test(s))ends++;
       if(sp&&/^\s*\*[RCT]_UNIT\s+/.test(s)&&+s.trim().split(/\s+/)[1]<=0)issue('RC.UNIT','error',8,f,line,'Nonpositive SPEF unit scale',s.trim(),'Review the SPEF header and export settings.')
     });
     if(!head)note(f,'Design identity was not extracted.');
     if(sp&&networks>ends)issue('RC.END','review',8,f,1,'Incomplete parasitic networks',networks+' D_NET blocks and '+ends+' END markers.','Check truncation and net sections.');
     if(!sp){balance(f,clean(f,'lib'),'lib');note(f,'SDF identity and delimiter checks only.')}return
   }
   if(f.kind==='SPICE'){
     const stack=[];
     f.lines((s,line)=>{
       if(/^\s*\*/.test(s))return;
       let m=s.match(/^\s*\.?subckt\s+(\S+)/i);
       if(m){stack.push({n:m[1],f,line});subckts.set(m[1].toLowerCase(),{f,line})}
       m=s.match(/^\s*\.?ends(?:\s+(\S+))?\s*$/i);
       if(m){const x=stack.pop();if(!x||(m[1]&&x.n.toLowerCase()!==m[1].toLowerCase()))issue('SPICE.END','review',3,f,line,'Subcircuit end does not match','Check .SUBCKT and .ENDS names in this view.','Match subcircuit boundaries and included models.',x)}
       const inc=s.match(/^\s*\.?inc(?:lude)?\s+["']?([^"'\s]+)/i);if(inc)ref(f,line,inc[1])
     });
     for(const x of stack)issue('SPICE.OPEN','review',3,f,x.line,'Open subcircuit '+x.n,'No .ENDS line found.','Check subcircuit closure and includes.');
     note(f,'Subcircuit boundaries and literal include paths only.')
   }
 }
