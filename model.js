/* ---- PFC form model: read every fillable cell of a Heritage pre-func .docx, fill it, zip it ---- */
const WNS='http://schemas.openxmlformats.org/wordprocessingml/2006/main';
const XNS='http://www.w3.org/XML/1998/namespace';
const BLANK_RE=/_+(?:\._+)?/g;
const YN_RE=/^YES\s*\/\s*NO(\s*\/\s*NA)?$/i;
const HDR_WORDS=new Set(['DESIGN','ACTUAL','DATE','COMMENTS','PRINTED NAME','SIGNATURE','COMPANY NAME','LINE-NEUTRAL','LINE-GROUND','VOLTAGE 1-PHASE','MOTOR','FAN','HEATER','FILTER QUANTITY','EXHAUST FAN','CONDENSER','SUPPLY','CHILLER','1-PHASE VOLTAGE','PUMP','ENTERING','LEAVING','RETURN','SUPPLY FAN','AIR CURTAIN','AHU','CONTROLS','CRAC UNIT','DRY COOLER','HUMIDIFIER','VAV','HEAT PUMP','CONTROL POWER','HEAD PRESSURE','SUCTION PRESSURE','AIR COMPRESSOR','AIR DRYER','COOLING TOWER','SUMP HEATER','HEAT TRACE','PUMP #1','PUMP #2','EXHAUST','CIRCUIT #1','CIRCUIT #2','DESIGN MINIMUM','DESIGN MAXIMUM','RETURN FAN','EXHAUST/RETURN FAN','UNIT','HEAT EXCHANGER','BOILER','COMPRESSOR','EVAPORATOR','INDOOR UNIT','OUTDOOR UNIT','CONDENSING UNIT','FAN COIL','DRIVE']);
const HEAD_KEYS={'PROJECT':'project','JOB NUMBER':'job','TAG / SYSTEM ID':'tag','CONTROL ADDRESS':'control','LOCATION':'location','COMMISSIONED BY':'commissioned','FIXTURE TYPE':'fixture'};
const norm=s=>String(s??'').replace(/\s+/g,' ').trim();
const wk=(el,n)=>[...el.childNodes].filter(c=>c.nodeType===1&&c.namespaceURI===WNS&&c.localName===n);
const ctext=el=>norm([...el.getElementsByTagNameNS(WNS,'t')].map(t=>t.textContent).join(''));
const blanks=t=>(t.match(BLANK_RE)||[]).length;

function rowCells(tr){
  const out=[];let col=0;
  wk(tr,'tc').forEach((tc,i)=>{
    const pr=wk(tc,'tcPr')[0];let span=1;
    if(pr){const gs=wk(pr,'gridSpan')[0];if(gs)span=+gs.getAttributeNS(WNS,'val')||+gs.getAttribute('w:val')||1}
    out.push({i,col,span,text:ctext(tc)});col+=span;
  });
  return out;
}
const covering=(cells,col)=>cells.find(c=>c.col<=col&&col<c.col+c.span);

