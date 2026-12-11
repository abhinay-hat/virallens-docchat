// Fallback fixture generator: soffice is a broken symlink on this host and
// cupsfilter has no HTML-to-PDF filter. Plain PDF objects need no dependency.
import { writeFileSync } from "node:fs";
const objects=[];
const add=s=>(objects.push(s),objects.length);
const catalog=add(""),pages=add(""),font=add("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>");
const kids=[];
for(const [title,paragraph,rows] of [
  ["Annual account report","Account fees and minimum balances are listed below.",[["Account","Monthly fee","Minimum balance"],["Classic","250","25000"],["Premier","600","100000"]]],
  ["Transfer limits","Daily limits reset at midnight. Higher limits require approval.",[["Channel","Per transfer","Daily limit"],["UPI","100000","100000"],["IMPS","500000","750000"]]],
]) {
  const text=(x,y,size,s)=>`BT /F1 ${size} Tf ${x} ${y} Td (${s}) Tj ET`;
  const body=[text(50,780,22,title),text(50,740,11,paragraph),...rows.flatMap((row,i)=>row.map((cell,j)=>text(50+j*170,690-i*24,11,cell)))].join("\n");
  const stream=add(`<< /Length ${Buffer.byteLength(body)} >>\nstream\n${body}\nendstream`);
  kids.push(add(`<< /Type /Page /Parent ${pages} 0 R /MediaBox [0 0 612 842] /Resources << /Font << /F1 ${font} 0 R >> >> /Contents ${stream} 0 R >>`));
}
objects[catalog-1]=`<< /Type /Catalog /Pages ${pages} 0 R >>`;
objects[pages-1]=`<< /Type /Pages /Kids [${kids.map(k=>`${k} 0 R`).join(" ")}] /Count 2 >>`;
let pdf="%PDF-1.4\n";
const offsets=[];
objects.forEach((s,i)=>{offsets.push(Buffer.byteLength(pdf));pdf+=`${i+1} 0 obj\n${s}\nendobj\n`;});
const start=Buffer.byteLength(pdf);
pdf+=`xref\n0 ${objects.length+1}\n0000000000 65535 f \n${offsets.map(o=>`${String(o).padStart(10,"0")} 00000 n \n`).join("")}trailer\n<< /Size ${objects.length+1} /Root ${catalog} 0 R >>\nstartxref\n${start}\n%%EOF\n`;
writeFileSync(new URL("ingest-tables.pdf",import.meta.url),pdf);
