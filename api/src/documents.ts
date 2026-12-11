import { Router } from "express";
import multer from "multer";
import { fileTypeFromBuffer } from "file-type";
import { createHash } from "node:crypto";
import { basename, extname } from "node:path";
import type { PoolClient } from "pg";
import { pool, tx } from "./db.js";
import { HttpError } from "./http.js";
import { enqueue } from "./ingest.js";

export const documentsRouter=Router();
const upload=multer({storage:multer.memoryStorage(),limits:{fileSize:20*1024*1024,files:1}}).single("file");
const supported="Only PDF, DOCX, TXT and MD files are supported.";
const version=(v:any)=>({id:v.id,versionNo:v.version_no,filename:v.filename,mime:v.mime,sizeBytes:v.size_bytes,pageCount:v.page_count,status:v.status,progress:v.progress,error:v.error,warning:v.warning,summary:v.summary,suggestedQuestions:v.suggested_questions,createdAt:v.created_at});
async function docs(user:string,id?:string,c:Pick<PoolClient,"query">=pool) {
  const r=await c.query(`SELECT d.*,COALESCE((SELECT jsonb_agg(to_jsonb(v) - 'file_bytes' ORDER BY v.version_no DESC) FROM document_versions v WHERE v.document_id=d.id AND v.user_id=$1),'[]'::jsonb) AS versions FROM documents d WHERE d.user_id=$1 ${id ? "AND d.id=$2":""} ORDER BY d.updated_at DESC`,id ? [user,id]:[user]);
  return r.rows.map(d=>({id:d.id,title:d.title,createdAt:d.created_at,updatedAt:d.updated_at,current:d.versions.find((v:any)=>v.id===d.current_version_id) ? version(d.versions.find((v:any)=>v.id===d.current_version_id)):null,pending:(()=>{const v=d.versions.find((v:any)=>v.id!==d.current_version_id && ["processing","failed"].includes(v.status));return v ? version(v):null;})()}));
}
documentsRouter.get("/",async(req,res)=>{res.json({documents:await docs(req.userId!)});});

documentsRouter.post(["/","/:id/versions"],(req,res,next)=>upload(req,res,e=>next(e ? new HttpError(400,e.code==="LIMIT_FILE_SIZE" ? "File is larger than 20 MB.":"Upload one file in the file field."):undefined)),async(req,res)=>{
  const user=req.userId!,id=req.params.id as string|undefined;
  if(id && !(await pool.query("SELECT id FROM documents WHERE id=$1 AND user_id=$2",[id,user])).rowCount) throw new HttpError(404,"Not found.");
  const file=req.file;
  if(!file || !file.size) throw new HttpError(400,"File is empty.");
  const filename=basename(file.originalname.replace(/\\/g,"/"));
  let type:Awaited<ReturnType<typeof fileTypeFromBuffer>>;
  try {type=await fileTypeFromBuffer(file.buffer);} catch {throw new HttpError(400,supported);}
  let mime=type?.mime;
  if(!["application/pdf","application/vnd.openxmlformats-officedocument.wordprocessingml.document"].includes(mime??"")) {
    if(type || ![".txt",".md"].includes(extname(filename).toLowerCase())) throw new HttpError(400,supported);
    try {const text=new TextDecoder("utf-8",{fatal:true}).decode(file.buffer);if(text.includes("\0")) throw new Error();if(!text.trim()) throw new HttpError(400,"File is empty.");} catch(e) {if(e instanceof HttpError) throw e;throw new HttpError(400,supported);}
    mime=extname(filename).toLowerCase()===".md" ? "text/markdown":"text/plain";
  }
  const hash=createHash("sha256").update(file.buffer).digest("hex");
  const result=await tx(async c=>{
    // Serialize a user's uploads to make duplicate and filename checks atomic.
    await c.query("SELECT id FROM users WHERE id=$1 FOR UPDATE",[user]);
    if(id && !(await c.query("SELECT id FROM documents WHERE id=$1 AND user_id=$2 FOR UPDATE",[id,user])).rowCount) throw new HttpError(404,"Not found.");
    const duplicate=await c.query("SELECT document_id FROM document_versions WHERE user_id=$1 AND sha256=$2 LIMIT 1",[user,hash]);
    if(duplicate.rowCount) throw new HttpError(409,"This file has already been uploaded.",{existingDocumentId:duplicate.rows[0].document_id});
    if(!id && req.query.keepBoth!=="1") {
      const same=await c.query("SELECT document_id FROM document_versions WHERE user_id=$1 AND filename=$2 LIMIT 1",[user,filename]);
      if(same.rowCount) throw new HttpError(409,"A document with this filename already exists.",{sameNameDocumentId:same.rows[0].document_id});
    }
    const documentId=id??(await c.query("INSERT INTO documents(user_id,title) VALUES($1,$2) RETURNING id",[user,filename.slice(0,filename.length-extname(filename).length)])).rows[0].id;
    const number=(await c.query("SELECT COALESCE(max(version_no),0)+1 AS n FROM document_versions WHERE document_id=$1 AND user_id=$2",[documentId,user])).rows[0].n;
    const v=await c.query("INSERT INTO document_versions(document_id,user_id,version_no,filename,mime,size_bytes,sha256,file_bytes) VALUES($1,$2,$3,$4,$5,$6,$7,$8) RETURNING id",[documentId,user,number,filename,mime,file.size,hash,file.buffer]);
    return {id:v.rows[0].id,document:(await docs(user,documentId,c))[0]};
  });
  res.status(202).json({document:result.document});enqueue(result.id);
});

