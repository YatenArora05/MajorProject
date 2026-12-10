// ---------------------------------------------------------------------------
// API client
// Real HTTP calls to the FastAPI backend.
// Mock data is preserved for pages/features that don't yet have backend APIs
// (bidder evaluation, results) so those continue to work during development.
// ---------------------------------------------------------------------------

import type { Status } from "@/components/design-system";

const BASE = import.meta.env.VITE_API_URL ?? "http://localhost:8000";

async function request<T>(
  path: string,
  options: RequestInit = {},
): Promise<T> {
  const res = await fetch(`${BASE}${path}`, {
    headers: { "Content-Type": "application/json", ...options.headers },
    ...options,
  });
  if (!res.ok) {
    const text = await res.text().catch(() => "Unknown error");
    throw new Error(`API ${res.status}: ${text}`);
  }
  if (res.status === 204) return undefined as T;
  return res.json() as Promise<T>;
}

// ---------------------------------------------------------------------------
// Types shared across the app
// ---------------------------------------------------------------------------

export type TenderStatus = "Draft" | "In progress" | "Under review" | "Complete";
export type EvaluationStage = "Extracting" | "Reading" | "Indexing" | "Ready";
export type ParseStatus = "Parsed" | "Reading" | "Failed";
export type CriterionType = "Financial" | "Technical" | "Administrative";
export type Operator = "≥" | "≤" | "=" | "Contains" | "Present";
export type ReviewStatus = "pending_review" | "approved" | "rejected" | "needs_review";

export interface Evidence {
  document: string;
  page: number;
  quote: string;
  confidence: number;
  reasoning: string;
}

/** Criterion as returned by the backend /api/tenders/:id/criteria */
export interface Criterion {
  id: string;
  tender_id: string;
  position: number;
  title: string;
  category: string | null;
  description: string | null;
  type: string;
  locked: boolean;
  is_mandatory: boolean;
  applies_to: string;
  source_page: number | null;
  source_quote: string | null;
  review_status: ReviewStatus;
  params: Record<string, unknown>;
  created_at: string;
  updated_at: string;
}

export interface CriteriaSummary {
  total: number;
  by_category: Record<string, number>;
  by_review_status: Record<string, number>;
}

export interface ExtractionJob {
  id: string;
  tender_id: string;
  document_id: string;
  status: "pending" | "processing" | "completed" | "failed";
  criteria_extracted: number;
  error_message: string | null;
  started_at: string | null;
  finished_at: string | null;
  created_at: string;
}

/** Tender as returned by /api/tenders */
export interface TenderRecord {
  id: string;
  bid_number: string;
  title: string;
  department: string | null;
  bid_end_at: string | null;
  status: string;
  created_at: string;
  updated_at: string;
}

export interface ExperienceEvaluationRow {
  bidder_name: string;
  experience: string;
  status: string;
  remarks: string;
  yearly_sales: Array<{
    year: number;
    event_date: string | null;
    contract_number: string | null;
    product: string | null;
    buyer: string | null;
    supplier: string | null;
    quantity: string | null;
    citations: Array<{ source_file: string; page: number; quote: string }>;
  }>;
  make_company: {
    make: string | null;
    manufacturer: string | null;
    product: string | null;
    citations: Array<{ source_file: string; page: number; quote: string }>;
  };
  mse_category: string | null;
  mse_enterprise: string | null;
  mse_registration_number: string | null;
  mse_document: string | null;
  mse_page: number | null;
  mse_quote: string | null;
  evidence_document: string | null;
  page: number | null;
  evidence_quote: string | null;
}

