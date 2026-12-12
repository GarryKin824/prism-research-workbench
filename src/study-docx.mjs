// Small, offline OOXML writer. Fixed package paths, five parts, no embedded
// code, external resources, field instructions, templates or author metadata.
const encoder=new TextEncoder();
const table=Uint32Array.from({length:256},(_,i)=>{
  for(let k=0;k<8;k++)i=(i>>>1)^((i&1)?0xedb88320:0);
  return i>>>0;
});
function crc32(data) {
  let acc=0xffffffff;
  for(const b of data)acc=(acc>>>8)^table[(acc^b)&0xff];
  return (acc^0xffffffff)>>>0;
}
function store(parts) {
  const data=[],central=[];
  let size=0,count=0,dirSize=0;
  function record(bytes) {
    const buf=new Uint8Array(bytes),view=new DataView(buf.buffer);
    return {buf,short:(offset,n)=>view.setUint16(offset,n,true),long:(offset,n)=>view.setUint32(offset,n,true)};
  }
  for (const [path,xml] of parts) {
    const name=encoder.encode(path),value=encoder.encode(xml),crc=crc32(value);
    const local=record(30),item=record(46);
    local.long(0,0x04034b50);
    item.long(0,0x02014b50);item.short(4,20);
    for(const [header,base] of [[local,4],[item,6]]) {
      header.short(base,20);header.short(base+2,0x800);
      header.short(base+8,33); // 1980-01-01, no local timestamp
      header.long(base+10,crc);header.long(base+14,value.length);header.long(base+18,value.length);
      header.short(base+22,name.length);
    }
    item.long(42,size);
    data.push(local.buf,name,value);central.push(item.buf,name);
    size+=30+name.length+value.length;dirSize+=46+name.length;count++;
    if(size>32*1024*1024)throw Error('STUDY_DOCX_SIZE');
  }
  const end=record(22);
  end.long(0,0x06054b50);end.short(8,count);end.short(10,count);
  end.long(12,dirSize);end.long(16,size);
  return new Blob([...data,...central,end.buf],{type:'application/vnd.openxmlformats-officedocument.wordprocessingml.document'});
}
const header='<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
const ns='http://schemas.openxmlformats.org/';
const word=ns+'wordprocessingml/2006/main';
const xml=text=>String(text).replace(/[^\u0009\u000a\u000d\u0020-\ud7ff\ue000-\ufffd\u{10000}-\u{10ffff}]/gu,'\ufffd')
  .replace(/&/gu,'&amp;').replace(/</gu,'&lt;').replace(/>/gu,'&gt;');
const relation=(type,target)=>header+'<Relationships xmlns="'+ns+'package/2006/relationships"><Relationship Id="rId1" Type="'
  +ns+'officeDocument/2006/relationships/'+type+'" Target="'+target+'"/></Relationships>';
const formats=[
  ['Normal','Normal',22,'243043',false,40,160],
  ['Title','Title',40,'12302D',true,0,280],
  ['Heading1','heading 1',29,'086759',true,260,150],
  ['Conclusion','Conclusion',25,'172536',true,150,80],
  ['Reason','Reason',22,'354353',false,20,200],
  ['Reference','Reference',19,'425968',false,0,140],
];
function styles() {
  let content=header+'<w:styles xmlns:w="'+word+'">';
  for(const [id,name,size,color,bold,before,after] of formats) {
    content+='<w:style w:type="paragraph" w:styleId="'+id+'"'+(id==='Normal'?' w:default="1"':'')+'>'
     +'<w:name w:val="'+name+'"/>'+(id==='Normal'?'':'<w:basedOn w:val="Normal"/>')+'<w:next w:val="Normal"/><w:qFormat/>'
     +'<w:pPr>'+(bold?'<w:keepNext/>':'')+'<w:widowControl/><w:spacing w:before="'+before+'" w:after="'+after+'" w:line="345" w:lineRule="auto"/>'
     +(id==='Heading1'?'<w:outlineLvl w:val="0"/>':'')+'</w:pPr><w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri" w:eastAsia="Microsoft YaHei"/>'
     +(bold?'<w:b/>':'')+'<w:color w:val="'+color+'"/><w:sz w:val="'+size+'"/><w:lang w:val="en-US" w:eastAsia="zh-CN"/></w:rPr></w:style>';
  }
  return content+'</w:styles>';
}
function paragraph({style,text}) {
  if(!formats.some(([key])=>key===style))throw Error('STUDY_DOCX_STYLE');
  const runs=xml(text).split(/\r\n?|\n/gu).map(s=>'<w:t xml:space="preserve">'+s+'</w:t>').join('<w:br/>');
  return '<w:p><w:pPr><w:pStyle w:val="'+style+'"/></w:pPr><w:r>'+runs+'</w:r></w:p>';
}
export function studyDocx(output) {
  if (!output?.count)throw Error('STUDY_NO_CONFIRMED_ROWS');
  const contentTypes=header+'<Types xmlns="'+ns+'package/2006/content-types">'
    +'<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>'
    +'<Default Extension="xml" ContentType="application/xml"/>'
    +'<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>'
    +'<Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/></Types>';
  const main=header+'<w:document xmlns:w="'+word+'"><w:body>'+output.blocks.map(paragraph).join('')
    +'<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1304" w:right="1304" w:bottom="1304" w:left="1304" w:header="708" w:footer="708" w:gutter="0"/></w:sectPr></w:body></w:document>';
  return store([
    ['[Content_Types].xml',contentTypes],['_rels/.rels',relation('officeDocument','word/document.xml')],
    ['word/document.xml',main],['word/styles.xml',styles()],['word/_rels/document.xml.rels',relation('styles','styles.xml')],
  ]);
}