documentsRouter.post("/:id/retry",async(req,res)=>{
  const user=req.userId!,id=req.params.id;
  const result=await tx(async c=>{
    if(!(await c.query("SELECT id FROM documents WHERE id=$1 AND user_id=$2 FOR UPDATE",[id,user])).rowCount) throw new HttpError(404,"Not found.");
    const v=await c.query("SELECT id FROM document_versions WHERE document_id=$1 AND user_id=$2 AND status='failed' ORDER BY version_no DESC LIMIT 1 FOR UPDATE",[id,user]);
    if(!v.rowCount) throw new HttpError(409,"No failed version to retry.");
    await c.query("UPDATE document_versions SET status='processing',progress=0,error=NULL WHERE id=$1 AND user_id=$2",[v.rows[0].id,user]);
    return {id:v.rows[0].id,document:(await docs(user,id as string,c))[0]};
  });
  res.status(202).json({document:result.document});enqueue(result.id);
});
documentsRouter.get("/:id/file",async(req,res)=>{
  const r=await pool.query("SELECT v.file_bytes,v.mime,v.filename FROM documents d JOIN document_versions v ON v.id=d.current_version_id AND v.user_id=$2 WHERE d.id=$1 AND d.user_id=$2",[req.params.id,req.userId]);
  if(!r.rowCount) throw new HttpError(404,"Not found.");
  const v=r.rows[0];
  res.set({"Content-Type":v.mime,"Content-Disposition":`inline; filename="${v.filename.replace(/[^\x20-\x7e]|["\\]/g,"_")}"; filename*=UTF-8''${encodeURIComponent(v.filename).replace(/['()*]/g,c=>`%${c.charCodeAt(0).toString(16)}`)}`,"Cache-Control":"private, no-store"}).send(v.file_bytes);
});
documentsRouter.delete("/:id",async(req,res)=>{
  const removed=await tx(async c=>{
    const args=[req.params.id,req.userId];
    if(!(await c.query("SELECT id FROM documents WHERE id=$1 AND user_id=$2 FOR UPDATE",args)).rowCount) throw new HttpError(404,"Not found.");
    const count=await c.query("SELECT count(*)::int AS n FROM chunks WHERE document_id=$1 AND user_id=$2",args);
    const messages=await c.query("UPDATE messages SET content='Answer removed: its source document was deleted.',status='removed' WHERE user_id=$2 AND id IN (SELECT message_id FROM citations WHERE document_id=$1 AND user_id=$2)",args);
    await c.query("UPDATE citations SET quote=NULL WHERE document_id=$1 AND user_id=$2",args);
    await c.query("DELETE FROM documents WHERE id=$1 AND user_id=$2",args);
    return {chunks:count.rows[0].n,messagesErased:messages.rowCount};
  });res.json({ok:true,removed});
});
export async function resumeStuckJobs() {
  const r=await pool.query("SELECT id FROM document_versions WHERE status='processing'");
  for(const v of r.rows) enqueue(v.id);
}
