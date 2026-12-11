// Builds the test fixtures. Run: node test/fixtures/make-fixtures.mjs (pandoc needed for the .docx).
// The PDFs are written by hand (no dependency): Helvetica text placed at x/y, tables as columns.
import { writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";

const dir = new URL(".", import.meta.url).pathname;

function pdf(pages) {
  const esc = s => s.replace(/\\/g, "\\\\").replace(/\(/g, "\\(").replace(/\)/g, "\\)");
  const objs = [];
  const add = s => { objs.push(s); return objs.length; };
  const catalog = add(""), pagesObj = add(""), f1 = add("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>"),
    f2 = add("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>");
  const kids = [];
  for (const items of pages) {
    const body = items.map(([x, y, size, bold, text]) => `BT /${bold ? "F2" : "F1"} ${size} Tf ${x} ${y} Td (${esc(text)}) Tj ET`).join("\n");
    const content = add(`<< /Length ${Buffer.byteLength(body)} >>\nstream\n${body}\nendstream`);
    kids.push(add(`<< /Type /Page /Parent ${pagesObj} 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 ${f1} 0 R /F2 ${f2} 0 R >> >> /Contents ${content} 0 R >>`));
  }
  objs[catalog - 1] = `<< /Type /Catalog /Pages ${pagesObj} 0 R >>`;
  objs[pagesObj - 1] = `<< /Type /Pages /Kids [${kids.map(k => `${k} 0 R`).join(" ")}] /Count ${kids.length} >>`;
  let out = "%PDF-1.4\n";
  const offs = [];
  objs.forEach((o, i) => { offs.push(Buffer.byteLength(out)); out += `${i + 1} 0 obj\n${o}\nendobj\n`; });
  const xref = Buffer.byteLength(out);
  out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n` + offs.map(o => `${String(o).padStart(10, "0")} 00000 n \n`).join("");
  out += `trailer\n<< /Size ${objs.length + 1} /Root ${catalog} 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(out, "latin1");
}

// Simple page writer: wraps paragraphs, lays tables out in columns.
function layout(blocks) {
  const pages = [];
  let page = [], y = 790;
  const newPage = () => { pages.push(page); page = []; y = 790; };
  for (const b of blocks) {
    if (b === "PAGE") { newPage(); continue; }
    if (b.h) { y -= 10; page.push([50, y, b.size ?? 15, true, b.h]); y -= 22; continue; }
    if (b.p) {
      const words = b.p.split(" ");
      let line = "";
      for (const w of words) {
        if ((line + " " + w).length > 95) { page.push([50, y, 11, false, line.trim()]); y -= 15; line = ""; }
        line += " " + w;
      }
      if (line.trim()) { page.push([50, y, 11, false, line.trim()]); y -= 15; }
      y -= 8;
      continue;
    }
    if (b.table) {
      const cols = b.cols;
      b.table.forEach((row, i) => {
        row.forEach((cell, c) => page.push([cols[c], y, 10, i === 0, cell]));
        y -= 16;
      });
      y -= 10;
    }
  }
  pages.push(page);
  return pdf(pages);
}

const fees = [
  { h: "Northwind Bank Account Terms 2026", size: 20 },
  { p: "This document sets out the fees, limits and service terms for Northwind personal accounts. It applies to all accounts opened on or after 1 January 2026. Customers with older accounts keep their existing terms until they are notified in writing at least thirty days before any change." },
  { h: "1. Account fees" },
  { p: "The table below lists the monthly maintenance fee and the minimum balance needed to waive it. Fees are charged on the last business day of each month." },
  { cols: [50, 190, 290, 430], table: [
    ["Account type", "Monthly fee", "Minimum balance to waive", "Free ATM withdrawals"],
    ["Basic Saver", "INR 0", "None", "5"],
    ["Classic Current", "INR 250", "INR 25,000", "8"],
    ["Premier Plus", "INR 600", "INR 1,00,000", "Unlimited"],
    ["Business Flex", "INR 1,150", "INR 2,50,000", "12"],
  ] },
  { p: "If the balance falls below the minimum on any day of the month, the full monthly fee applies for that month. Fees are not pro-rated." },
  "PAGE",
  { h: "2. Transfer limits" },
  { p: "Daily limits protect customers from fraud. Limits reset at midnight Indian Standard Time. Customers can request a temporary increase from the branch with photo identification." },
  { cols: [50, 190, 330, 450], table: [
    ["Channel", "Per transaction", "Per day", "Charge"],
    ["UPI", "INR 1,00,000", "INR 1,00,000", "Free"],
    ["IMPS", "INR 5,00,000", "INR 5,00,000", "INR 5 + GST"],
    ["NEFT", "No limit", "INR 10,00,000", "Free"],
    ["RTGS", "INR 2,00,000 minimum", "INR 25,00,000", "INR 24.50"],
    ["International wire", "USD 25,000", "USD 25,000", "INR 1,500"],
  ] },
  { h: "3. Card charges" },
  { p: "Debit card charges are billed to the linked account. A replacement card is free once per year; after that the charge in the table applies." },
  { cols: [50, 330], table: [
    ["Item", "Charge"],
    ["Annual debit card fee", "INR 199"],
    ["Replacement card", "INR 300"],
    ["Foreign currency markup", "3.5 percent"],
    ["Declined transaction (insufficient funds)", "INR 25"],
  ] },
  "PAGE",
  "PAGE",
  { h: "4. Closing an account" },
  { p: "An account closed within fourteen days of opening is closed free of charge. An account closed after fourteen days but within one year pays a closure charge of INR 500. After one year there is no closure charge. The remaining balance is paid by NEFT to a verified account of the customer within three business days." },
  { h: "5. Complaints" },
  { p: "Complaints are acknowledged within two business days and resolved within thirty days. If a complaint is not resolved, the customer may escalate it to the Banking Ombudsman." },
];
// Page 3 is left empty on purpose (stands in for a scanned page).
writeFileSync(dir + "fees.pdf", layout(fees));
writeFileSync(dir + "blank.pdf", pdf([[], []]));

const policy = n => `# Leave Policy

## Annual leave
Every full-time employee gets ${n} days of paid annual leave per calendar year. Unused leave up to 10 days carries over to the next year.

## Sick leave
Employees get 12 days of paid sick leave per year. A doctor's note is needed for more than 3 days in a row.

## Requesting leave
Requests go to the line manager at least 5 working days ahead, through the HR portal.
`;
writeFileSync(dir + "policy-v1.md", policy(18));
writeFileSync(dir + "policy-v2.md", policy(24));
writeFileSync(dir + "notes.txt", "Project kickoff notes\n\nThe launch date is 14 March 2027. The budget owner is the finance team.\nThe pilot runs in Hyderabad and Pune offices first.\n");
writeFileSync(dir + "fake.pdf", "This is plain text pretending to be a PDF.\n");
writeFileSync(dir + "empty.txt", "");
writeFileSync(dir + "image.png", Buffer.from("89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d4944415478da63f8cfc0f01f0005000201ffa1d1b4a70000000049454e44ae426082", "hex"));
writeFileSync(dir + "_docx.md", policy(18) + `
## Leave by grade

| Grade | Annual leave | Carry over |
|-------|--------------|------------|
| G1    | 18 days      | 10 days    |
| G2    | 21 days      | 12 days    |
| G3    | 26 days      | 15 days    |
`);
execFileSync("pandoc", [dir + "_docx.md", "-o", dir + "policy.docx"]);
execFileSync("rm", [dir + "_docx.md"]);
