// Directed, module-local dependency graph. Project files are never executed.
 // Do not infer arcs through sequential primitives or unknown black boxes.
 for(const rec of modules){
   if(rec.type==='tb')continue;
   const f=rec.f,adj=new Map(),writers=new Map();
   let arcs=0;
   function edge(a,b,line,gate){
     if(arcs>=180000){note(f,'Structural graph truncated at 180,000 edges.');return}
     if(!adj.has(a))adj.set(a,[]);
     adj.get(a).push({b,line,gate});arcs++
   }
   for(const [a,b,line] of rec.arcs||[])edge(a,b,line,'');
   for(const c of rec.cells||[]){
     const cells=libs.get(c.cell);
     if(!cells||cells.some(x=>x.sequential))continue;
     const model=cells[0];
     for(const [key,out]of model.pins){
       if(out.dir!=='output'||!out.fn||out.pg||!c.nets.has(key))continue;
       const driver=c.nets.get(key),prev=writers.get(driver);
       if(prev&&prev.id!==c.id)issue('NET.DRIVERS','review',5,f,c.line,'Shared cell output net '+driver,prev.id+' and '+c.id+' appear to drive the same net in '+rec.name+'.','Check tri-state enables, hierarchy and library direction.',prev,rec.name+':'+driver);
       writers.set(driver,{f,line:c.line,id:c.id});
       if(cells.some(x=>x.pins.get(key)?.fn!==out.fn))continue;
       for(const field of new Set(out.fn.match(/[a-zA-Z_][\w$]*/g)||[])){
         if(model.pins.get(field)?.dir==='input'&&c.nets.has(field))edge(driver,c.nets.get(field),c.line,c.id)
       }
     }
   }
   const status=new Map(),path=new Map();
   for(const a of adj.keys()){
     if(status.has(a))continue;
     const pending=[{n:a,i:0}];path.set(a,0);status.set(a,1);
     while(pending.length){
       const node=pending.at(-1),list=adj.get(node.n);
       if(!list||node.i===list.length){status.set(node.n,2);path.delete(node.n);pending.pop();continue}
       const e=list[node.i++],b=e.b;
       if(status.get(b)===1){
         const j=path.get(b),chunk=pending.slice(j,j+12).map(p=>p.n);
         const sample=pending.length-j>12?chunk.join(' → ')+' → … → '+b:[...chunk,b].join(' → ');
         const arc=adj.get(b)?.[pending[j].i-1];
         issue('RTL.LOOP','review',rec.type==='gate'?5:1,f,e.line,'Possible combinational loop in '+rec.name,'Dependency cycle: '+sample+'. Simple assignments and known Liberty output functions only.','Trace the cycle in the elaborated design. Confirm mode constraints and intended feedback before changing RTL.',arc&&arc.line!==e.line?{f,line:arc.line}:null,rec.name+':'+b)
       }else if(!status.has(b)){
          status.set(b,1);path.set(b,pending.length);pending.push({n:b,i:0})
       }
     }
   }
   rec.arcs=null;rec.cells=null;
 }
 for(const [n,group] of libs){
   const head=group[0];if(group.length<2||!head.pins.size)continue;
   for(const other of group.slice(1)){
     if(!other.pins.size)continue;
     const mismatch=[...head.pins].find(([name,p])=>!p.pg&&(!other.pins.has(name)||(p.dir&&other.pins.get(name).dir&&p.dir!==other.pins.get(name).dir)));
     if(mismatch)issue('LIB.CORNER','review',3,other.f,other.line,'Inconsistent interface for '+n,'Pin '+mismatch[0]+' is absent or has a different direction between Liberty views.','Match the same cell release, pin naming and operating corners before assembling the library set.',head,n)
   }
 }
