// Shared pieces for writing game files: a byte writer, the installed game (read only), package editing and the container writer.
const fs=require("fs"),path=require("path"),crypto=require("crypto");
const G=__dirname,S=require(G+"/store.js"),P=require(G+"/pkg.js"),K=require(G+"/sk.js"),X=require(G+"/tx.js"),N=require("./names.js");
const sha=(b)=>crypto.createHash("sha1").update(b).digest();
class W{constructor(){this.a=[];this.n=0;}raw(b){this.a.push(b);this.n+=b.length;return this;}num(size,fn,v){const b=Buffer.alloc(size);b[fn](v);return this.raw(b);}
 u8(v){return this.num(1,"writeUInt8",v);}u16(v){return this.num(2,"writeUInt16LE",v);}i16(v){return this.num(2,"writeInt16LE",v);}u32(v){return this.num(4,"writeUInt32LE",v);}i32(v){return this.num(4,"writeInt32LE",v);}f(v){return this.num(4,"writeFloatLE",v);}i64(v){return this.num(8,"writeBigInt64LE",BigInt(v));}
 zero(n){return this.raw(Buffer.alloc(n));}str(s){const b=Buffer.from(s+"\0","latin1");return this.i32(b.length).raw(b);}bulk(size,count,b){if(size*count!==b.length)throw new Error("bulk size "+size+"*"+count+" != "+b.length);return this.i32(size).i32(count).raw(b);}get b(){return Buffer.concat(this.a);}}
const tocs=["pakchunk0-WindowsNoEditor.utoc","pakchunk0optional-WindowsNoEditor.utoc"].map(n=>{const t=S.openToc(S.DIR+n);return{t,f:S.files(t)};});
// the game's other parts, only opened when something is not in the main one
let rest;const others=()=>rest??=fs.readdirSync(S.DIR).filter(n=>/^pakchunk.*\.utoc$/.test(n)&&!/^pakchunk0(optional)?-/.test(n)).map(n=>{const t=S.openToc(S.DIR+n);return{t,f:S.files(t),n};});
const has=(p)=>tocs.some(({f})=>f.has(p)),cache=new Map();
const game=(p)=>{if(!cache.has(p)){const x=tocs.find(({f})=>f.has(p))??others().find(({f})=>f.has(p));if(!x)throw new Error("the game has no "+p);const i=x.f.get(p);cache.set(p,{id:Buffer.from(S.chunk(x.t,i).id),data:Buffer.from(S.read(x.t,i))});}return cache.get(p);};
const readHeader=({t})=>{let i=0;while(t.b[t.ids+i*12+11]!==10)i++;const c=S.read(t,i);const algo=Buffer.from(c.subarray(20,28));const np=c.readInt32LE(28),st=32+np*8+4;const at=new Map();for(let k=0;k<np;k++)at.set(c.subarray(32+k*8,40+k*8).toString("hex"),st+k*32);
 return{algo,entry(id){const o=at.get(id);if(o===undefined)return null;const n=c.readUInt32LE(o+24),off=c.readUInt32LE(o+28);return{fixed:Buffer.from(c.subarray(o,o+24)),imports:Buffer.from(c.subarray(o+24+off,o+24+off+n*8))};}};};
