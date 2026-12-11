import type { Page } from "./parse.js";
export type Chunk = { ord:number; content:string; heading:string|null; page_start:number|null; page_end:number|null; kind:"text"|"table" };
export function chunk(pages:Page[]):Chunk[] {
  const out:Chunk[]=[];
  let heading:string|null=null;
  const add=(content:string,kind:Chunk["kind"],page:number|null)=>out.push({ord:out.length,content,kind,heading,page_start:page,page_end:page});
  for (const page of pages) for (const block of page.blocks) {
    if (block.kind==="heading") {heading=block.text; add(block.text,"text",page.page); continue;}
    if (block.kind==="table") {
      if (block.text.length<2500) {add(block.text,"table",page.page);continue;}
      const [header,...rows]=block.text.split("\n");
      let piece=header;
      for (const row of rows) {if (piece.length+row.length+1>2500 && piece!==header) {add(piece,"table",page.page);piece=header;} piece+="\n"+row;}
      add(piece,"table",page.page);continue;
    }
    let text=block.text;
    while (text.length) {
      let end=Math.min(text.length,1200);
      if (text.length>1200) { const space=text.lastIndexOf(" ",end); if(space>600) end=space; }
      const part=text.slice(0,end).trim(); text=text.slice(end).trim();
      const prev=out.at(-1);
      if(prev && prev.kind==="text" && prev.heading===heading && prev.content.length+part.length+1<=1200) {prev.content+="\n"+part;prev.page_end=page.page;}
      else if(part) add(part,"text",page.page);
    }
  }
  return out;
}