export const experienceApi = {
  async stream(file: File, onResult: (row: ExperienceEvaluationRow) => void, onProgress: (completed: number) => void): Promise<void> {
    const body = new FormData();
    body.append("file", file);
    const response = await fetch(`${BASE}/api/experience/stream`, { method: "POST", body });
    if (!response.ok) {
      const message = await response.text().catch(() => "Upload failed.");
      throw new Error(`API ${response.status}: ${message}`);
    }
    if (!response.body) throw new Error("The server did not start the streaming response.");
    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = "";
    let finished = false;
    const consume = (frame: string) => {
      const lines = frame.split(/\r?\n/);
      const event = lines.find((line) => line.startsWith("event: "))?.slice(7);
      const data = lines.find((line) => line.startsWith("data: "))?.slice(6);
      if (!event || !data) return;
      const payload = JSON.parse(data) as ExperienceEvaluationRow & { detail?: string; completed?: number };
      if (event === "result") onResult(payload);
      if (event === "progress" && typeof payload.completed === "number") onProgress(payload.completed);
      if (event === "error") throw new Error(payload.detail ?? "Experience extraction failed.");
      if (event === "done") finished = true;
    };
    while (!finished) {
      const { value, done } = await reader.read();
      buffer += decoder.decode(value, { stream: !done });
      const frames = buffer.split(/\r?\n\r?\n/);
      buffer = frames.pop() ?? "";
      for (const frame of frames) consume(frame);
      if (done) break;
    }
    if (!finished) throw new Error("The server ended the stream before extraction completed.");
  },
};

// ---------------------------------------------------------------------------
// Legacy mock types kept for bidder/evaluation pages
// ---------------------------------------------------------------------------

export interface BidderFile {
  path: string;
  status: ParseStatus;
  pages: number;
}

export interface Bidder {
  id: string;
  name: string;
  registration: string;
  stage: EvaluationStage;
  progress: number;
  files: BidderFile[];
}

export interface EvaluationResult {
  criterionId: string;
  bidderId: string;
  status: Status;
  evidence: Evidence;
  override?: { status: Status; reason: string };
}

/** Tender shape used by the legacy mock-based pages */
export interface Tender {
  id: string;
  reference: string;
  title: string;
  department: string;
  owner: string;
  status: TenderStatus;
  closingDate: string;
  updatedAt: string;
  criteriaLocked: boolean;
  circularFile?: string;
  criteria: LegacyCriterion[];
  bidders: Bidder[];
  results: EvaluationResult[];
}

export interface LegacyCriterion {
  id: string;
  title: string;
  description: string;
  type: CriterionType;
  operator: Operator;
  threshold: string;
  unit: string;
  mandatory: boolean;
  sourcePage: number;
  sourceQuote: string;
}

// ---------------------------------------------------------------------------
// Real API calls
// ---------------------------------------------------------------------------

export const tendersApi = {
  list(): Promise<TenderRecord[]> {
    return request<TenderRecord[]>("/api/tenders");
  },

  get(id: string): Promise<TenderRecord> {
    return request<TenderRecord>(`/api/tenders/${id}`);
  },

  create(
    title: string,
    bidNumber: string,
    department: string,
    closingDate: string,
  ): Promise<TenderRecord> {
    const body = new FormData();
    body.append("title", title);
    body.append("bid_number", bidNumber);
    body.append("department", department);
    if (closingDate) body.append("bid_end_at", closingDate);
    return fetch(`${BASE}/api/tenders`, { method: "POST", body }).then(async (res) => {
      if (!res.ok) throw new Error(await res.text());
      return res.json();
    });
  },

  uploadAndExtract(tenderId: string, file: File): Promise<ExtractionJob> {
    const body = new FormData();
    body.append("file", file);
    return fetch(`${BASE}/api/tenders/${tenderId}/upload`, {
      method: "POST",
      body,
    }).then(async (res) => {
      if (!res.ok) throw new Error(await res.text());
      return res.json();
    });
  },

  listJobs(tenderId: string): Promise<ExtractionJob[]> {
    return request<ExtractionJob[]>(`/api/tenders/${tenderId}/jobs`);
  },
};

