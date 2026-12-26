const fs=require('node:fs'),read=p=>fs.readFileSync(p,'utf8');
const src=n=>read('src/'+n+'.js');
const core=src('engine').replace('/* PARSERS */',()=>['hdl','constraints','physical','reports'].map(src).join('\n')).replace('/* CROSS */',()=>src('cross')+'\n'+src('graph'));
fs.writeFileSync('checker.cjs',core);
if(!fs.existsSync('src/shell.html'))process.exit(0);
const walk=fs.readdirSync('examples/walkthrough').map(path=>({path,text:read('examples/walkthrough/'+path)}));
const worker=core+'\n'+src('worker');
const data=JSON.stringify({Flow:require('./checker.cjs').Flow,walk,worker}).replaceAll('<','\\u003c');
const page=read('src/shell.html').replace('/* STYLE */',()=>read('src/style.css')).replace('/* APP */',()=>('const bundle='+data+';\n'+src('ui')));
fs.writeFileSync('ChipScope.html',page)

fs.writeFileSync('index.html',page);
