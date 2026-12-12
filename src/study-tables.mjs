import {validPageLayout} from './pdf-intake/layout.mjs';

const tableTitle = /^(?:tab(?:le)?\.?\s*[a-z]?\d+[a-z]?|表\s*[\d一二三四五六七八九十]+)/iu;
const figureTitle = /^(?:fig(?:ure)?\.?\s*[a-z]?\d+|图\s*[\d一二三四五六七八九十]+)/iu;
const note = /^(?:notes?|sources?|注释?|资料来源|说明)[.：:。\s]/iu;
const doi = /^https?:\/\/(?:dx\.)?doi\.org\//i;
const numbered = /^\(\s*\d{1,2}[a-z]?\s*\)$/iu;

function mergeAdjacent(items) {
  const lines=[];
  for (const item of [...items].sort((a,b)=>a.y-b.y||a.x-b.x)) {
    let line=lines.at(-1);
    if (!line||item.y-line.y>Math.min(line.h,item.h)*.34) {
      line={y:item.y,h:item.h,items:[]};lines.push(line);
    }
    line.items.push(item);
  }
  return lines.map(({y,h,items})=>{
    const cells=[];
    let overlap=false;
    for (const item of items.sort((a,b)=>a.x-b.x)) {
      const prev=cells.at(-1);
      const gap=prev?item.x-prev.right:Infinity;
      if (gap<-.28*h) overlap=true;
      if (gap<.48*h) {
        prev.text+=(gap>.13*h?' ':'')+item.t;
        prev.right=Math.max(prev.right,item.x+item.w);
      } else {
        cells.push({x:item.x,right:item.x+item.w,text:item.t});
      }
    }
    return {y,h,overlap,cells,text:cells.map(c=>c.text).join(' ')};
  });
}

// Printed columns, not tokens. Keep leading labels separate when the first
// numeric heading has no printed stub. Never replicate a label into a blank cell.
function align(line,columns) {
  const cells=columns.map(()=>null),uncertain=[];
  for (const cell of line.cells) {
    const tolerance=.43*line.h;
    const col=columns.findLastIndex(c=>c.x<=cell.x+tolerance);
    const next=columns[col+1];
    if (col<0 || line.overlap || next && cell.right>next.x+tolerance) {
      uncertain.push(cell.text); continue;
    }
    cells[col]=cells[col]===null ? cell.text : cells[col]+' '+cell.text;
  }
  if (uncertain.length) return {...line,values:null,uncertain};
  return {...line,values:cells,uncertain};
}

function nearbyParagraphs(lines,start,maxY) {
  const context=[];
  for (const line of lines.slice(start,start+20)) {
    if (line.y>maxY||tableTitle.test(line.text)||figureTitle.test(line.text)) break;
    if (line.cells.length>2||line.overlap) break;
    const group=context.at(-1);
    if (group && !doi.test(line.text) && !doi.test(group.text) && !note.test(line.text)
        && line.y-group.last<=line.h*1.65 && !/[。.!?]\s*$/u.test(group.text)) {
      group.last=line.y;group.text+='\n'+line.text;
    } else {
      if (context.length===7) break;
      context.push({text:line.text,y:line.y,h:line.h,last:line.y});
    }
  }
  return context;
}

export function tableCandidates(layout) {
  const tables=[],captions=[];
  if (!validPageLayout(layout)) return {tables,captions};
  const lines=mergeAdjacent(layout.items);
  for (let i=0;i<lines.length;i++) {
    const line=lines[i];
    if (tableTitle.test(line.text)||figureTitle.test(line.text)||note.test(line.text)) captions.push(line);
    const n=line.cells.length;
    if (n<2||n>14||line.overlap) continue;
    const enumerated=line.cells.every(c=>numbered.test(c.text));
    const previous=lines[i-1];
    const caption=previous && tableTitle.test(previous.text)&&line.y-previous.y<3*line.h?previous:null;
    if (!enumerated && (!caption||n<3||line.cells.some(cell=>/\d\.\d/.test(cell.text)))) continue;
    if (line.cells.some((c,i,cells)=>i && c.x-cells[i-1].x<1.7*line.h)) continue;
    const columns=[...line.cells];
    if (enumerated && lines.slice(i+1,i+7).some(row=>row.cells[0].x<columns[0].x-line.h)) {
      columns.unshift({x:0,text:'行名',stub:true});
    }
    const rows=[];
    let j=i+1,numericRows=0;
    for (;j<lines.length && j-i<=110;j++) {
      const row=lines[j];
      if (row.y-lines[j-1].y>row.h*(j===i+1?3.3:2.65) || note.test(row.text) || doi.test(row.text)
          || tableTitle.test(row.text)||figureTitle.test(row.text)
          || row.cells.length===1 && row.cells[0].right-row.cells[0].x>layout.width*.45) break;
      const aligned=align(row,columns);
      if (aligned.values?.filter(v=>v && /[0-9]/.test(v)).length) numericRows++;
      rows.push(aligned);
    }
    if (numericRows<2 || rows.length<2) continue;
    tables.push({title:caption?.text??'按列号定位',heading:line,columns,rows,
      context:nearbyParagraphs(lines,j,(rows.at(-1)?.y||line.y)+line.h*29)});
    i=j-1;
  }
  return {tables,captions:captions.slice(0,30)};
}

// Only bind a unique full row (or adjacent full lines) of the saved page.
// This intentionally rejects repeated lines, fuzzy numbers and substrings.
// Every returned offset points into the unmodified stored text.
export function locateLayoutText(document,span,selection) {
  if (!span||!document||!selection||typeof selection!=='string') return null;
  const source=document.text.slice(span.start,span.end);
  const wanted=selection.replace(/\s/gu,'');
  if (!wanted||wanted.length>4000) return null;
  const chars=[],offsets=[];
  for(let i=0;i<source.length;i++) {
    if(!/\s/u.test(source[i])) {chars.push(source[i]);offsets.push(i)}
  }
  const body=chars.join(''),index=body.indexOf(wanted);
  if(index<0||body.indexOf(wanted,index+1)>=0) return null;
  const a=offsets[index],b=offsets[index+wanted.length-1]+1;
  if(source.slice(source.lastIndexOf('\n',a-1)+1,a).trim()||source.slice(b).split('\n',1)[0].trim())return null;
  return {start:span.start+a,end:span.start+b};
}