export const criteriaApi = {
  list(tenderId: string, filters?: { category?: string; review_status?: string }): Promise<Criterion[]> {
    const params = new URLSearchParams();
    if (filters?.category) params.set("category", filters.category);
    if (filters?.review_status) params.set("review_status", filters.review_status);
    const qs = params.toString();
    return request<Criterion[]>(`/api/tenders/${tenderId}/criteria${qs ? `?${qs}` : ""}`);
  },

  summary(tenderId: string): Promise<CriteriaSummary> {
    return request<CriteriaSummary>(`/api/tenders/${tenderId}/criteria/summary`);
  },

  get(tenderId: string, criterionId: string): Promise<Criterion> {
    return request<Criterion>(`/api/tenders/${tenderId}/criteria/${criterionId}`);
  },

  update(tenderId: string, criterionId: string, patch: Partial<Criterion>): Promise<Criterion> {
    return request<Criterion>(`/api/tenders/${tenderId}/criteria/${criterionId}`, {
      method: "PATCH",
      body: JSON.stringify(patch),
    });
  },

  review(tenderId: string, criterionId: string, action: "approve" | "reject" | "needs_review"): Promise<Criterion> {
    return request<Criterion>(`/api/tenders/${tenderId}/criteria/${criterionId}/review`, {
      method: "POST",
      body: JSON.stringify({ action }),
    });
  },

  approveAll(tenderId: string): Promise<CriteriaSummary> {
    return request<CriteriaSummary>(`/api/tenders/${tenderId}/criteria/approve-all`, {
      method: "POST",
    });
  },

  lock(tenderId: string): Promise<{ locked: number }> {
    return request<{ locked: number }>(`/api/tenders/${tenderId}/criteria/lock`, {
      method: "POST",
    });
  },

  add(tenderId: string, body: {
    title: string;
    category?: string;
    description?: string;
    type?: string;
    is_mandatory?: boolean;
    applies_to?: string;
    source_page?: number;
    source_quote?: string;
  }): Promise<Criterion> {
    return request<Criterion>(`/api/tenders/${tenderId}/criteria`, {
      method: "POST",
      body: JSON.stringify(body),
    });
  },

  delete(tenderId: string, criterionId: string): Promise<void> {
    return request<void>(`/api/tenders/${tenderId}/criteria/${criterionId}`, {
      method: "DELETE",
    });
  },
};

// ---------------------------------------------------------------------------
// Legacy mock API (kept for bidder/evaluation/results pages)
// ---------------------------------------------------------------------------

const createTender = (): Tender => ({
  id: "tender-001",
  reference: "TND-2025-0084",
  title: "Supply of laboratory equipment",
  department: "Research & Innovation",
  owner: "Jordan Davis",
  status: "In progress",
  closingDate: "2025-11-28",
  updatedAt: "2 hours ago",
  criteriaLocked: true,
  circularFile: "ITT-2025-084-circular.pdf",
  criteria: [
    { id: "criterion-1", title: "Business registration", description: "Valid registration with the national business registry.", type: "Administrative", operator: "Present", threshold: "Valid certificate", unit: "document", mandatory: true, sourcePage: 6, sourceQuote: "Bidders shall provide a valid certificate of business registration." },
    { id: "criterion-2", title: "Relevant experience", description: "Minimum track record in supplying laboratory equipment.", type: "Technical", operator: "≥", threshold: "5", unit: "years", mandatory: true, sourcePage: 11, sourceQuote: "The bidder shall demonstrate at least five (5) years of relevant experience." },
    { id: "criterion-3", title: "Financial capacity", description: "Average annual turnover over the previous three years.", type: "Financial", operator: "≥", threshold: "500000", unit: "USD", mandatory: true, sourcePage: 14, sourceQuote: "Average annual turnover must be no less than USD 500,000." },
    { id: "criterion-4", title: "Equipment warranty", description: "Warranty period offered on all supplied equipment.", type: "Technical", operator: "≥", threshold: "24", unit: "months", mandatory: false, sourcePage: 19, sourceQuote: "A minimum warranty of twenty-four months is preferred." },
  ],
  bidders: [
    { id: "bidder-1", name: "Northstar Scientific Ltd.", registration: "REG-248501", stage: "Ready", progress: 100, files: [{ path: "Technical/technical-proposal.pdf", status: "Parsed", pages: 48 }, { path: "Financial/financial-offer.pdf", status: "Parsed", pages: 8 }] },
    { id: "bidder-2", name: "Meridian Lab Systems", registration: "REG-193827", stage: "Ready", progress: 100, files: [{ path: "Technical/technical-proposal.pdf", status: "Parsed", pages: 36 }, { path: "Financial/audited-statements.pdf", status: "Parsed", pages: 18 }] },
  ],
  results: [],
});