const header=(()=>{const main=readHeader(tocs[0]);return{algo:main.algo,entry(id){let e=main.entry(id);if(!e)for(const x of others()){x.head??=readHeader(x);if(e=x.head.entry(id))break;}if(!e)throw new Error("no store entry");return e;}};})();
// where each export's data really lies (they are stored in the order of the bundle list, not of the export list)
function where(b,h){const bun=h.bun+(h.gr-h.bun-h.exports.length*16),out={};let at=h.data;for(let i=0;i<h.exports.length*2;i++)if(b.readUInt32LE(bun+i*8+4)===1){const k=b.readUInt32LE(bun+i*8);out[k]=at;at+=h.exports[k].size;}if(at!==b.length)throw new Error("package length");return out;}
const list=(b,h,p)=>{const q=new K.R(b,p.at,h.names);const c=q.i32();q.name();q.name();q.i32();q.i32();q.name();q.p+=17;return Array.from({length:c},()=>K.props(q));};
// the game keeps a checksum beside each name; they are copied from packages that already hold the same name
const hashes=new Map();function learn(b){const h=P.parse(b);h.names.forEach((n,i)=>hashes.set(n,Buffer.from(b.subarray(h.hn+8+i*8,h.hn+16+i*8))));}
// adds names at the end of a package's list; every number inside the package keeps its meaning
function addNames(b,add){const h=P.parse(b);add=add.filter(n=>!h.names.includes(n));if(!add.length)return{b,h};
 const nb=Buffer.concat(add.map(n=>{const s=Buffer.from(n,"latin1"),l=Buffer.alloc(2);l.writeUInt16BE(s.length);return Buffer.concat([l,s]);}));
 const names=Buffer.concat([b.subarray(h.nn,h.nn+h.ns),nb]),pad=Buffer.alloc((8-(h.nn+names.length)%8)%8);
 const hs=Buffer.concat([b.subarray(h.hn,h.hn+h.hs),...add.map(n=>{if(!hashes.has(n))throw new Error("no checksum for "+n);return hashes.get(n);})]);
 const top=Buffer.from(b.subarray(0,h.nn)),hn=h.nn+names.length+pad.length,move=hn+hs.length-h.imp;if(h.hn+h.hs!==h.imp||move%8)throw new Error("package layout");
 top.writeUInt32LE(names.length,28);top.writeUInt32LE(hn,32);top.writeUInt32LE(hs.length,36);for(const o of[40,44,48,52])top.writeUInt32LE(b.readUInt32LE(o)+move,o);
 const out=Buffer.concat([top,names,pad,hs,b.subarray(h.imp)]);return{b:out,h:P.parse(out)};}
