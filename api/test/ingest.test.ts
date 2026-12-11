import { beforeAll, afterAll, describe, it, expect, vi } from "vitest";
import request from "supertest";
import { readFileSync } from "node:fs";
import { setTimeout as sleep } from "node:timers/promises";

// Keep integration checks deterministic: exercise real parsing, HTTP and Postgres,
// while avoiding free-provider availability and quota as a test dependency.
vi.mock("../src/llm.js",()=>({embed:vi.fn(async(texts:string[])=>texts.map(()=>Array(2048).fill(0.01))),chat:vi.fn(async()=>({text:'{"summary":"A policy document. It describes rules.","questions":["What rules apply?","What are the fees?","What changed?"]}',model:"test"}))}));
process.env.NODE_ENV="test";
const {createApp}=await import("../src/index.js");
const {migrate,pool}=await import("../src/db.js");
const app=createApp();
const a=request.agent(app),b=request.agent(app);
const users:string[]=[];
const fixture=(name:string)=>readFileSync(new URL(`./fixtures/${name}`,import.meta.url));
async function ready(id:string) {
  const deadline=Date.now()+120_000;
  while(Date.now()<deadline) {
    const r=await a.get("/api/documents").expect(200);
    const doc=r.body.documents.find((d:any)=>d.id===id);
    if(doc?.pending?.status==="failed") throw new Error(doc.pending.error);
    if(doc?.current && !doc.pending) return doc;
    await sleep(100);
  }
  throw new Error("Timed out waiting for ingest");
}
beforeAll(async()=>{
  await migrate();
  for(const agent of [a,b]) {
    const r=await agent.post("/api/auth/signup").send({email:`ingest-${crypto.randomUUID()}@example.com`,password:"test-password-123"}).expect(201);
    users.push(r.body.user.id);
  }
},120_000);
afterAll(async()=>{for(const id of users) await pool.query("DELETE FROM users WHERE id=$1",[id]);await pool.end();});

describe("document upload and ingest",()=>{
  it("reconstructs PDF tables and pages, isolates users, and hard deletes",async()=>{
    const r=await a.post("/api/documents").attach("file",fixture("ingest-tables.pdf"),"report.pdf").expect(202);
    const id=r.body.document.id;
    expect(r.body.document.current).toBeNull();
    const doc=await ready(id);
    expect(doc.current.pageCount).toBeGreaterThanOrEqual(2);
    const rows=await pool.query("SELECT * FROM chunks WHERE document_id=$1 AND user_id=$2",[id,users[0]]);
    expect(rows.rows.every(c=>c.page_start>=1 && c.page_end>=c.page_start)).toBe(true);
    expect(rows.rows.some(c=>c.kind==="table" && c.content.includes("750000"))).toBe(true);
    const file=await a.get(`/api/documents/${id}/file`).expect(200);
    expect(file.headers["cache-control"]).toBe("private, no-store");
    expect(file.headers["content-disposition"]).toMatch(/^inline/);
    await b.get(`/api/documents/${id}/file`).expect(404);
    await b.delete(`/api/documents/${id}`).expect(404);
    await b.post(`/api/documents/${id}/versions`).attach("file",fixture("ingest-policy-v1.txt"),"policy.txt").expect(404);
    await b.post(`/api/documents/${id}/retry`).expect(404);
    const conv=await pool.query("INSERT INTO conversations(user_id,title) VALUES($1,'test') RETURNING id",[users[0]]);
    const msg=await pool.query("INSERT INTO messages(user_id,conversation_id,role,content) VALUES($1,$2,'assistant','Sensitive answer') RETURNING id",[users[0],conv.rows[0].id]);
    await pool.query("INSERT INTO citations(user_id,message_id,document_id,version_id,chunk_id,n,doc_title,version_no,quote) VALUES($1,$2,$3,$4,$5,1,'Report',1,'Sensitive quote')",[users[0],msg.rows[0].id,id,doc.current.id,rows.rows[0].id]);
    const del=await a.delete(`/api/documents/${id}`).expect(200);
    expect(del.body.removed).toEqual({chunks:rows.rows.length,messagesErased:1});
    expect((await pool.query("SELECT content,status FROM messages WHERE id=$1 AND user_id=$2",[msg.rows[0].id,users[0]])).rows[0]).toEqual({content:"Answer removed: its source document was deleted.",status:"removed"});
    for(const table of ["chunks","document_versions"]) expect((await pool.query(`SELECT count(*)::int AS n FROM ${table} WHERE document_id=$1 AND user_id=$2`,[id,users[0]])).rows[0].n).toBe(0);
  },120_000);
  it("rejects invalid uploads and replaces versions atomically",async()=>{
    await a.post("/api/documents").attach("file",fixture("fake.pdf"),"fake.pdf").expect(400);
    await a.post("/api/documents").attach("file",Buffer.alloc(0),"empty.txt").expect(400);
    const v1=fixture("ingest-policy-v1.txt"),v2=fixture("ingest-policy-v2.txt");
    const r=await a.post("/api/documents").attach("file",v1,"policy.txt").expect(202);
    const id=r.body.document.id,old=(await ready(id)).current.id;
    const duplicate=await a.post("/api/documents").attach("file",v1,"copy.txt").expect(409);
    expect(duplicate.body.existingDocumentId).toBe(id);
    const same=await a.post("/api/documents").attach("file",v2,"policy.txt").expect(409);
    expect(same.body.sameNameDocumentId).toBe(id);
    const next=await a.post(`/api/documents/${id}/versions`).attach("file",v2,"policy.txt").expect(202);
    expect(next.body.document.current.id).toBe(old);
    const doc=await ready(id);
    expect(doc.current.id).not.toBe(old);
    expect(doc.current.versionNo).toBe(2);
    expect((await pool.query("SELECT count(*)::int AS n FROM chunks WHERE version_id=$1 AND user_id=$2",[old,users[0]])).rows[0].n).toBe(0);
    expect((await pool.query("SELECT content FROM chunks WHERE version_id=$1 AND user_id=$2",[doc.current.id,users[0]])).rows.some(c=>c.content.includes("24 days"))).toBe(true);
    await a.delete(`/api/documents/${id}`).expect(200);
  },120_000);
});