const makeResults = (tender: Tender): EvaluationResult[] => {
  const statuses: Record<string, Status[]> = {
    "criterion-1": ["Met", "Met"],
    "criterion-2": ["Met", "Needs Review"],
    "criterion-3": ["Met", "Met"],
    "criterion-4": ["Met", "Not Met"],
  };
  return tender.criteria.flatMap((criterion, ci) =>
    tender.bidders.map((bidder, bi) => {
      const status = statuses[criterion.id]?.[bi] ?? "Needs Review";
      return {
        criterionId: criterion.id,
        bidderId: bidder.id,
        status,
        evidence: {
          document: bidder.files[0]?.path.split("/").at(-1) ?? "submission.pdf",
          page: [4, 16, 23, 31][ci] ?? 1,
          quote: status === "Met" ? criterion.sourceQuote : "Insufficient evidence.",
          confidence: status === "Needs Review" ? 0.63 : status === "Not Met" ? 0.94 : 0.97,
          reasoning: `Assessment for ${criterion.title}.`,
        },
      } satisfies EvaluationResult;
    })
  );
};

let mockTenders: Tender[] = (() => {
  const primary = createTender();
  primary.results = makeResults(primary);
  return [primary];
})();

const wait = (ms = 220) => new Promise<void>((resolve) => window.setTimeout(resolve, ms));
const clone = <T,>(value: T): T => structuredClone(value);

function toTenderStatus(status: string): TenderStatus {
  if (status === "done") return "Complete";
  if (status === "evaluating") return "Under review";
  if (status === "draft") return "Draft";
  return "In progress";
}

function fromTenderRecord(record: TenderRecord, local?: Tender): Tender {
  const tender: Tender = {
    id: record.id,
    reference: record.bid_number,
    title: record.title,
    department: record.department ?? "",
    owner: local?.owner ?? "Jordan Davis",
    status: toTenderStatus(record.status),
    closingDate: record.bid_end_at?.slice(0, 10) ?? "",
    updatedAt: new Date(record.updated_at).toLocaleDateString(),
    criteriaLocked: record.status === "criteria_locked",
    circularFile: local?.circularFile,
    criteria: local?.criteria ?? [],
    bidders: local?.bidders ?? [],
    results: local?.results ?? [],
  };
  return tender;
}

