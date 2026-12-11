// Typed client for docs/API.md. Every call goes to same-origin /api (proxied to the Express API).

export type User = { id: string; email: string };

export type Version = {
  id: string;
  versionNo: number;
  filename: string;
  mime: string;
  sizeBytes: number;
  pageCount: number | null;
  status: "processing" | "ready" | "failed";
  progress: number;
  error: string | null;
  warning: string | null;
  summary: string | null;
  suggestedQuestions: string[] | null;
  createdAt: string;
};

export type Doc = {
  id: string;
  title: string;
  createdAt: string;
  updatedAt: string;
  current: Version | null;
  pending: Version | null;
};

export type Citation = {
  n: number;
  documentId: string | null;
  docTitle: string;
  versionNo: number;
  page: number | null;
  quote: string | null;
  stale: boolean;
};

export type Message = {
  id: string;
  role: "user" | "assistant";
  content: string;
  status: "answered" | "refused" | "removed";
  citations: Citation[];
  createdAt: string;
};

export type Conversation = { id: string; title: string; createdAt: string };

/** Error from the API. `body` has extra fields such as existingDocumentId. */
export class ApiError extends Error {
  constructor(public status: number, message: string, public body: Record<string, unknown>) {
    super(message);
  }
}

async function call<T>(path: string, init: RequestInit = {}): Promise<T> {
  const isForm = init.body instanceof FormData;
  const res = await fetch(`/api${path}`, {
    ...init,
    credentials: "same-origin",
    headers: isForm ? init.headers : { "Content-Type": "application/json", ...init.headers },
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    if (res.status === 401 && typeof window !== "undefined" && !location.pathname.startsWith("/login") && !location.pathname.startsWith("/signup")) {
      location.href = "/login";
    }
    throw new ApiError(res.status, body.error ?? "Something went wrong.", body);
  }
  return body as T;
}

const json = (data: unknown) => JSON.stringify(data);

export const api = {
  signup: (email: string, password: string) => call<{ user: User }>("/auth/signup", { method: "POST", body: json({ email, password }) }),
  login: (email: string, password: string) => call<{ user: User }>("/auth/login", { method: "POST", body: json({ email, password }) }),
  logout: () => call<{ ok: true }>("/auth/logout", { method: "POST" }),
  me: () => call<{ user: User }>("/auth/me"),
  deleteAccount: () => call<{ ok: true }>("/auth/me", { method: "DELETE" }),

  listDocuments: () => call<{ documents: Doc[] }>("/documents"),
  upload: (file: File, keepBoth = false) => {
    const fd = new FormData();
    fd.append("file", file);
    return call<{ document: Doc }>(`/documents${keepBoth ? "?keepBoth=1" : ""}`, { method: "POST", body: fd });
  },
  uploadVersion: (documentId: string, file: File) => {
    const fd = new FormData();
    fd.append("file", file);
    return call<{ document: Doc }>(`/documents/${documentId}/versions`, { method: "POST", body: fd });
  },
  retry: (documentId: string) => call<{ document: Doc }>(`/documents/${documentId}/retry`, { method: "POST" }),
  deleteDocument: (documentId: string) =>
    call<{ ok: true; removed: { chunks: number; messagesErased: number } }>(`/documents/${documentId}`, { method: "DELETE" }),
  fileUrl: (documentId: string, page?: number | null) => `/api/documents/${documentId}/file${page ? `#page=${page}` : ""}`,

  listConversations: () => call<{ conversations: Conversation[] }>("/conversations"),
  getConversation: (id: string) => call<{ conversation: Conversation; messages: Message[] }>(`/conversations/${id}`),
  deleteConversation: (id: string) => call<{ ok: true }>(`/conversations/${id}`, { method: "DELETE" }),
  ask: (question: string, conversationId?: string, documentIds?: string[]) =>
    call<{ conversationId: string; message: Message; notice?: string }>("/chat", {
      method: "POST",
      body: json({ question, conversationId, documentIds }),
    }),
};
