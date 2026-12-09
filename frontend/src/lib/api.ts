import type { Status } from "@/components/design-system";

export type TenderStatus = "Draft" | "In progress" | "Under review" | "Complete";
export type EvaluationStage = "Extracting" | "Reading" | "Indexing" | "Ready";
export type ParseStatus = "Parsed" | "Reading" | "Failed";
export type CriterionType = "Financial" | "Technical" | "Administrative";
export type Operator = "≥" | "≤" | "=" | "Contains" | "Present";

export interface Evidence {
  document: string;
  page: number;
  quote: string;
  confidence: number;
  reasoning: string;
}

export interface Criterion {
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
  criteria: Criterion[];
  bidders: Bidder[];
  results: EvaluationResult[];
}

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
    { id: "bidder-1", name: "Northstar Scientific Ltd.", registration: "REG-248501", stage: "Ready", progress: 100, files: [{ path: "Technical/technical-proposal.pdf", status: "Parsed", pages: 48 }, { path: "Technical/product-specifications.pdf", status: "Parsed", pages: 22 }, { path: "Financial/financial-offer.pdf", status: "Parsed", pages: 8 }, { path: "Legal/business-registration.pdf", status: "Parsed", pages: 3 }] },
    { id: "bidder-2", name: "Meridian Lab Systems", registration: "REG-193827", stage: "Ready", progress: 100, files: [{ path: "Technical/technical-proposal.pdf", status: "Parsed", pages: 36 }, { path: "Financial/audited-statements.pdf", status: "Parsed", pages: 18 }, { path: "Legal/company-registration.pdf", status: "Parsed", pages: 4 }] },
    { id: "bidder-3", name: "Apex Research Instruments", registration: "REG-087314", stage: "Ready", progress: 100, files: [{ path: "Proposal/response.pdf", status: "Parsed", pages: 55 }, { path: "Proposal/price-schedule.xlsx", status: "Parsed", pages: 5 }, { path: "Legal/certificates.pdf", status: "Parsed", pages: 12 }] },
  ],
  results: [],
});

const makeResults = (tender: Tender): EvaluationResult[] => {
  const statuses: Record<string, Status[]> = {
    "criterion-1": ["Met", "Met", "Met"],
    "criterion-2": ["Met", "Needs Review", "Not Met"],
    "criterion-3": ["Met", "Met", "Needs Review"],
    "criterion-4": ["Met", "Met", "Not Met"],
  };
  return tender.criteria.flatMap((criterion, criterionIndex) => tender.bidders.map((bidder, bidderIndex) => {
    const status = statuses[criterion.id]?.[bidderIndex] ?? "Needs Review";
    const file = bidder.files.find((item) => item.status === "Parsed")?.path ?? "submission.pdf";
    return {
      criterionId: criterion.id,
      bidderId: bidder.id,
      status,
      evidence: {
        document: file.split("/").at(-1) ?? file,
        page: [4, 16, 23, 31][criterionIndex] ?? 1,
        quote: status === "Met" ? criterion.sourceQuote : status === "Not Met" ? "The submitted documents do not include evidence that satisfies this requirement." : "The provided evidence is incomplete or ambiguous and requires a human review." ,
        confidence: status === "Needs Review" ? 0.63 : status === "Not Met" ? 0.94 : 0.97,
        reasoning: status === "Met" ? `The submission directly supports the required ${criterion.title.toLowerCase()} threshold.` : status === "Not Met" ? `No qualifying evidence for ${criterion.title.toLowerCase()} was found in the indexed submission.` : `The available text does not conclusively establish whether ${criterion.title.toLowerCase()} meets the tender threshold.`,
      },
    } satisfies EvaluationResult;
  }));
};

let mockTenders: Tender[] = (() => {
  const primary = createTender();
  primary.results = makeResults(primary);
  const second = { ...createTender(), id: "tender-002", reference: "TND-2025-0081", title: "Campus network maintenance", department: "Information Services", status: "Under review" as const, closingDate: "2025-11-14", updatedAt: "Yesterday" };
  const third = { ...createTender(), id: "tender-003", reference: "TND-2025-0079", title: "Student residence catering", department: "Campus Services", status: "Complete" as const, closingDate: "2025-10-30", updatedAt: "Oct 17, 2025" };
  const fourth = { ...createTender(), id: "tender-004", reference: "TND-2025-0088", title: "Library digitization services", department: "Academic Affairs", status: "Draft" as const, closingDate: "2025-12-05", updatedAt: "Oct 16, 2025", criteriaLocked: false, criteria: [], bidders: [], results: [] };
  second.results = makeResults(second);
  third.results = makeResults(third);
  return [primary, second, third, fourth];
})();

const wait = (ms = 220) => new Promise<void>((resolve) => window.setTimeout(resolve, ms));
const clone = <T,>(value: T): T => structuredClone(value);

