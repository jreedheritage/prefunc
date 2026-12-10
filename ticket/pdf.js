/* Writes a ticket onto the real Heritage Mechanical PDF (ticket.pdf).
   Values are drawn at the form's own field boxes, then the empty fields are removed so the signed copy can't be typed over.
   Anything that doesn't fit the printed form goes on a continuation page. */
const TicketPDF=(()=>{
const FIT={lab:4,mat:5,eq:2};
const ROWS={
  lab:i=>[['Technician_Crew_'+i,'name'],['Time_In_'+i,'in'],['Time_Out_'+i,'out'],['Break_'+i,'brk'],['Reg_Hrs_'+i,'reg',1],['OT_Hrs_'+i,'ot',1],['Rate_'+i,'rate',1],['Amount_'+i,'amt',1]],
  mat:i=>[['Qty_'+i,'qty',1],['Part_'+i,'part'],['Description_'+i,'desc'],['Unit_Price_'+i,'price',1],[i===5?'Amount_5':`Amount_${i}_2`,'amt',1]],
  eq:i=>[['Item_equipment_vehicle_mileage_trip_charge_'+i,'item'],['Hrs_Qty_'+i,'qty',1],[`Rate_${i}_2`,'rate',1],[`Amount_${i}_3`,'amt',1]]};
const HEADS={
  lab:['Additional labor',[['Technician / Crew','name',150],['Time In','in',58],['Time Out','out',58],['Break','brk',44],['Reg.','reg',46,1],['OT','ot',46,1],['Rate','rate',60,1],['Amount','amt',78,1]]],
  mat:['Additional materials & parts',[['Qty','qty',45,1],['Part #','part',105],['Description','desc',240],['Unit Price','price',70,1],['Amount','amt',80,1]]],
  eq:['Additional equipment & travel',[['Item','item',300],['Hrs / Qty','qty',70,1],['Rate','rate',80,1],['Amount','amt',90,1]]]};
/* v: {text:{field:string}, checks:[field], rows:{lab,mat,eq}, long:{field:string}, sig:{field:{w,h,s:[[x,y,..]]}}, label} */
async function build(bytes,v){
  const {PDFDocument,StandardFonts,rgb,PDFName,LineCapStyle}=PDFLib;
  const doc=await PDFDocument.load(bytes);
  const font=await doc.embedFont(StandardFonts.Helvetica),bold=await doc.embedFont(StandardFonts.HelveticaBold);
  const okSet=new Set(font.getCharacterSet());
  const clean=s=>[...String(s??'').replace(/\r\n?/g,'\n').replace(/\t/g,' ').replace(/[‐‑]/g,'-').replace(/″/g,'"').replace(/′/g,"'").replace(/[   ]/g,' ').replace(/[\u00b5\u03bc]/g,'u').replace(/\u03a9/g,'ohm').normalize('NFC')].map(c=>c==='\n'||okSet.has(c.codePointAt(0))?c:'?').join('');
  const ink=rgb(.05,.1,.35),navy=rgb(.122,.227,.373),black=rgb(0,0,0),grey=rgb(.5,.5,.5);
  const pages=doc.getPages(),box={};
  for(const f of doc.getForm().getFields())for(const w of f.acroField.getWidgets()){
    const r=w.getRectangle(),pi=pages.findIndex(p=>{const a=p.node.Annots();if(!a)return false;for(let i=0;i<a.size();i++)if(a.lookup(i)===w.dict)return true;return false});
    box[f.getName()]={...r,p:pages[pi]}}
  const missing=[];const at=n=>{if(!box[n])missing.push(n);return box[n]};
  const wrap=(s,size,width)=>{const out=[];for(const para of clean(s).split('\n')){let line='';for(let w of para.split(' ')){
      const t=line?line+' '+w:w;if(font.widthOfTextAtSize(t,size)<=width){line=t;continue}
      if(line)out.push(line);while(font.widthOfTextAtSize(w,size)>width){let k=w.length;while(k>1&&font.widthOfTextAtSize(w.slice(0,k),size)>width)k--;out.push(w.slice(0,k));w=w.slice(k)}line=w}
    out.push(line)}return out};
  const spill=[];
  function put(name,s,right){s=clean(s).replace(/\n/g,' ').trim();if(!s)return;const b=at(name);if(!b)return;let size=9;const W=b.width-4;
    while(size>6.5&&font.widthOfTextAtSize(s,size)>W)size-=.25;
    if(font.widthOfTextAtSize(s,size)>W){
      const ls=wrap(s,6.5,W);if(ls.length<=2&&b.height>=13.5){ls.forEach((l,i)=>b.p.drawText(l,{x:b.x+2,y:b.y+b.height/2+(ls.length>1?1.2:-2.3)-i*7,size:6.5,font,color:ink}));return}
      spill.push([name.replace(/_(\d).*$/,' $1').replace(/_/g,' '),s]);while(s.length>1&&font.widthOfTextAtSize(s+'...',6.5)>W)s=s.slice(0,-1);s=s.trim()+'...'}
    b.p.drawText(s,{x:right?b.x+b.width-2-font.widthOfTextAtSize(s,size):b.x+2,y:b.y+(b.height-size*.72)/2,size,font,color:ink})}
  function para(name,title,s){if(!String(s||'').trim())return;const b=at(name);if(!b)return;let size=9,ls;
    for(;;size-=.5){ls=wrap(s,size,b.width-4);if(ls.length*size*1.2<=b.height||size<=7.5)break}
    const lh=size*1.2,max=Math.floor(b.height/lh);let show=ls;
    if(ls.length>max){show=ls.slice(0,max-1);show.push('(continued on the last page)');spill.push([title,ls.slice(max-1).join('\n')])}
    show.forEach((l,i)=>l&&b.p.drawText(l,{x:b.x+2,y:b.y+b.height-size-i*lh,size,font,color:ink}))}
  for(const [k,s] of Object.entries(v.text))put(k,s,/^(Total_|Labor$|Materials_Parts$|Equipment_Travel$|Subtotal$|Tax$|TOTAL_DUE$)/.test(k));
  for(const k in v.long)para(k,v.long[k][0],v.long[k][1]);
  for(const k in ROWS)v.rows[k].slice(0,FIT[k]).forEach((r,i)=>{for(const [n,key,right] of ROWS[k](i+1))put(n,r[key],right)});
  for(const n of v.checks){const b=at(n);if(!b)continue;const o={thickness:1.5,color:ink,lineCap:LineCapStyle.Round},i=1.6;
    b.p.drawLine({start:{x:b.x+i,y:b.y+i},end:{x:b.x+b.width-i,y:b.y+b.height-i},...o});b.p.drawLine({start:{x:b.x+i,y:b.y+b.height-i},end:{x:b.x+b.width-i,y:b.y+i},...o})}
  for(const n in v.sig){const g=v.sig[n];if(!g||!g.s.length)continue;const b=at(n);if(!b)continue;
    let x0=1e9,y0=1e9,x1=-1e9,y1=-1e9;for(const s of g.s)for(let i=0;i<s.length;i+=2){x0=Math.min(x0,s[i]);x1=Math.max(x1,s[i]);y0=Math.min(y0,s[i+1]);y1=Math.max(y1,s[i+1])}
    const k=Math.min((b.width-10)/Math.max(x1-x0,1),(b.height-3)/Math.max(y1-y0,1),.5);
    const d=g.s.map(s=>{let p=`M${s[0]-x0} ${s[1]-y0}`;if(s.length<4)p+=`l1 0`;for(let i=2;i<s.length;i+=2)p+=`L${s[i]-x0} ${s[i+1]-y0}`;return p}).join('');
    b.p.drawSvgPath(d,{x:b.x+5,y:b.y+b.height/2+(y1-y0)*k/2,scale:k,borderColor:ink,borderWidth:1/k,borderLineCap:LineCapStyle.Round})}
  /* continuation page(s) */
  const extra=Object.keys(ROWS).filter(k=>v.rows[k].length>FIT[k]);
  if(extra.length||spill.length){let pg,y;const L=36,R=576;
    const np=()=>{pg=doc.addPage([612,792]);pg.drawText('HERITAGE MECHANICAL',{x:41,y:734,size:16,font:bold,color:navy});pg.drawText(clean('Daily service ticket, continued   '+v.label),{x:41,y:718,size:9,font,color:black});y=696};
    const need=h=>{if(y-h<40)np()};const bar=t=>{need(48);pg.drawRectangle({x:L,y:y-12,width:R-L,height:12,color:navy});pg.drawText(t.toUpperCase(),{x:42,y:y-9.5,size:9,font:bold,color:rgb(1,1,1)});y-=18};
    np();
    for(const k of extra){const [t,cols]=HEADS[k];bar(t);
      const hd=()=>{let x=L;for(const [h,,w] of cols){pg.drawRectangle({x,y:y-16,width:w,height:16,color:rgb(.906,.93,.965),borderColor:grey,borderWidth:.5});pg.drawText(h,{x:x+3,y:y-11,size:8,font:bold});x+=w}y-=16};hd();
      for(const r of v.rows[k].slice(FIT[k])){const cells=cols.map(([,key,w,right])=>[wrap(r[key]||'',8.5,w-6),w,right]);const h=Math.max(...cells.map(c=>c[0].length))*10.5+6;
        if(y-h<40){np();hd()}let x=L;
        for(const [ls,w,right] of cells){pg.drawRectangle({x,y:y-h,width:w,height:h,borderColor:grey,borderWidth:.5});ls.forEach((l,i)=>l&&pg.drawText(l,{x:right?x+w-3-font.widthOfTextAtSize(l,8.5):x+3,y:y-11-i*10.5,size:8.5,font,color:ink}));x+=w}y-=h}
      y-=14}
    for(const [t,s] of spill){bar(t);for(const l of wrap(s,9,R-L-10)){need(12);if(l)pg.drawText(l,{x:41,y:y-9,size:9,font,color:ink});y-=11.5}y-=12}}
  for(const p of pages)p.node.delete(PDFName.of('Annots'));
  doc.catalog.delete(PDFName.of('AcroForm'));
  doc.setTitle(clean('Daily service ticket '+v.label));
  return {bytes:await doc.save(),missing,pages:doc.getPageCount()}}
return {build,FIT}})();
if(typeof module!=='undefined')module.exports=TicketPDF;
