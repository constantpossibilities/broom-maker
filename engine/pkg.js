// Parses a UE 4.27 IoStore package header.
const fs=require("fs");
let G=null;function globals(){if(G)return G;const b=fs.readFileSync(__dirname+"/raw/global.8");G=names(b,0,b.length);return G;}
function names(b,o,len){const r=[];let p=o;while(p<o+len){const h=b.readUInt16BE(p);p+=2;const n=h&0x7fff;if(h&0x8000){if(p&1)p++;r.push(b.toString("utf16le",p,p+n*2));p+=n*2;}else{r.push(b.toString("latin1",p,p+n));p+=n;}}return r;}
function parse(b){const u=(o)=>b.readUInt32LE(o);const h={flags:u(16),cooked:u(20),nn:u(24),ns:u(28),hn:u(32),hs:u(36),imp:u(40),exp:u(44),bun:u(48),gr:u(52),gs:u(56)};
 const N=names(b,h.nn,h.ns);const nm=(o)=>{const i=u(o),n=u(o+4),t=i>>>30,k=i&0x3fffffff;const s=(t===0?N[k]:t===2?globals()[k]:globals()[k])??("?"+i.toString(16));return n?s+"_"+(n-1):s;};
 h.name=nm(0);h.names=N;h.imports=[];for(let o=h.imp;o<h.exp;o+=8)h.imports.push(b.readBigUInt64LE(o).toString(16));
 h.exports=[];for(let o=h.exp;o<h.bun;o+=72)h.exports.push({o,off:Number(b.readBigUInt64LE(o)),size:Number(b.readBigUInt64LE(o+8)),name:nm(o+16),outer:b.readBigUInt64LE(o+24).toString(16),cls:b.readBigUInt64LE(o+32).toString(16),sup:b.readBigUInt64LE(o+40).toString(16),tpl:b.readBigUInt64LE(o+48).toString(16),gi:b.readBigUInt64LE(o+56).toString(16),of:u(o+64).toString(16)});
 h.data=h.gr+h.gs;h.nm=nm;return h;}
module.exports={parse,names,globals};
if(require.main===module)for(const f of process.argv.slice(2)){const b=fs.readFileSync("raw/"+f);const h=parse(b);console.log("==",f,b.length,JSON.stringify({...h,names:undefined,exports:undefined,nm:undefined}));console.log(" names:",h.names.slice(0,60).join(" "));for(const e of h.exports)console.log("  exp",e.name,"off",e.off,"size",e.size,"cls",e.cls,"flags",e.of);console.log("  first",b.subarray(h.data,h.data+96).toString("hex"));}