export const api = {
  async login(email: string, password: string): Promise<{ name: string; email: string }> {
    await wait(350);
    if (!email.includes("@") || password.length < 4) throw new Error("Enter a valid email and password (4+ characters for this demo).");
    return { name: "Jordan Davis", email };
  },
  async getDashboard(): Promise<{ activeTenders: number; bidsEvaluated: number; pendingReviews: number; recent: Tender[] }> {
    await wait();
    return { activeTenders: mockTenders.filter((tender) => tender.status === "In progress" || tender.status === "Under review").length, bidsEvaluated: 18, pendingReviews: 5, recent: clone(mockTenders.slice(0, 3)) };
  },
  async getTenders(): Promise<Tender[]> { await wait(); return clone(mockTenders); },
  async getTender(id: string): Promise<Tender> {
    await wait(120);
    const tender = mockTenders.find((item) => item.id === id || item.reference === id);
    if (!tender) throw new Error("Tender not found.");
    return clone(tender);
  },
  async createTender(input: Pick<Tender, "title" | "department" | "closingDate">): Promise<Tender> {
    await wait(250);
    const tender: Tender = { ...createTender(), ...input, id: `tender-${Date.now()}`, reference: `TND-${new Date().getFullYear()}-${String(90 + mockTenders.length).padStart(4, "0")}`, status: "Draft", criteriaLocked: false, criteria: [], bidders: [], results: [], updatedAt: "Just now" };
    mockTenders = [tender, ...mockTenders];
    return clone(tender);
  },
  async saveCriteria(id: string, criteria: Criterion[]): Promise<Tender> {
    await wait(240);
    mockTenders = mockTenders.map((tender) => tender.id === id ? { ...tender, criteria: clone(criteria), criteriaLocked: false } : tender);
    return api.getTender(id);
  },
  async uploadCircular(id: string, fileName: string): Promise<Tender> {
    await wait(300);
    mockTenders = mockTenders.map((tender) => tender.id === id ? { ...tender, circularFile: fileName, updatedAt: "Just now" } : tender);
    return api.getTender(id);
  },
  async lockCriteria(id: string): Promise<Tender> {
    await wait(350);
    mockTenders = mockTenders.map((tender) => tender.id === id ? { ...tender, criteriaLocked: true, status: "In progress" } : tender);
    return api.getTender(id);
  },
  async addBidder(id: string, name: string, files: File[]): Promise<Tender> {
    if (!files.some((file) => file.name.toLowerCase().endsWith(".zip"))) {
      throw new Error("A ZIP archive is required for a bidder submission.");
    }
    const bidderId = `bidder-${Date.now()}`;
    const archiveName = files[0]?.name.replace(/\.zip$/i, "") ?? "submission-package";
    const listedFiles: BidderFile[] = files.length ? [
      { path: `Technical/${archiveName}-technical-proposal.pdf`, status: "Reading", pages: 0 },
      { path: `Financial/${archiveName}-financial-offer.pdf`, status: "Reading", pages: 0 },
      { path: `Legal/${archiveName}-registration.pdf`, status: "Reading", pages: 0 },
    ] : [{ path: "Submission/submission-package.zip", status: "Reading", pages: 0 }];
    const bidder: Bidder = { id: bidderId, name, registration: `REG-${String(Date.now()).slice(-6)}`, stage: "Extracting", progress: 8, files: listedFiles };
    mockTenders = mockTenders.map((tender) => tender.id === id ? { ...tender, bidders: [...tender.bidders, bidder], status: "In progress" } : tender);
    await wait(120);
    for (const [stage, progress] of [["Reading", 38], ["Indexing", 72], ["Ready", 100]] as const) {
      await wait(260);
      mockTenders = mockTenders.map((tender) => tender.id === id ? { ...tender, bidders: tender.bidders.map((item) => item.id === bidderId ? { ...item, stage, progress, files: item.files.map((file) => ({ ...file, status: "Parsed" as const, pages: Math.max(file.pages, 12) })) } : item) } : tender);
    }
    return api.getTender(id);
  },
  async runEvaluation(id: string, onProgress?: (completed: number, total: number, result: EvaluationResult) => void): Promise<Tender> {
    const tender = await api.getTender(id);
    const expected = tender.criteria.length * tender.bidders.length;
    let completed = 0;
    const results: EvaluationResult[] = [];
    for (const criterion of tender.criteria) {
      for (const bidder of tender.bidders) {
        await wait(280);
        const item = makeResults(tender).find((result) => result.criterionId === criterion.id && result.bidderId === bidder.id) ?? { criterionId: criterion.id, bidderId: bidder.id, status: "Needs Review" as const, evidence: { document: bidder.files[0]?.path.split("/").at(-1) ?? "submission.pdf", page: completed + 1, quote: criterion.sourceQuote, confidence: 0.86, reasoning: `Evidence assessed against ${criterion.title}.` } };
        results.push(item);
        completed += 1;
        mockTenders = mockTenders.map((current) => current.id === id ? { ...current, results: clone(results), status: "In progress" } : current);
        onProgress?.(completed, expected, item);
      }
    }
    mockTenders = mockTenders.map((current) => current.id === id ? { ...current, results: clone(results), status: "Under review" } : current);
    return api.getTender(id);
  },
  async overrideResult(id: string, criterionId: string, bidderId: string, status: Status, reason: string): Promise<Tender> {
    await wait(220);
    const cleanReason = reason.trim();
    if (!cleanReason) throw new Error("An override reason is required.");
    mockTenders = mockTenders.map((tender) => tender.id !== id ? tender : { ...tender, results: tender.results.map((result) => result.criterionId === criterionId && result.bidderId === bidderId ? { ...result, override: { status, reason: cleanReason } } : result) });
    return api.getTender(id);
  },
};