/* parts: {name: xmlString}. Returns {title, header:[...], sections:[...], fields:{id:field}} */
function parseForm(parts){
  const P=new DOMParser();const fields={};let nid=0;
  const mk=(sec,o)=>{const f=Object.assign({id:'f'+(++nid),sec:sec.id},o);f.nb=blanks(f.tpl||'');fields[f.id]=f;return f};
  // header
  const header=[];let title='';
  for(const name of Object.keys(parts).filter(n=>/^word\/header\d*\.xml$/.test(n)).sort()){
    const doc=P.parseFromString(parts[name],'application/xml');
    [...doc.getElementsByTagNameNS(WNS,'tbl')].forEach((tbl,t)=>{
      let prev='';
      wk(tbl,'tr').forEach((tr,r)=>{
        const cs=rowCells(tr);
        if(cs.length===1){if(prev==='PRE-FUNCTIONAL CHECKLIST'&&!title)title=cs[0].text;prev=cs[0].text}
        cs.forEach((c,k)=>{const lab=c.text.replace(/:$/,'').trim();
          if(c.text.endsWith(':')&&HEAD_KEYS[lab]&&cs[k+1]){
            const key=HEAD_KEYS[lab];let h=header.find(x=>x.key===key);
            if(!h){h={key,label:lab,text:cs[k+1].text,addrs:[]};header.push(h)}
            h.addrs.push({p:name,t,r,c:cs[k+1].i});
          }});
      });
    });
  }
  // body
  const doc=P.parseFromString(parts['word/document.xml'],'application/xml');
  const sections=[];let sid=0;
  const newSec=(kind,t,extra)=>{const s=Object.assign({id:'s'+(++sid),kind,title:norm(t).replace(BLANK_RE,'').replace(/\s+/g,' ').trim()||'Readings',rows:[]},extra||{});sections.push(s);return s};
  const A=(t,r,c)=>({p:'word/document.xml',t,r,c});
  const MEAS=/OPERATIONAL|PERFORMANCE|SETPOINT|HOT \/ CHILLED WATER/;
  [...doc.getElementsByTagNameNS(WNS,'tbl')].forEach((tbl,t)=>{
    let ctx=null,meas=false;
    wk(tbl,'tr').forEach((tr,r)=>{
      const cs=rowCells(tr);if(!cs.length)return;
      const texts=cs.map(c=>c.text);const first=cs[0];const rest=cs.slice(1);const restT=rest.filter(c=>c.text);
      // single-cell rows: titles, notes
      if(cs.length===1){
        if(/^NOTES/i.test(first.text)){ctx=newSec('notes',first.text.replace(/:$/,''),{lines:[]});return}
        if(ctx&&ctx.kind==='notes'){ctx.lines.push({addr:A(t,r,0),text:first.text});return}
        if(blanks(first.text)){const s=ctx&&ctx.kind==='free'?ctx:(ctx=newSec('free',first.text));s.rows.push({kind:'tpl',f:mk(s,{kind:'tpl',label:first.text.replace(BLANK_RE,' ').trim(),tpl:first.text,addr:A(t,r,0)})});return}
        if(first.text){ctx=newSec('free',first.text);return}
        return;
      }
      if(texts.includes('DESIGN')&&texts.includes('ACTUAL')){
        if(MEAS.test(first.text))meas=true;
        ctx=newSec('np',first.text,{measured:meas,dcol:cs.find(c=>c.text==='DESIGN').col,acol:cs.find(c=>c.text==='ACTUAL').col});return}
      const yn=cs.find(c=>YN_RE.test(c.text));
      if(yn&&cs.some(c=>c.text==='DATE'||c.text==='COMMENTS')){
        const d=cs.find(c=>c.text==='DATE'),m=cs.find(c=>c.text==='COMMENTS');
        ctx=newSec('check',first.text,{acol:yn.col,dcol:d?d.col:-1,mcol:m?m.col:-1,opts:/NA/i.test(yn.text)?['YES','NO','NA']:['YES','NO']});return}
      if(restT.length&&restT.every(c=>HDR_WORDS.has(c.text)||/^DESIGN (MIN|MAX)/.test(c.text))&&!rest.some(c=>blanks(c.text))){
        const signoff=restT.some(c=>c.text==='PRINTED NAME');
        ctx=newSec('grid',signoff?'Sign-off':(first.text||(ctx&&ctx.title)||''),{signoff,cols:restT.map(c=>({col:c.col,name:c.text.replace(/^DESIGN /,'')}))});return}
      // data row
      const label=first.text;const used=new Set();
      if(!ctx){ctx=newSec('free',label)}
      const sec=ctx;
      if(sec.kind==='np'){
        const a=covering(cs,sec.acol),d=covering(cs,sec.dcol);
        if(a&&a.i!==0){used.add(a.i);if(d)used.add(d.i);
          const row={kind:'np',label,design:d&&d.i!==a.i?d.text:'',dAddr:d&&d.i!==a.i?A(t,r,d.i):null};
          if(!a.text||blanks(a.text))row.f=mk(sec,{kind:'val',label,tpl:a.text,addr:A(t,r,a.i)});
          else if(d&&d.text===a.text)row.f=mk(sec,{kind:'opt',label,tpl:'',opts:a.text.split(/\s*\/\s*|\s+/).filter(Boolean),addr:A(t,r,a.i)});
          else row.static=a.text;
          if(row.f)sec.rows.push(row);
        }
      }else if(sec.kind==='check'){
        let a=covering(cs,sec.acol);
        if(!a||a.i===0||(a.text&&!YN_RE.test(a.text)))a=cs.find(c=>c.i>0&&YN_RE.test(c.text));
        const shifted=a&&covering(cs,sec.acol)!==a;
        if(a&&a.i!==0&&label){used.add(a.i);
          const row={kind:'check',label};
          row.f=mk(sec,{kind:'opt',label,tpl:'',opts:sec.opts,addr:A(t,r,a.i),check:true});
          let d=sec.dcol>=0&&covering(cs,sec.dcol),m=sec.mcol>=0&&covering(cs,sec.mcol);
          if(shifted){d=cs[a.i+1];m=cs[a.i+2]}
          if(d&&d.i!==a.i&&!d.text){used.add(d.i);row.d=mk(sec,{kind:'date',label:label+' · date',tpl:'',addr:A(t,r,d.i)})}
          if(m&&m.i!==a.i&&(!d||m.i!==d.i)&&!m.text){used.add(m.i);row.m=mk(sec,{kind:'com',label:label+' · comments',tpl:'',addr:A(t,r,m.i)})}
          sec.rows.push(row);
        }
      }else if(sec.kind==='grid'){
        const row={kind:'grid',label,cells:[]};
        for(const col of sec.cols){
          const c=covering(cs,col.col);
          if(!c||c.i===0||used.has(c.i)){row.cells.push(null);continue}
          used.add(c.i);
          if(col.name==='SIGNATURE'){row.cells.push(null);continue}
          if(!c.text||blanks(c.text))row.cells.push(mk(sec,{kind:'val',label:label+' · '+col.name,tpl:c.text,addr:A(t,r,c.i)}));
          else if(YN_RE.test(c.text))row.cells.push(mk(sec,{kind:'opt',label:label+' · '+col.name,tpl:'',opts:['YES','NO','NA'],addr:A(t,r,c.i)}));
          else row.cells.push({static:c.text});
        }
        if(row.cells.some(x=>x&&x.id))sec.rows.push(row);
      }
      // leftover cells with blanks (inline templates such as PANEL #___ BREAKER #___)
      for(const c of cs){
        if(used.has(c.i)||!blanks(c.text))continue;
        if(c.i===0&&sec.kind==='np')continue;
        const lab=c.i===0?c.text.replace(BLANK_RE,' ').replace(/\s+/g,' ').trim():(label&&!blanks(label)?label:sec.title);
        sec.rows.push({kind:'tpl',f:mk(sec,{kind:'tpl',label:lab,tpl:c.text,addr:A(t,r,c.i)})});
      }
    });
  });
  const secs=sections.filter(s=>s.kind==='notes'?s.lines.some(l=>!l.text):s.rows.length);
  // merge consecutive sections that repeat the same header (page-break duplicates)
  const merged=[];
  for(const s of secs){const p=merged[merged.length-1];
    if(p&&p.kind===s.kind&&p.title===s.title&&s.kind!=='notes'){p.rows.push(...s.rows);s.rows.forEach(r=>[r.f,r.d,r.m,...(r.cells||[])].forEach(f=>f&&f.id&&(f.sec=p.id)))}
    else merged.push(s)}
  for(const s of merged){s.plate=s.kind==='np'&&!s.measured;s.motor=s.plate&&/MOTOR|COMPRESSOR|VFD|STARTER/i.test(s.title);
    s.ai=s.plate||(s.kind==='grid'&&/DRIVE|FILTER/i.test(s.title))}
  return {title,header,sections:merged,fields};
}