// files: {path,id,data}; writes <name>.pak/.utoc/.ucas
// swap: [[stock file, our file], ...] the game loads ours wherever the stock one is asked for
function container(OUT,NAME,files,swap=[],quiet=false){files=[...files];const cid=sha(Buffer.from(NAME+" container"));cid[7]|=0x40;const CID=Buffer.from(cid.subarray(0,8));
 {const pk=files.filter(f=>f.id[11]===2);const o=new W(),se=new W(),im=new W();let imAt=pk.length*32;
  pk.forEach((f,i)=>{const e=f.entry??header.entry(f.id.subarray(0,8).toString("hex"));e.fixed=Buffer.from(e.fixed);e.fixed.writeBigUInt64LE(BigInt(f.data.length),0);se.raw(e.fixed).u32(e.imports.length/8).u32(e.imports.length?imAt-(i*32+24):0);im.raw(e.imports);imAt+=e.imports.length;});
  const entries=Buffer.concat([se.b,im.b]);o.raw(CID).u32(pk.length).i32(0).i32(8).raw(header.algo).i32(pk.length);pk.forEach(f=>o.raw(f.id.subarray(0,8)));o.i32(entries.length).raw(entries).i32(0).i32(swap.length);for(const p of swap)p.forEach(x=>o.raw(Buffer.isBuffer(x)?x:N.file(x)));
  files.unshift({id:Buffer.concat([CID,Buffer.from([0,0,0,10])]),data:o.b});}
 const BLOCK=0x100000,cas=[],blocks=[],ol=[],metas=[];let fileAt=0,virt=0;
 for(const f of files){const v=Buffer.alloc(10);v.writeUIntBE(virt,0,5);v.writeUIntBE(f.data.length,5,5);ol.push(v);
  for(let a=0;a<f.data.length;a+=BLOCK){const d=f.data.subarray(a,a+BLOCK),e=Buffer.alloc(12);e.writeUIntLE(fileAt,0,5);e.writeUIntLE(d.length,5,3);e.writeUIntLE(d.length,8,3);blocks.push(e);const pad=(16-d.length%16)%16;cas.push(d,Buffer.alloc(pad));fileAt+=d.length+pad;}
  virt+=Math.ceil(f.data.length/BLOCK)*BLOCK;metas.push(Buffer.concat([sha(f.data),Buffer.alloc(13)]));}
 const strs=[],si=new Map(),st=(s)=>{if(!si.has(s)){si.set(s,strs.length);strs.push(s);}return si.get(s);},NO=0xffffffff;const dirs=[{name:NO,child:NO,next:NO,file:NO,sub:new Map()}],fl=[];
 files.forEach((f,i)=>{if(!f.path)return;const seg=f.path.replace(/^\/Game\//,"Phoenix/Content/").split("/");let d=dirs[0];for(const s of seg.slice(0,-1)){if(!d.sub.has(s)){const n={name:st(s),child:NO,next:d.child,file:NO,sub:new Map()};d.child=dirs.length;dirs.push(n);d.sub.set(s,n);}d=d.sub.get(s);}fl.push([st(seg.at(-1)),d.file,i]);d.file=fl.length-1;});
 const di=new W();di.str("../../../").i32(dirs.length);dirs.forEach(d=>di.u32(d.name).u32(d.child).u32(d.next).u32(d.file));di.i32(fl.length);fl.forEach(f=>f.forEach(v=>di.u32(v)));di.i32(strs.length);strs.forEach(s=>di.str(s));
 const H=Buffer.alloc(144);H.write("-==--==--==--==-",0,"latin1");H[16]=3;[[20,144],[24,files.length],[28,blocks.length],[32,12],[36,0],[40,32],[44,BLOCK],[48,di.n],[52,1]].forEach(([o,v])=>H.writeUInt32LE(v,o));CID.copy(H,56);H[80]=8;H.fill(255,88,96);
 const toc=Buffer.concat([H,...files.map(f=>f.id),...ol,...blocks,di.b,...metas]);
 const idx=new W(),phi=Buffer.alloc(8),fdi=Buffer.alloc(4);const isz=4+10+4+8+(4+16+20)*2+4+4;idx.str("../../../").i32(0).i64(0x5354524d).i32(1).i64(isz).i64(8).raw(sha(phi)).i32(1).i64(isz+8).i64(4).raw(sha(fdi)).i32(0).i32(0);if(idx.n!==isz)throw new Error("pak index "+idx.n);
 const pak=new W();pak.raw(idx.b).raw(phi).raw(fdi).zero(16).u8(0).u32(0x5A6F12E1).u32(11).i64(0).i64(isz).raw(sha(idx.b)).zero(160);
 fs.mkdirSync(OUT,{recursive:true});for(const[x,b]of[["pak",pak.b],["utoc",toc],["ucas",Buffer.concat(cas)]]){fs.writeFileSync(path.join(OUT,NAME+"."+x),b);if(!quiet)console.log(NAME+"."+x,b.length);}}
// What a finished container holds and which files it redirects. ids and sources as hex
function places(file){const t=S.openToc(file);let i=0;while(t.b[t.ids+i*12+11]!==10)i++;const c=Buffer.from(S.read(t,i)),n=c.readInt32LE(28);let q=32+n*8;const len=c.readInt32LE(q),E=q+4,entries=new Map();
 for(let k=0;k<n;k++){const o=E+k*32,m=c.readUInt32LE(o+24),off=c.readUInt32LE(o+28);entries.set(c.subarray(32+k*8,40+k*8).toString("hex"),{fixed:Buffer.from(c.subarray(o,o+24)),imports:Buffer.from(c.subarray(o+24+off,o+24+off+m*8))});}
 q=E+len;if(c.readInt32LE(q)!==0)throw new Error("this container has languages in it");const s=c.readInt32LE(q+4),swaps=[];for(let k=0;k<s;k++)swaps.push([Buffer.from(c.subarray(q+8+k*16,q+16+k*16)),Buffer.from(c.subarray(q+16+k*16,q+24+k*16))]);if(q+8+s*16!==c.length)throw new Error("container header length");return{t,entries,swaps};}
// Writes a container again without some of its files and redirects; everything else stays as it was.
function trim(file,OUT,drop,dropSwaps){const{t,entries,swaps}=places(file),paths=new Map([...S.files(t)].map(([p,i])=>[i,p])),keep=[];
 for(let i=0;i<t.n;i++){const c=S.chunk(t,i),id=Buffer.from(c.id),pkg=id.subarray(0,8).toString("hex");if(c.type===10||drop.has(pkg))continue;keep.push({id,path:paths.get(i),data:Buffer.from(S.read(t,i)),entry:c.type===2?entries.get(pkg):undefined});}
 container(OUT,path.basename(file,".utoc"),keep,swaps.filter(([a])=>!dropSwaps.has(a.toString("hex"))),true);return{was:t.n-1,now:keep.length};}
// Puts a changed list of names, links and arrows between files into a package. opt: rename(name), links: Map(old link hex -> new link), files: Map(old id hex -> new id), wait: ids to wait for as well
function rework(b,opt){const h=P.parse(b),names=h.names.map(n=>opt.rename?.(n)??n);const parts=[];for(const n of names){const s=Buffer.from(n,"latin1"),l=Buffer.alloc(2);l.writeUInt16BE(s.length);parts.push(l,s);}if(names.some(n=>/[^\x20-\x7e]/.test(n)))throw new Error("name");
 const blob=Buffer.concat(parts),pad=Buffer.alloc((8-(h.nn+blob.length)%8)%8),hs=Buffer.concat([b.subarray(h.hn,h.hn+8),...names.map(N.name)]);if(h.hn+h.hs!==h.imp||hs.length!==h.hs)throw new Error("package layout");
 const top=Buffer.from(b.subarray(0,h.nn)),hn=h.nn+blob.length+pad.length,move=hn-h.hn;top.writeUInt32LE(blob.length,28);for(const o of[32,40,44,48,52])top.writeUInt32LE(b.readUInt32LE(o)+move,o);
 const mid=Buffer.from(b.subarray(h.imp,h.gr));for(let o=0;o<h.exp-h.imp;o+=8){const n=opt.links?.get(mid.subarray(o,o+8).toString("hex"));if(n)n.copy(mid,o);}
 const g=Buffer.from(b.subarray(h.gr,h.data));let p=4;const c=g.readInt32LE(0);for(let i=0;i<c;i++){const n=opt.files?.get(g.subarray(p,p+8).toString("hex"));if(n)n.copy(g,p);p+=12+g.readInt32LE(p+8)*8;}if(p!==g.length)throw new Error("arrows between files");
 const more=(opt.wait??[]).map(id=>Buffer.concat([id,Buffer.from([1,0,0,0, 0,0,0,0, 0,0,0,0])]));g.writeInt32LE(c+more.length,0);top.writeUInt32LE(g.length+more.length*20,56);
 return Buffer.concat([top,blob,pad,hs,mid,g,...more,b.subarray(h.data)]);}
const full=(h,b,home,k)=>{const x=h.exports[k],o=b.readBigUInt64LE(x.o+24);return(o===0xffffffffffffffffn?home:full(h,b,home,Number(o)))+"/"+x.name;};
// A game file under a new name of the same length: the game then reads ours even while it still holds the original.
//   src: stock path without ending, to: new path, data: changed contents if any, rename: also for names inside, swaps: [{from,to,links}] files this one uses that got new names too, wait: extra files that must be there first
function copy(src,to,{data,rename=(n)=>n,swaps=[],wait=[]}={}){if(to.length!==src.length)throw new Error("name length");const g=game(src+".uasset"),b0=data??g.data,h0=P.parse(b0);if(h0.names[b0.readUInt32LE(0)]!==src)throw new Error("this is not "+src);
 const nm=(n)=>n===src?to:swaps.find(s=>s.from===n)?.to??rename(n);const files=new Map(swaps.map(s=>[N.file(s.from).toString("hex"),N.file(s.to)])),links=new Map(swaps.flatMap(s=>[...s.links]));
 const b=rework(b0,{rename:nm,links,files,wait:wait.map(N.file)}),h=P.parse(b),own=new Map();
 h.exports.forEach((x,k)=>{if(x.gi==="ffffffffffffffff")return;const old=N.link(full(h0,b0,src,k)),neu=N.link(full(h,b,to,k));if(!b.subarray(x.o+56,x.o+64).equals(old))throw new Error("link of "+x.name);neu.copy(b,x.o+56);own.set(old.toString("hex"),neu);});
 const e=header.entry(g.id.subarray(0,8).toString("hex")),im=[];for(let i=0;i<e.imports.length;i+=8){const id=e.imports.subarray(i,i+8);im.push(files.get(id.toString("hex"))??id);}
 const id=N.file(to);return{file:{path:to+".uasset",id:Buffer.concat([id,g.id.subarray(8)]),data:b,entry:{fixed:e.fixed,imports:Buffer.concat([...im,...wait.map(N.file)])}},swap:{from:src,to,links:own}};}
// everything in a file that other files may point at, by its whole path
const shown=(b,home)=>{const h=P.parse(b);return h.exports.map((x,k)=>x.gi==="ffffffffffffffff"?null:full(h,b,home,k)).filter(Boolean);};
module.exports={trim,places,shown,N,rework,copy,W,S,P,K,X,game,has,where,list,learn,addNames,hashes,container,sha,tocs,header};
