import { getDocumentProxy } from "unpdf";
import mammoth from "mammoth";

export type Block = { kind: "text" | "table" | "heading"; text: string };
export type Page = { page: number | null; blocks: Block[] };
export class ParseError extends Error {}
const scanned = "No text found. This looks like a scanned PDF; scanned PDFs need OCR, which is not supported yet.";

export async function parse(bytes: Buffer, mime: string): Promise<{ pages: Page[]; pageCount: number | null; warning: string | null }> {
  if (mime === "application/pdf") {
    let pdf: Awaited<ReturnType<typeof getDocumentProxy>> | undefined;
    let expired = false;
    let timer: ReturnType<typeof setTimeout>;
    const work = async () => {
      try {
        pdf = await getDocumentProxy(new Uint8Array(bytes));
        if (expired) { await pdf.loadingTask.destroy(); throw new ParseError("PDF parsing timed out."); }
        if (pdf.numPages > 500) throw new ParseError("PDFs must have no more than 500 pages.");
        const pages: Page[] = [];
        for (let n = 1; n <= pdf.numPages; n++) {
          if (expired) throw new ParseError("PDF parsing timed out.");
          const page = await pdf.getPage(n);
          const content = await page.getTextContent();
          const items = content.items.filter((i): i is Extract<typeof i, { str: string }> => "str" in i && !!i.str.trim());
          const sizes = items.map(i => Math.abs(i.transform[3])).sort((a,b) => a-b);
          const median = sizes[Math.floor(sizes.length / 2)] ?? 12;
          const lines: { y: number; items: typeof items }[] = [];
          for (const item of items.sort((a,b) => b.transform[5]-a.transform[5])) {
            let line = lines.find(l => Math.abs(l.y-item.transform[5]) <= 2);
            if (!line) { line = { y: item.transform[5], items: [] }; lines.push(line); }
            line.items.push(item);
          }
          const rows = lines.map(l => {
            l.items.sort((a,b) => a.transform[4]-b.transform[4]);
            let text = "";
            l.items.forEach((i,k) => {
              const prev = l.items[k-1];
              const gap = prev ? i.transform[4] - (prev.transform[4]+prev.width) : 0;
              const charWidth = prev ? (prev.width / Math.max(1,prev.str.length) + i.width / Math.max(1,i.str.length))/2 : 0;
              text += (k ? gap > 2*charWidth ? " | " : " " : "") + i.str.trim();
            });
            return { text, heading: l.items.some(i => Math.abs(i.transform[3]) > median*1.15) || (text.length < 100 && /^(?:\d+[.)]\s|[A-Z][A-Z\s\d:.-]+$)/.test(text)) };
          });
          const blocks: Block[] = [];
          for (let i=0;i<rows.length;) {
            let end=i;
            while (end<rows.length && rows[end].text.split(" | ").length >= 3) end++;
            if (end-i >= 2) { blocks.push({kind:"table",text:rows.slice(i,end).map(r=>r.text).join("\n")}); i=end; }
            else { blocks.push({kind:rows[i].heading ? "heading":"text",text:rows[i].text}); i++; }
          }
          pages.push({page:n,blocks});
          page.cleanup();
        }
        const empty = pages.filter(p=>!p.blocks.length).length;
        if (empty===pages.length) throw new ParseError(scanned);
        return {pages:pages.filter(p=>p.blocks.length),pageCount:pdf.numPages,warning:empty ? `${empty} of ${pdf.numPages} pages had no text (likely scanned) and were skipped.`:null};
      } catch (e) {
        if ((e as Error).name === "PasswordException") throw new ParseError("This PDF is password protected.");
        throw e;
      } finally { await pdf?.loadingTask.destroy(); }
    };
    try {
      return await Promise.race([work(),new Promise<never>((_,reject)=>{timer=setTimeout(()=>{expired=true; void pdf?.loadingTask.destroy().catch(()=>{}); reject(new ParseError("PDF parsing timed out."));},90_000);})]);
    } finally { clearTimeout(timer!); }
  }
  let blocks: Block[];
  if (mime === "application/vnd.openxmlformats-officedocument.wordprocessingml.document") {
    const {value} = await mammoth.convertToHtml({buffer:bytes});
    const plain = (s:string) => s.replace(/<[^>]*>/g," ").replace(/&#(x[0-9a-f]+|\d+);/gi,(_,n:string)=>String.fromCodePoint(n[0].toLowerCase()==="x" ? parseInt(n.slice(1),16):Number(n))).replace(/&(amp|lt|gt|quot|apos|nbsp);/g,(_,n:string)=>({amp:"&",lt:"<",gt:">",quot:'"',apos:"'",nbsp:" "}[n]!)).replace(/\s+/g," ").trim();
    blocks = [...value.matchAll(/<(table|h[1-6]|p|li)\b[^>]*>([\s\S]*?)<\/\1>/gi)].map(m=>({
      kind:m[1]==="table" ? "table":m[1].startsWith("h") ? "heading":"text",
      text:m[1]==="table" ? [...m[2].matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi)].map(r=>[...r[1].matchAll(/<t[dh]\b[^>]*>([\s\S]*?)<\/t[dh]>/gi)].map(c=>plain(c[1])).join(" | ")).join("\n"):plain(m[2]),
    }));
  } else {
    const text = new TextDecoder("utf-8",{fatal:true}).decode(bytes).replace(/\r\n?/g,"\n");
    blocks=[];
    let paragraph:string[]=[];
    const flush=()=>{if(paragraph.length) {blocks.push({kind:"text",text:paragraph.join("\n")});paragraph=[];}};
    for(const line of text.split("\n")) {
      if(/^#{1,6}\s/.test(line)) {flush();blocks.push({kind:"heading",text:line.replace(/^#{1,6}\s/,"").trim()});}
      else if(!line.trim()) flush();
      else paragraph.push(line);
    }
    flush();
  }
  blocks=blocks.filter(b=>b.text.trim());
  if (!blocks.length) throw new ParseError("No text found in this document.");
  return {pages:[{page:null,blocks}],pageCount:null,warning:null};
}