/* ---- writing ---- */
const CRC_T=(()=>{const t=new Uint32Array(256);for(let n=0;n<256;n++){let c=n;for(let k=0;k<8;k++)c=c&1?0xEDB88320^(c>>>1):c>>>1;t[n]=c>>>0}return t})();
function crc32(u8){let c=0xFFFFFFFF;for(let i=0;i<u8.length;i++)c=CRC_T[(c^u8[i])&255]^(c>>>8);return (c^0xFFFFFFFF)>>>0}
async function streamBytes(u8,ts){return new Uint8Array(await new Response(new Blob([u8]).stream().pipeThrough(ts)).arrayBuffer())}
async function deflateRaw(u8){if(typeof CompressionStream!=='function')return null;try{return await streamBytes(u8,new CompressionStream('deflate-raw'))}catch(e){return null}}
async function inflateRaw(u8){return streamBytes(u8,new DecompressionStream('deflate-raw'))}
function b64bytes(s){const b=atob(s),u=new Uint8Array(b.length);for(let i=0;i<b.length;i++)u[i]=b.charCodeAt(i);return u}
function dosTime(d){return{time:(d.getHours()<<11)|(d.getMinutes()<<5)|(d.getSeconds()>>1),date:((d.getFullYear()-1980)<<9)|((d.getMonth()+1)<<5)|d.getDate()}}
async function buildZip(files,compress){
  const enc=new TextEncoder(),out=[],cen=[];let off=0;const {time,date}=dosTime(new Date());
  for(const f of files){
    const name=enc.encode(f.name),crc=crc32(f.data);let body=f.data,method=0;
    if(compress){const c=await deflateRaw(f.data);if(c&&c.length<f.data.length){body=c;method=8}}
    const lh=new DataView(new ArrayBuffer(30));
    lh.setUint32(0,0x04034b50,true);lh.setUint16(4,20,true);lh.setUint16(6,0x0800,true);lh.setUint16(8,method,true);
    lh.setUint16(10,time,true);lh.setUint16(12,date,true);lh.setUint32(14,crc,true);
    lh.setUint32(18,body.length,true);lh.setUint32(22,f.data.length,true);lh.setUint16(26,name.length,true);
    out.push(new Uint8Array(lh.buffer),name,body);
    const ch=new DataView(new ArrayBuffer(46));
    ch.setUint32(0,0x02014b50,true);ch.setUint16(4,20,true);ch.setUint16(6,20,true);ch.setUint16(8,0x0800,true);ch.setUint16(10,method,true);
    ch.setUint16(12,time,true);ch.setUint16(14,date,true);ch.setUint32(16,crc,true);ch.setUint32(20,body.length,true);
    ch.setUint32(24,f.data.length,true);ch.setUint16(28,name.length,true);ch.setUint32(42,off,true);
    cen.push(new Uint8Array(ch.buffer),name);off+=30+name.length+body.length;
  }
  const cenLen=cen.reduce((a,b)=>a+b.length,0);const end=new DataView(new ArrayBuffer(22));
  end.setUint32(0,0x06054b50,true);end.setUint16(8,files.length,true);end.setUint16(10,files.length,true);end.setUint32(12,cenLen,true);end.setUint32(16,off,true);
  return new Blob([...out,...cen,new Uint8Array(end.buffer)],{type:'application/zip'});
}
function cellAt(doc,a){const tbl=doc.getElementsByTagNameNS(WNS,'tbl')[a.t];if(!tbl)return null;const tr=wk(tbl,'tr')[a.r];if(!tr)return null;return wk(tr,'tc')[a.c]||null}
function setCellText(doc,tc,text){
  const ts=[...tc.getElementsByTagNameNS(WNS,'t')];
  if(ts.length){ts[0].textContent=text;ts[0].setAttributeNS(XNS,'xml:space','preserve');for(const t of ts.slice(1))t.textContent='';return}
  let p=wk(tc,'p')[0];if(!p){p=doc.createElementNS(WNS,'w:p');tc.appendChild(p)}
  const r=doc.createElementNS(WNS,'w:r');const pPr=wk(p,'pPr')[0],mark=pPr&&wk(pPr,'rPr')[0];
  if(mark){const rPr=doc.createElementNS(WNS,'w:rPr');for(const c of mark.childNodes)if(c.nodeType===1&&!['ins','del','rPrChange','moveFrom','moveTo'].includes(c.localName))rPr.appendChild(c.cloneNode(true));if(rPr.childNodes.length)r.appendChild(rPr)}
  const t=doc.createElementNS(WNS,'w:t');t.setAttributeNS(XNS,'xml:space','preserve');t.textContent=text;r.appendChild(t);p.appendChild(r);
}
function compose(tpl,vals){
  if(!blanks(tpl))return String(vals[0]??'').trim();
  let i=0;const s=tpl.replace(BLANK_RE,(m,off)=>{const v=String(vals[i++]??'').trim();if(!v)return m;return (off>0&&!/\s/.test(tpl[off-1])?' ':'')+v+' '});
  return s.replace(/\s+/g,' ').trim();
}
const hasVal=v=>Array.isArray(v)&&v.some(x=>String(x??'').trim());
/* parts: {name: string|Uint8Array}, order: [names]. vals: {fieldId:[...]}, head: {key:text}, notes: string, opt.designCopy */
async function fillDocx(parts,order,model,vals,head,notes,opt={}){
  const edits={};const add=(a,text)=>{(edits[a.p]||(edits[a.p]=[])).push({a,text})};
  for(const h of model.header){const v=norm(head[h.key]);if(v&&v!==h.text)for(const a of h.addrs)add(a,v)}
  for(const f of Object.values(model.fields)){const v=vals[f.id];if(!hasVal(v))continue;add(f.addr,f.kind==='opt'?String(v[0]).trim():compose(f.tpl,v))}
  for(const [a,text] of opt.designAddrs||[])add(a,text);
  const ns=model.sections.find(s=>s.kind==='notes');
  if(ns&&norm(notes)){const free=ns.lines.filter(l=>!l.text);const lines=String(notes).split(/\n+/).map(norm).filter(Boolean);
    lines.forEach((ln,i)=>{const slot=free[Math.min(i,free.length-1)];if(!slot)return;if(i>=free.length-1&&lines.length>free.length){if(i===free.length-1)add(slot.addr,lines.slice(i).join('; '))}else add(slot.addr,ln)})}
  const enc=new TextEncoder(),files=[];let placed=0,missed=0;
  for(const name of order){
    const content=parts[name];let data;
    if(typeof content==='string'&&edits[name]){
      const doc=new DOMParser().parseFromString(content,'application/xml');
      for(const e of edits[name]){const tc=cellAt(doc,e.a);if(tc){setCellText(doc,tc,e.text);placed++}else missed++}
      let xml=new XMLSerializer().serializeToString(doc);
      if(!xml.startsWith('<?xml'))xml='<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\r\n'+xml;
      data=enc.encode(xml);
    }else data=typeof content==='string'?enc.encode(content):content;
    files.push({name,data});
  }
  return {blob:await buildZip(files,true),placed,missed};
}
