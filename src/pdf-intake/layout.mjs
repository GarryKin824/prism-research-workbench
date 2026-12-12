// Ephemeral, opt-in geometry. Never rewrite stored text, its offsets or its hash.
// Coordinates are in PDF.js' scale-one, top-down view. A missing layout leaves
// the authenticated page image and existing text selection fully usable.
const MAX_ITEMS = 3500, MAX_CHARS = 36000, MAX_SIDE = 50000;
const fields = (obj,keys)=>obj && typeof obj==='object' && !Array.isArray(obj)
  && Object.keys(obj).length === keys.length && keys.every(key=>Object.hasOwn(obj,key));
const length = n=>Number.isFinite(n) && n>0 && n<=MAX_SIDE;
function validItem(item,width,height) {
  return fields(item,['t','x','y','w','h']) && typeof item.t==='string' && item.t.trim().length>0
    && !/[\x00-\x1f\x7f]/u.test(item.t)
    && length(item.w) && length(item.h) && item.h<=height && item.w<=width+1
    && Number.isFinite(item.x) && item.x>=0 && item.x+item.w<=width+1
    && Number.isFinite(item.y) && item.y>=0 && item.y<=height;
}
export function validPageLayout(value) {
  if (!fields(value,['width','height','items','skipped']) || !length(value.width) || !length(value.height)
      || !Array.isArray(value.items) || value.items.length>MAX_ITEMS || !Number.isSafeInteger(value.skipped)
      || value.skipped<0 || value.skipped>MAX_ITEMS*4) return false;
  let chars=0;
  for (const item of value.items) {
    if (!validItem(item,value.width,value.height) || (chars+=item.t.length)>MAX_CHARS) return false;
  }
  return true;
}
export function projectPageLayout(content,viewport) {
  const {width,height,rotation}=viewport;
  if (!length(width)||!length(height)||rotation!==0||!Array.isArray(content?.items)
      || content.items.length>MAX_ITEMS*4) return null;
  const items=[];
  let skipped=0,chars=0;
  for (const run of content.items) {
    const text=run.str?.trim();
    if (!text) continue;
    const [a,b,c,d,tx,ty]=run.transform??[];
    if (run.dir!=='ltr'||!(a>0&&d>0)||Math.abs(b)>.01||Math.abs(c)>.01) {skipped++;continue}
    const [x,y]=viewport.convertToViewportPoint(tx,ty);
    const [right,top]=viewport.convertToViewportPoint(tx+run.width,ty+run.height);
    const item={t:text,x,y,w:right-x,h:y-top};
    if (!validItem(item,width,height)) {skipped++;continue}
    if ((chars+=text.length)>MAX_CHARS||items.length>=MAX_ITEMS) return null;
    items.push(item);
  }
  return items.length?{width,height,items,skipped}:null;
}
