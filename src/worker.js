const MiB=1024*1024, LIMIT=40*MiB, TOTAL=160*MiB, MAX=2500;
let used=0,kept=[],omitted=0,sourceOnly=false;
const utf8=new TextDecoder('utf-8');
function queue(x){if(kept.length<MAX)kept.push(x);else omitted++}
async function inflate(bytes,mode,limit){
 const stream=new Blob([bytes]).stream().pipeThrough(new DecompressionStream(mode));
 const reader=stream.getReader();let total=0,parts=[];
 for(;;){const {done,value}=await reader.read();if(done)break;total+=value.length;
 if(total>limit){await reader.cancel();throw Error('Decompressed data exceeds the safety limit.')}parts.push(value)}
 const out=new Uint8Array(total);let i=0;for(let p of parts){out.set(p,i);i+=p.length}return out
}
function archive(b){
 const d=new DataView(b.buffer,b.byteOffset,b.byteLength),u=i=>d.getUint16(i,true),l=i=>d.getUint32(i,true);
 let e=b.length-22;
 for(;e>=Math.max(0,b.length-65557)&&l(e)!==0x06054b50;e--){}
 if(e<0||l(e)!==0x06054b50)throw Error('Unsupported ZIP directory. Extract the archive locally.');
 const n=u(e+10);let p=l(e+16),files=[];
 if(n>10000)throw Error('More than 10,000 ZIP entries or unsupported ZIP64 directory.');
 for(let i=0;i<n;i++){
   if(l(p)!==0x02014b50)throw Error('Damaged ZIP directory.');
   const flags=u(p+8),method=u(p+10),cz=l(p+20),sz=l(p+24),len=u(p+28),offset=l(p+42),crc=l(p+16);
   const name=utf8.decode(b.subarray(p+46,p+46+len));
   p+=46+len+u(p+30)+u(p+32);
   if(name.endsWith('/')||name.startsWith('__MACOSX/'))continue;
   files.push({name,size:sz,get:async limit=>{
     if(flags&1)throw Error('Encrypted ZIP entry. Extract it locally.');
     if(l(offset)!==0x04034b50||![0,8].includes(method))throw Error('Unsupported ZIP compression.');
     if(sz>limit)throw Error('Entry exceeds the selected size budget.');
     const start=offset+30+u(offset+26)+u(offset+28);
     const raw=b.subarray(start,start+cz);
     const val=method===8?await inflate(raw,'deflate-raw',limit):raw;
     if(val.length!==sz)throw Error('ZIP entry size mismatch.');
     let check=0xffffffff;
     for(const c of val)check=(check>>>8)^crcTable[(check^c)&255];
     if((~check>>>0)!==crc)throw Error('ZIP entry checksum mismatch.');
     return val
   }})
 }
 return files
}
const crcTable=Array.from({length:256},(_,x)=>{for(let i=0;i<8;i++)x=x&1?(x>>>1)^0xedb88320:x>>>1;return x>>>0});
function unxml(s){return s.replace(/<[^>]*>/g,'').replaceAll('&lt;','<').replaceAll('&gt;','>').replaceAll('&quot;','"').replaceAll('&apos;',"'").replaceAll('&amp;','&')}
async function office(bytes,doc){
 const entries=archive(bytes);let size=0;
 const get=async e=>{const b=await e.get(16*MiB-size);size+=b.length;return utf8.decode(b)};
 if(doc){
   const e=entries.find(e=>e.name==='word/document.xml');if(!e)throw Error('No main Word document.');
   return unxml((await get(e)).replace(/<\/w:p>\s*<\/w:tc>/g,' | ').replace(/<\/w:p>|<\/w:tr>/g,'\n').replace(/<w:(?:tab|br)[^>]*\/>/g,' '))
 }
 const shared=entries.find(e=>e.name==='xl/sharedStrings.xml');
 let strings=shared?[...(await get(shared)).matchAll(/<si\b[^>]*>([\s\S]*?)<\/si>/g)].map(m=>unxml(m[1])):[];
 let rows=[],chars=0;
 for(const e of entries.filter(e=>/^xl\/worksheets\/sheet\d+\.xml$/.test(e.name))){
   for(const row of (await get(e)).matchAll(/<row\b[^>]*>([\s\S]*?)<\/row>/g)){
     let fields=[];
     for(const m of row[1].matchAll(/<c\b([^>]*)>([\s\S]*?)<\/c>/g)){
       const v=unxml(m[2].replace(/<f\b[^>]*>[\s\S]*?<\/f>/g,''));
       const field=/\bt="s"/.test(m[1])?strings[+v]||'':v;
       chars+=field.length;if(chars>8*MiB)throw Error('Worksheet text is too large.');fields.push(field)
     }
     rows.push(fields.join(','))
   }
 }
 return rows.join('\n')
}
async function ingest(path,size,get,depth=0){
 if(kept.length>=MAX){omitted++;return}
 const kind=classify(path),skip=s=>queue({path,size,kind,skip:s});
 try{
   if(sourceOnly&&kind==='Report')return skip('Excluded in inputs-only mode.');
   if(['Binary','PDF','Other','Activity'].includes(kind))return skip(({Binary:'Proprietary or binary data. Export a text view.',PDF:'Paste selectable PDF text into Requirements or use the optional PDF helper.',Other:'Unsupported extension. Export a supported view.',Activity:'Activity waveforms require a power or simulation engine.'})[kind]);
   if(size>LIMIT&&kind!=='Stream'&&kind!=='ZIP')return skip('Exceeds the 40 MiB per-file budget.');
   if(size>TOTAL&&kind==='ZIP')return skip('ZIP exceeds 160 MiB. Select an extracted subset.');
   const gzip=/\.gz$/i.test(path);
   if(kind==='Stream'&&gzip&&size>LIMIT)return skip('Extract this large compressed layout to check its signature.');
   let b=await get(kind==='Stream'&&!gzip?32:undefined);
   if(kind==='ZIP'){
     if(depth)return skip('Nested archives are not expanded.');
     for(const e of archive(b)){
       if(kept.length>=MAX){omitted++;continue}
       await ingest(path+'/'+e.name,e.size,()=>e.get(Math.min(LIMIT,TOTAL-used)),1)
     }return
   }
   if(gzip)b=await inflate(b,'gzip',Math.min(LIMIT,TOTAL-used));
   if(kind==='Stream'){
     const header=/\.oas(?:is)?(?:\.gz)?$/i.test(path)?utf8.decode(b.slice(0,13)).startsWith('%SEMI-OASIS'):b.length>=6&&b[0]===0&&b[1]===6&&b[2]===0&&b[3]===2;
     return queue({path,kind,size,header})
   }
   if(b.length+used>TOTAL)return skip('Total decoded file budget reached. Scan a smaller selection.');
   used+=b.length;
   let text,note;
   if(/\.(?:docx|xlsx)$/i.test(path)){
     text=await office(b,/\.docx$/i.test(path));
     const decoded=new TextEncoder().encode(text).byteLength;
     if(used+decoded>TOTAL)return skip('Extracted Office content exceeds the total decoded file budget.');
     used+=decoded;note='Text extraction only. Line numbers refer to extracted text, not page or sheet coordinates.'
   }else if(b[0]===255&&b[1]===254)text=new TextDecoder('utf-16le').decode(b);
   else if(b[0]===254&&b[1]===255)text=new TextDecoder('utf-16be').decode(b);
   else if(b.subarray(0,4096).includes(0))return skip('Binary data found. Supply a text export.');
   else text=utf8.decode(b);
   if(text.includes('\ufffd'))note='Text decoding replaced some characters. Export as UTF-8.';
   queue({path,kind,size,text,note})
 }catch(e){skip('Could not read file. '+String(e.message).slice(0,130))}
}
self.onmessage=async ev=>{
 try{
   let {items,opt}=ev.data;kept=[];used=0;omitted=0;sourceOnly=opt.sourceOnly;
   for(let i=0;i<items.length;i++){
     const e=items[i];if(i%20===0)postMessage({progress:'Reading '+e.path,i,n:items.length});
     const first=kept.length;
     if(e.blob)await ingest(e.path,e.blob.size,async limit=>new Uint8Array(await (limit?e.blob.slice(0,limit):e.blob).arrayBuffer()));
     else queue(e)
     if(e.blob?.webkitRelativePath)for(let j=first;j<kept.length;j++)kept[j].root=e.path.split('/')[0]
   }
   if(omitted)kept.push({path:omitted+' additional entries',kind:'Limit',skip:'File count exceeds '+MAX+'. Split the project by view.'});
   const report=analyze(kept,opt,(path,i,n)=>{if(i%7===0||n<20)postMessage({progress:'Checking '+path,i,n})});
   postMessage({report})
 }catch(e){postMessage({error:e.message})}
};