export const api = {
  async login(email: string, password: string): Promise<{ name: string; email: string }> {
    await wait(350);
    if (!email.includes("@") || password.length < 4) throw new Error("Enter a valid email and password.");
    return { name: "Jordan Davis", email };
  },
  async getDashboard() {
    const tenders = await api.getTenders();
    return { activeTenders: tenders.length, bidsEvaluated: 18, pendingReviews: 5, recent: clone(tenders.slice(0, 3)) };
  },
  async getTenders(): Promise<Tender[]> {
    const records = await tendersApi.list();
    const tenders = records.map((record) =>
      fromTenderRecord(record, mockTenders.find((item) => item.id === record.id)),
    );
    mockTenders = tenders;
    return clone(tenders);
  },
  async getTender(id: string): Promise<Tender> {
    const record = await tendersApi.get(id);
    const tender = fromTenderRecord(record, mockTenders.find((item) => item.id === id));
    mockTenders = [tender, ...mockTenders.filter((item) => item.id !== id)];
    return clone(tender);
  },
  async createTender(input: Pick<Tender, "title" | "department" | "closingDate">): Promise<Tender> {
    const bidNumber = `TND-${new Date().getFullYear()}-${Date.now()}`;
    const record = await tendersApi.create(
      input.title,
      bidNumber,
      input.department,
      input.closingDate,
    );
    const tender: Tender = {
      ...fromTenderRecord(record),
      ...input,
      id: record.id,
      reference: record.bid_number,
      status: "Draft",
      criteriaLocked: false,
      criteria: [],
      bidders: [],
      results: [],
      updatedAt: "Just now",
    };
    mockTenders = [tender, ...mockTenders];
    return clone(tender);
  },
  async saveCriteria(id: string, criteria: LegacyCriterion[]): Promise<Tender> {
    await wait(240);
    mockTenders = mockTenders.map((t) => t.id === id ? { ...t, criteria: clone(criteria) } : t);
    return api.getTender(id);
  },
  async uploadCircular(id: string, fileName: string): Promise<Tender> {
    await wait(300);
    mockTenders = mockTenders.map((t) => t.id === id ? { ...t, circularFile: fileName, updatedAt: "Just now" } : t);
    return api.getTender(id);
  },
  async lockCriteria(id: string): Promise<Tender> {
    await wait(350);
    mockTenders = mockTenders.map((t) => t.id === id ? { ...t, criteriaLocked: true, status: "In progress" } : t);
    return api.getTender(id);
  },
  async addBidder(id: string, name: string, files: File[]): Promise<Tender> {
    if (!files.some((f) => f.name.toLowerCase().endsWith(".zip"))) throw new Error("A ZIP archive is required.");
    const bidderId = `bidder-${Date.now()}`;
    const bidder: Bidder = { id: bidderId, name, registration: `REG-${String(Date.now()).slice(-6)}`, stage: "Extracting", progress: 8, files: [{ path: `Technical/proposal.pdf`, status: "Reading", pages: 0 }] };
    mockTenders = mockTenders.map((t) => t.id === id ? { ...t, bidders: [...t.bidders, bidder] } : t);
    for (const [stage, progress] of [["Reading", 38], ["Indexing", 72], ["Ready", 100]] as const) {
      await wait(260);
      mockTenders = mockTenders.map((t) => t.id === id ? { ...t, bidders: t.bidders.map((b) => b.id === bidderId ? { ...b, stage, progress, files: b.files.map((f) => ({ ...f, status: "Parsed" as const, pages: 12 })) } : b) } : t);
    }
    return api.getTender(id);
  },
  async runEvaluation(id: string, onProgress?: (c: number, t: number, r: EvaluationResult) => void): Promise<Tender> {
    const tender = await api.getTender(id);
    let completed = 0;
    const results: EvaluationResult[] = [];
    for (const criterion of tender.criteria) {
      for (const bidder of tender.bidders) {
        await wait(280);
        const item = makeResults(tender).find((r) => r.criterionId === criterion.id && r.bidderId === bidder.id) ?? { criterionId: criterion.id, bidderId: bidder.id, status: "Needs Review" as const, evidence: { document: "submission.pdf", page: 1, quote: criterion.sourceQuote, confidence: 0.86, reasoning: `Assessed ${criterion.title}.` } };
        results.push(item);
        completed++;
        onProgress?.(completed, tender.criteria.length * tender.bidders.length, item);
      }
    }
    mockTenders = mockTenders.map((t) => t.id === id ? { ...t, results: clone(results), status: "Under review" } : t);
    return api.getTender(id);
  },
  async overrideResult(id: string, criterionId: string, bidderId: string, status: Status, reason: string): Promise<Tender> {
    await wait(220);
    if (!reason.trim()) throw new Error("Override reason is required.");
    mockTenders = mockTenders.map((t) => t.id !== id ? t : { ...t, results: t.results.map((r) => r.criterionId === criterionId && r.bidderId === bidderId ? { ...r, override: { status, reason: reason.trim() } } : r) });
    return api.getTender(id);
  },
};
