import { useMemo, useState, type FormEvent, type ReactNode } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, Navigate, Outlet, useLocation, useNavigate, useOutletContext, useParams } from "react-router-dom";
import {
  Activity,
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUpRight,
  Check,
  ChevronRight,
  CircleAlert,
  CircleHelp,
  ClipboardCheck,
  Clock3,
  FileArchive,
  FileCheck2,
  FileText,
  Folder,
  FolderOpen,
  LockKeyhole,
  LogIn,
  Plus,
  Search,
  ShieldCheck,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  AnimatedProgress,
  AppShell,
  DataTable,
  Drawer,
  EmptyState,
  FileDropzone,
  LoadingMark,
  PageHeader,
  ScreenFrame,
  ShimmerSkeleton,
  StatCard,
  StatusBadge,
  Stepper,
  type DataColumn,
  type ShellNavItem,
  type Status,
} from "@/components/design-system";
import { api, type Bidder, type BidderFile, type Criterion, type EvaluationResult, type Operator, type Tender, type TenderStatus } from "@/lib/api";
import { queryKeys } from "@/lib/query";

const navItems: ShellNavItem[] = [
  { label: "Dashboard", href: "/dashboard", icon: Activity },
  { label: "Tenders", href: "/tenders", icon: FolderOpen },
];

const surface = "rounded-lg border border-[#262626] bg-[#090909]";
const fieldClass = "h-10 w-full rounded-md border border-[#303030] bg-[#111] px-3 text-sm text-[#FAFAFA] outline-none transition placeholder:text-[#525252] focus:border-[#737373] focus:ring-2 focus:ring-white/10";
const labelClass = "mb-1.5 block text-[11px] font-medium text-[#A3A3A3]";
const iconButton = "inline-flex size-8 items-center justify-center rounded-md text-[#737373] transition hover:bg-[#1a1a1a] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/30";

function getStoredAccount(): { name: string; email: string } | null {
  try {
    const account = localStorage.getItem("bidcheck-account");
    return account ? JSON.parse(account) as { name: string; email: string } : null;
  } catch {
    localStorage.removeItem("bidcheck-account");
    return null;
  }
}

function useTender(tenderId?: string) {
  return useQuery({ queryKey: queryKeys.tender(tenderId ?? ""), queryFn: () => api.getTender(tenderId ?? ""), enabled: Boolean(tenderId) });
}

function useInvalidateTender() {
  const client = useQueryClient();
  return (tender: Tender) => {
    void client.setQueryData(queryKeys.tender(tender.id), tender);
    void client.invalidateQueries({ queryKey: queryKeys.tenders });
    void client.invalidateQueries({ queryKey: queryKeys.dashboard });
  };
}

function AppLayout({ children, activePage }: { children: ReactNode; activePage: string }) {
  const navigate = useNavigate();
  const account = getStoredAccount();
  return <AppShell activePage={activePage} navigation={navItems} userName={account?.name ?? "Jordan Davis"} onLogout={() => { localStorage.removeItem("bidcheck-account"); navigate("/login"); }}><ScreenFrame>{children}</ScreenFrame></AppShell>;
}

export function ProtectedLayout() {
  const location = useLocation();
  if (!localStorage.getItem("bidcheck-account")) return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  return <Outlet />;
}

function CenteredShell({ children }: { children: ReactNode }) {
  return <main className="flex min-h-screen items-center justify-center bg-black px-5 py-12 text-[#FAFAFA]"><div className="fixed left-8 top-8 flex items-center gap-3"><span className="flex size-8 items-center justify-center rounded-md bg-white text-black"><FileCheck2 size={16} /></span><span className="text-sm font-semibold tracking-[-0.04em]">BidCheck</span></div>{children}</main>;
}

export function LoginPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const mutation = useMutation({ mutationFn: ({ email, password }: { email: string; password: string }) => api.login(email, password), onSuccess: (account) => { localStorage.setItem("bidcheck-account", JSON.stringify(account)); navigate((location.state as { from?: string } | null)?.from ?? "/dashboard", { replace: true }); } });
  const [email, setEmail] = useState("jordan.davis@college.edu");
  const [password, setPassword] = useState("bidcheck-demo");
  const submit = (event: FormEvent<HTMLFormElement>) => { event.preventDefault(); mutation.mutate({ email, password }); };
  return <CenteredShell><section className="w-full max-w-100"><div className="mb-8"><p className="mb-2 text-[10px] font-medium uppercase tracking-[0.15em] text-[#737373]">College procurement workspace</p><h1 className="text-3xl font-semibold tracking-tighter">Sign in to BidCheck</h1><p className="mt-2 text-sm leading-6 text-[#737373]">Securely review tenders, submissions, and evidence-backed results.</p></div><form onSubmit={submit} className={`${surface} space-y-5 p-6`}><div><label htmlFor="login-email" className={labelClass}>Work email</label><input autoComplete="username" id="login-email" type="email" required value={email} onChange={(event) => setEmail(event.target.value)} className={fieldClass} /></div><div><label htmlFor="login-password" className={labelClass}>Password</label><input autoComplete="current-password" id="login-password" type="password" minLength={4} required value={password} onChange={(event) => setPassword(event.target.value)} className={fieldClass} /></div>{mutation.error && <p role="alert" className="text-xs text-[#d49a9a]">{mutation.error.message}</p>}<Button type="submit" className="w-full" disabled={mutation.isPending}>{mutation.isPending ? <LoadingMark label="Signing in" /> : <>Continue <LogIn size={14} /></>}</Button><div className="flex items-center justify-center gap-2 border-t border-[#262626] pt-4 text-[10px] text-[#525252]"><LockKeyhole size={12} />Confidential procurement workspace</div></form><p className="mt-4 text-center text-[10px] text-[#525252]">Demo: any valid email and password (4+ characters)</p></section></CenteredShell>;
}

interface TenderRow { reference: string; title: string; department: string; status: TenderStatus; closingDate: string; updatedAt: string; id: string }

export function DashboardPage() {
  const { data, isPending, error } = useQuery({ queryKey: queryKeys.dashboard, queryFn: api.getDashboard });
  const navigate = useNavigate();
  const columns: DataColumn<TenderRow>[] = [
    { key: "reference", header: "Reference", sortable: true, className: "font-mono-numbers text-[10px] text-[#737373]" },
    { key: "title", header: "Tender", sortable: true, className: "min-w-[210px] font-medium text-[#FAFAFA]", render: (value, row) => <Link to={`/tenders/${row.id}`} className="hover:underline">{String(value)}</Link> },
    { key: "department", header: "Department", sortable: true },
    { key: "status", header: "Status", render: (value) => <TenderStatusBadge status={value as TenderStatus} /> },
    { key: "closingDate", header: "Closing date", sortable: true, className: "font-mono-numbers text-[10px]" },
  ];
  return <AppLayout activePage="Dashboard"><PageHeader eyebrow="Workspace overview" title="Good morning, Jordan" description="Sample workspace data for this demonstration; it is not sourced from live procurement decisions." actions={<Button onClick={() => navigate("/tenders/new")}>New tender <Plus size={14} /></Button>} />{error && <p role="alert" className="mb-4 text-sm text-[#d49a9a]">Could not load the dashboard.</p>}<div className="mb-10 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">{isPending ? [0, 1, 2].map((key) => <ShimmerSkeleton key={key} className="h-32" />) : <><StatCard label="Active tenders" value={String(data?.activeTenders ?? 0).padStart(2, "0")} detail="Currently in review" icon={FolderOpen} /><StatCard label="Bids evaluated" value={String(data?.bidsEvaluated ?? 0).padStart(2, "0")} detail="Across active tenders" icon={ClipboardCheck} /><StatCard label="Pending reviews" value={String(data?.pendingReviews ?? 0).padStart(2, "0")} detail="Requires reviewer attention" icon={Clock3} /></>}</div><div className="mb-4 flex items-center justify-between"><div><h2 className="text-sm font-medium">Recent tenders</h2><p className="mt-1 text-xs text-[#737373]">Latest activity from your workspace.</p></div><Link to="/tenders" className="inline-flex items-center gap-1 text-xs text-[#A3A3A3] hover:text-white">All tenders <ArrowRight size={13} /></Link></div>{isPending ? <div className="space-y-2">{[0, 1, 2].map((key) => <ShimmerSkeleton key={key} className="h-12" />)}</div> : data?.recent.length ? <DataTable columns={columns} rows={data.recent as TenderRow[]} rowKey="id" /> : <EmptyState title="No tenders yet" description="Create a tender to start a new eligibility review." action={<Button onClick={() => navigate("/tenders/new")}>New tender</Button>} />}</AppLayout>;
}

function TenderStatusBadge({ status }: { status: TenderStatus }) {
  if (status === "Complete") return <span className="inline-flex items-center gap-1.5 rounded border border-[#303030] bg-[#171717] px-2 py-1 text-[10px] text-[#A3A3A3]"><Check size={11} />Complete</span>;
  if (status === "Under review") return <StatusBadge status="Needs Review" />;
  if (status === "Draft") return <span className="rounded border border-[#303030] bg-[#171717] px-2 py-1 text-[10px] text-[#A3A3A3]">Draft</span>;
  return <span className="rounded border border-[#303030] bg-[#111] px-2 py-1 text-[10px] text-[#A3A3A3]">In progress</span>;
}

export function TendersPage() {
  const query = useQuery({ queryKey: queryKeys.tenders, queryFn: api.getTenders });
  const [search, setSearch] = useState("");
  const navigate = useNavigate();
  const rows = useMemo(() => (query.data ?? []).filter((tender) => `${tender.reference} ${tender.title} ${tender.department}`.toLowerCase().includes(search.toLowerCase())), [query.data, search]);
  const columns: DataColumn<TenderRow>[] = [
    { key: "reference", header: "Reference", sortable: true, className: "font-mono-numbers text-[10px] text-[#737373]" },
    { key: "title", header: "Tender", sortable: true, className: "min-w-[220px] font-medium text-[#FAFAFA]" },
    { key: "department", header: "Department", sortable: true },
    { key: "status", header: "Status", render: (value) => <TenderStatusBadge status={value as TenderStatus} /> },
    { key: "closingDate", header: "Closing date", sortable: true, className: "font-mono-numbers text-[10px]" },
    { key: "updatedAt", header: "Updated", sortable: true },
    { key: "id", header: "Open", render: (value) => <Link aria-label={`Open tender ${String(value)}`} to={`/tenders/${String(value)}`} className={iconButton}><ArrowUpRight size={15} /></Link> },
  ];
  return <AppLayout activePage="Tenders"><PageHeader eyebrow="Procurement" title="Tenders" description="Manage circulars, criteria, bidder submissions, and evaluations." actions={<Button onClick={() => navigate("/tenders/new")}>New tender <Plus size={14} /></Button>} /><div className="mb-4 flex flex-col justify-between gap-3 sm:flex-row sm:items-center"><div className="relative w-full max-w-sm"><Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-[#525252]" /><label className="sr-only" htmlFor="tender-search">Search tenders</label><input id="tender-search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search by title, department, or ID" className={`${fieldClass} pl-9`} /></div><span className="text-xs text-[#737373]">{rows.length} tenders</span></div>{query.isPending ? <div className="space-y-2">{[0, 1, 2, 3].map((key) => <ShimmerSkeleton key={key} className="h-12" />)}</div> : query.error ? <p role="alert" className="text-sm text-[#d49a9a]">{query.error.message}</p> : rows.length ? <DataTable columns={columns} rows={rows as TenderRow[]} rowKey="id" /> : <EmptyState title="No matching tenders" description="Adjust the search or create a new tender." />}</AppLayout>;
}

export function NewTenderPage() {
  const navigate = useNavigate();
  const client = useQueryClient();
  const mutation = useMutation({ mutationFn: api.createTender, onSuccess: async (tender) => { await Promise.all([client.invalidateQueries({ queryKey: queryKeys.tenders }), client.invalidateQueries({ queryKey: queryKeys.dashboard })]); navigate(`/tenders/${tender.id}`); } });
  const [title, setTitle] = useState("");
  const [department, setDepartment] = useState("Research & Innovation");
  const [closingDate, setClosingDate] = useState("");
  return <AppLayout activePage="Tenders"><div className="mb-6"><Link to="/tenders" className="inline-flex items-center gap-2 text-xs text-[#737373] hover:text-white"><ArrowLeft size={14} />Back to tenders</Link></div><PageHeader eyebrow="Tender setup · 01" title="Create a new tender" description="Start with the circular details. You can add criteria and submissions next." /><form onSubmit={(event) => { event.preventDefault(); mutation.mutate({ title, department, closingDate }); }} className={`${surface} max-w-2xl space-y-6 p-6 sm:p-8`}><div><label htmlFor="tender-title" className={labelClass}>Tender title <span className="text-[#737373]">*</span></label><input id="tender-title" required value={title} onChange={(event) => setTitle(event.target.value)} placeholder="e.g. Supply of laboratory equipment" className={fieldClass} /></div><div><label htmlFor="department" className={labelClass}>Department <span className="text-[#737373]">*</span></label><input id="department" required value={department} onChange={(event) => setDepartment(event.target.value)} className={fieldClass} /></div><div><label htmlFor="closing-date" className={labelClass}>Submission closing date <span className="text-[#737373]">*</span></label><input id="closing-date" required type="date" value={closingDate} onChange={(event) => setClosingDate(event.target.value)} className={fieldClass} /></div><div className="border-t border-[#262626] pt-5"><p className="text-xs font-medium">What happens next</p><p className="mt-1 text-xs leading-5 text-[#737373]">Upload the tender circular, review extracted criteria, then invite bidder submissions.</p></div>{mutation.error && <p role="alert" className="text-xs text-[#d49a9a]">{mutation.error.message}</p>}<div className="flex flex-col-reverse justify-end gap-2 sm:flex-row"><Button type="button" variant="outline" onClick={() => navigate("/tenders")}>Cancel</Button><Button type="submit" disabled={mutation.isPending}>{mutation.isPending ? "Creating…" : "Create tender"} <ArrowRight size={14} /></Button></div></form></AppLayout>;
}

const stepRoutes = ["circular", "criteria", "submissions", "evaluation", "results"] as const;
const stepTitles = ["Upload Circular", "Review Criteria", "Upload Bidder Submissions", "Run Evaluation", "Results"];

export function TenderWorkspaceLayout() {
  const { tenderId = "" } = useParams();
  const query = useTender(tenderId);
  const location = useLocation();
  const navigate = useNavigate();
  if (query.isPending) return <AppLayout activePage="Tenders"><div className="py-20"><LoadingMark label="Loading tender workspace" /></div></AppLayout>;
  if (query.error || !query.data) return <AppLayout activePage="Tenders"><EmptyState title="Tender not found" description="This tender may have been removed or the link is invalid." action={<Button onClick={() => navigate("/tenders")}>Back to tenders</Button>} /></AppLayout>;
  const tender = query.data;
  const segments = location.pathname.split("/").filter(Boolean);
  const currentSegment = segments[2] ?? "circular";
  const currentIndex = Math.max(0, stepRoutes.indexOf(currentSegment as typeof stepRoutes[number]));
  const stepHref = (index: number) => `/tenders/${tender.id}/${stepRoutes[index]}`;
  return <AppLayout activePage="Tenders"><div className="mb-6 flex flex-wrap items-start justify-between gap-3"><div><Link to="/tenders" className="mb-3 inline-flex items-center gap-2 text-xs text-[#737373] hover:text-white"><ArrowLeft size={14} />All tenders</Link><p className="font-mono-numbers text-[10px] text-[#737373]">{tender.reference} <span className="mx-1.5 text-[#303030]">/</span> {tender.department}</p><h1 className="mt-1 text-xl font-semibold tracking-[-0.04em]">{tender.title}</h1></div><TenderStatusBadge status={tender.status} /></div><div className="mb-7 overflow-x-auto rounded-lg border border-[#262626] bg-[#090909] p-4 sm:p-5"><Stepper steps={["Circular", "Criteria", "Submissions", "Evaluation", "Results"]} currentStep={currentIndex} /><div className="mt-4 flex min-w-150 justify-between px-1">{stepTitles.map((title, index) => <Link key={title} to={stepHref(index)} aria-current={currentIndex === index ? "step" : undefined} className={`text-[10px] transition-colors ${currentIndex === index ? "text-white" : "text-[#525252] hover:text-[#A3A3A3]"}`}>{title}</Link>)}</div></div><Outlet context={{ tender, stepHref }} /></AppLayout>;
}

export function TenderCircularPage() {
  const { tender } = useTenderOutlet();
  const navigate = useNavigate();
  const invalidateTender = useInvalidateTender();
  const [file, setFile] = useState<File[]>([]);
  const mutation = useMutation({ mutationFn: async () => file[0] ? api.uploadCircular(tender.id, file[0].name) : api.getTender(tender.id), onSuccess: (updated) => { invalidateTender(updated); navigate(`/tenders/${tender.id}/criteria`); } });
    return <ScreenFrame><PageHeader eyebrow="Step 1 of 5" title="Upload the tender circular" description="Upload the official invitation or circular. The criteria below are mock extracted data for this demo." /><div className="grid gap-5 lg:grid-cols-[1.1fr_0.9fr]"><div><FileDropzone accept=".pdf,.doc,.docx" multiple={false} onFiles={setFile} /><div className="mt-3 flex items-center gap-2 text-[10px] text-[#525252]"><ShieldCheck size={13} />Documents remain confidential and isolated to this tender.</div></div><div className={`${surface} p-5`}><div className="flex items-center justify-between"><div><p className="text-sm font-medium">Circular extraction preview</p><p className="mt-1 text-xs text-[#737373]">{file[0]?.name ?? tender.circularFile ?? "No circular uploaded yet"}</p></div><FileText size={17} className="text-[#737373]" /></div><div className="mt-5 space-y-3">{tender.criteria.slice(0, 3).map((criterion) => <div key={criterion.id} className="flex gap-3 border-t border-[#1d1d1d] pt-3"><span className="font-mono-numbers text-[10px] text-[#525252]">{criterion.sourcePage.toString().padStart(2, "0")}</span><p className="text-xs leading-5 text-[#A3A3A3]">{criterion.title}</p></div>)}{!tender.criteria.length && <p className="text-xs text-[#737373]">Criteria will appear here after extraction.</p>}</div><p className="mt-4 border-t border-[#1d1d1d] pt-3 text-[9px] leading-4 text-[#525252]">Mock extraction preview · sample criteria and quotes only. No uploaded file contents are processed.</p></div></div><div className="mt-6 flex justify-end"><Button disabled={mutation.isPending} onClick={() => mutation.mutate()}>{mutation.isPending ? "Preparing…" : "Continue to criteria"} <ArrowRight size={14} /></Button></div></ScreenFrame>;
}

interface OutletContext { tender: Tender; stepHref: (index: number) => string }
function useTenderOutlet() { return useLocationContext() as OutletContext; }
function useLocationContext() { return useOutletContext<OutletContext>(); }

function CriteriaEditorRow({ criterion, index, locked, onChange, onDelete }: { criterion: Criterion; index: number; locked: boolean; onChange: (next: Criterion) => void; onDelete: () => void }) {
  const update = <K extends keyof Criterion>(key: K, value: Criterion[K]) => onChange({ ...criterion, [key]: value });
  return <tr className="border-b border-[#1d1d1d] last:border-0 align-top">
    <td className="px-3 py-3 font-mono-numbers text-[10px] text-[#525252]">{String(index + 1).padStart(2, "0")}</td>
    <td className="min-w-42.5 px-2 py-2"><input aria-label={`Criterion ${index + 1} title`} disabled={locked} value={criterion.title} onChange={(event) => update("title", event.target.value)} className={`${fieldClass} h-9 text-xs`} /><textarea aria-label={`Criterion ${index + 1} description`} disabled={locked} value={criterion.description} onChange={(event) => update("description", event.target.value)} rows={2} className={`${fieldClass} mt-2 h-auto resize-y py-2 text-[11px] leading-4`} /></td>
    <td className="min-w-32.5 px-2 py-2"><select aria-label={`Criterion ${index + 1} type`} disabled={locked} value={criterion.type} onChange={(event) => update("type", event.target.value as Criterion["type"])} className={`${fieldClass} h-9 text-xs`}>{["Administrative", "Technical", "Financial"].map((type) => <option key={type}>{type}</option>)}</select><select aria-label={`Criterion ${index + 1} operator`} disabled={locked} value={criterion.operator} onChange={(event) => update("operator", event.target.value as Operator)} className={`${fieldClass} mt-2 h-9 text-xs`}>{["≥", "≤", "=", "Contains", "Present"].map((operator) => <option key={operator}>{operator}</option>)}</select></td>
    <td className="min-w-32.5 px-2 py-2"><div className="flex gap-1"><input aria-label={`Criterion ${index + 1} threshold`} disabled={locked} value={criterion.threshold} onChange={(event) => update("threshold", event.target.value)} className={`${fieldClass} h-9 min-w-0 text-xs`} /><input aria-label={`Criterion ${index + 1} unit`} disabled={locked} value={criterion.unit} onChange={(event) => update("unit", event.target.value)} className={`${fieldClass} h-9 w-20 shrink-0 text-xs`} /></div><label className="mt-2 inline-flex items-center gap-2 text-[10px] text-[#A3A3A3]"><input type="checkbox" disabled={locked} checked={criterion.mandatory} onChange={(event) => update("mandatory", event.target.checked)} className="size-3.5 accent-white" />Mandatory</label></td>
    <td className="min-w-52.5 px-2 py-2"><input aria-label={`Criterion ${index + 1} source page`} disabled={locked} type="number" min={1} value={criterion.sourcePage} onChange={(event) => update("sourcePage", Number(event.target.value))} className={`${fieldClass} h-9 w-20 text-xs`} /><textarea aria-label={`Criterion ${index + 1} source quote`} disabled={locked} value={criterion.sourceQuote} onChange={(event) => update("sourceQuote", event.target.value)} rows={2} className={`${fieldClass} mt-2 h-auto resize-y py-2 text-[11px] leading-4`} /></td>
    <td className="px-2 py-3">{!locked && <button type="button" aria-label={`Delete criterion ${criterion.title || index + 1}`} onClick={onDelete} className={iconButton}><X size={14} /></button>}</td>
  </tr>;
}

export function CriteriaPage() {
  const { tender } = useTenderOutlet();
  const invalidateTender = useInvalidateTender();
  const navigate = useNavigate();
  const [draft, setDraft] = useState<Criterion[] | null>(null);
  const [error, setError] = useState("");
  const criteria = draft ?? tender.criteria;
  const saveMutation = useMutation({ mutationFn: (items: Criterion[]) => api.saveCriteria(tender.id, items) });
  const lockMutation = useMutation({ mutationFn: async (items: Criterion[]) => { await api.saveCriteria(tender.id, items); return api.lockCriteria(tender.id); }, onSuccess: (updated) => { invalidateTender(updated); navigate(`/tenders/${tender.id}/submissions`); } });
  const changeCriterion = (index: number, next: Criterion) => setDraft(criteria.map((item, itemIndex) => itemIndex === index ? next : item));
  const addCriterion = () => setDraft([...criteria, { id: `criterion-${Date.now()}`, title: "", description: "", type: "Technical", operator: "Present", threshold: "Required", unit: "", mandatory: true, sourcePage: 1, sourceQuote: "" }]);
  const saveDraft = async () => { setError(""); const updated = await saveMutation.mutateAsync(criteria); invalidateTender(updated); };
  return <ScreenFrame><PageHeader eyebrow="Step 2 of 5" title="Review eligibility criteria" description="Check each extracted rule against the circular. Source page and exact quote stay attached to every criterion." actions={tender.criteriaLocked ? <span className="inline-flex items-center gap-1.5 rounded border border-[#303030] bg-[#111] px-2.5 py-1.5 text-[10px] text-[#A3A3A3]"><LockKeyhole size={12} />Criteria locked</span> : <span className="rounded border border-[#303030] px-2.5 py-1.5 text-[10px] text-[#737373]">Draft criteria</span>} />
    {error && <p role="alert" className="mb-3 text-xs text-[#d49a9a]">{error}</p>}
    <div className="overflow-x-auto rounded-lg border border-[#262626] bg-[#090909]"><table className="w-full min-w-255 border-collapse text-left"><thead className="sticky top-0 z-10 bg-[#111]"><tr>{["#", "Title & description", "Type · operator", "Threshold · unit", "Source page · exact quote", ""].map((heading) => <th key={heading} className="border-b border-[#262626] px-3 py-3 text-[9px] font-medium uppercase tracking-[0.12em] text-[#737373]">{heading}</th>)}</tr></thead><tbody>{criteria.map((criterion, index) => <CriteriaEditorRow key={criterion.id} criterion={criterion} index={index} locked={tender.criteriaLocked} onChange={(next) => changeCriterion(index, next)} onDelete={() => setDraft(criteria.filter((item) => item.id !== criterion.id))} />)}</tbody></table></div>
    <div className="mt-4 flex flex-col justify-between gap-3 sm:flex-row sm:items-center"><p className="text-[10px] text-[#525252]">{criteria.length} criteria · mandatory requirements determine eligibility</p><div className="flex flex-wrap justify-end gap-2">{!tender.criteriaLocked && <><Button variant="outline" size="sm" onClick={addCriterion}><Plus size={13} />Add criterion</Button><Button variant="outline" size="sm" disabled={saveMutation.isPending} onClick={() => void saveDraft().catch((cause: Error) => setError(cause.message))}>{saveMutation.isPending ? "Saving…" : "Save draft"}</Button><Button size="sm" disabled={lockMutation.isPending || !criteria.length} onClick={() => { const incomplete = criteria.find((item) => !item.title.trim() || !item.sourceQuote.trim() || item.sourcePage < 1); if (incomplete) { setError("Every criterion needs a title, source page, and exact source quote before locking."); return; } setError(""); lockMutation.mutate(criteria); }}><LockKeyhole size={13} />Lock criteria <ArrowRight size={13} /></Button></>}{tender.criteriaLocked && <Button size="sm" onClick={() => navigate(`/tenders/${tender.id}/submissions`)}>Continue to bidders <ArrowRight size={13} /></Button>}</div></div>
    </ScreenFrame>;
}

function FileTree({ files }: { files: BidderFile[] }) {
  const grouped = useMemo(() => files.reduce<Record<string, BidderFile[]>>((tree, file) => { const parts = file.path.split("/"); const folder = parts.length > 1 ? parts[0]! : "Submission"; (tree[folder] ??= []).push(file); return tree; }, {}), [files]);
  return <div className="space-y-2">{Object.entries(grouped).map(([folder, folderFiles]) => <details key={folder} open className="group rounded-md border border-[#262626] bg-[#090909]"><summary className="flex cursor-pointer list-none items-center gap-2 p-3 text-xs text-[#A3A3A3]"><ChevronRight size={13} className="transition-transform group-open:rotate-90" /><Folder size={14} className="text-[#737373]" /><span>{folder}</span><span className="ml-auto text-[10px] text-[#525252]">{folderFiles.length} files</span></summary><ul className="border-t border-[#1d1d1d] px-3 py-1">{folderFiles.map((file) => <li key={file.path} className="flex items-center gap-2 border-b border-[#161616] py-2 last:border-0"><FileText size={13} className="shrink-0 text-[#525252]" /><span className="min-w-0 flex-1 truncate text-[11px] text-[#A3A3A3]">{file.path.split("/").at(-1)}</span><span className="font-mono-numbers text-[9px] text-[#525252]">{file.pages ? `${file.pages} pp` : "—"}</span><ParseBadge status={file.status} /></li>)}</ul></details>)}</div>;
}

function ParseBadge({ status }: { status: BidderFile["status"] }) {
  return <span className={`inline-flex items-center gap-1 rounded px-1.5 py-1 text-[9px] ${status === "Parsed" ? "border border-[#303030] bg-[#171717] text-[#A3A3A3]" : status === "Reading" ? "border border-[#3b3426] bg-[#1b1710] text-[#b39b6b]" : "border border-[#4a2929] bg-[#1d1111] text-[#c98b8b]"}`}>{status === "Parsed" ? <Check size={10} /> : status === "Failed" ? <CircleAlert size={10} /> : <Activity size={10} />}{status}</span>;
}

export function SubmissionsPage() {
  const { tender } = useTenderOutlet();
  const invalidateTender = useInvalidateTender();
  const [name, setName] = useState("");
  const [files, setFiles] = useState<File[]>([]);
  const [pipeline, setPipeline] = useState<{ name: string; stage: Bidder["stage"]; progress: number } | null>(null);
  const [error, setError] = useState("");
  const navigate = useNavigate();
  const stages: Bidder["stage"][] = ["Extracting", "Reading", "Indexing", "Ready"];
  const mutation = useMutation({ mutationFn: ({ bidderName, selectedFiles }: { bidderName: string; selectedFiles: File[] }) => api.addBidder(tender.id, bidderName, selectedFiles), onSuccess: (updated) => { invalidateTender(updated); setName(""); setFiles([]); } });
  const addBidder = async () => {
    if (!name.trim()) { setError("Enter the bidder's legal name to continue."); return; }
    if (!files.some((file) => file.name.toLowerCase().endsWith(".zip"))) { setError("Select a ZIP archive for this bidder's submission."); return; }
    setError("");
    const preview = [...stages];
    const runPipeline = async () => { for (const [index, stage] of preview.entries()) { setPipeline({ name: name.trim(), stage, progress: [12, 42, 74, 100][index]! }); await new Promise((resolve) => window.setTimeout(resolve, 300)); } };
    setPipeline({ name: name.trim(), stage: "Extracting", progress: 8 });
    const pipelinePromise = runPipeline();
    await Promise.all([mutation.mutateAsync({ bidderName: name.trim(), selectedFiles: files }), pipelinePromise]);
    setPipeline(null);
  };
  const pipelineIndex = pipeline ? stages.indexOf(pipeline.stage) : -1;
  return <ScreenFrame><PageHeader eyebrow="Step 3 of 5" title="Bidder submissions" description="Add each bidder and its ZIP archive. Extraction and indexing statuses update as the files are processed." actions={<span className="rounded border border-[#262626] bg-[#111] px-2.5 py-1.5 text-[10px] text-[#A3A3A3]">{tender.bidders.length} bidders</span>} />
    <div className="grid gap-6 xl:grid-cols-[0.82fr_1.18fr]"><section className={`${surface} p-5`}><h2 className="text-sm font-medium">Add a bidder</h2><p className="mt-1 text-xs text-[#737373]">Use the registered legal entity name.</p><div className="mt-5"><label htmlFor="bidder-name" className={labelClass}>Bidder name</label><input id="bidder-name" value={name} onChange={(event) => setName(event.target.value)} placeholder="Company or consortium name" className={fieldClass} /></div><div className="mt-4"><p className={labelClass}>Submission archive <span className="text-[#525252]">· ZIP</span></p><FileDropzone accept=".zip" multiple={false} onFiles={setFiles} /></div>{files[0] && <p className="mt-2 flex items-center gap-2 text-[10px] text-[#A3A3A3]"><FileArchive size={13} />{files[0].name}</p>}{error && <p role="alert" className="mt-3 text-xs text-[#d49a9a]">{error}</p>}{mutation.error && <p role="alert" className="mt-3 text-xs text-[#d49a9a]">{mutation.error.message}</p>}<Button className="mt-4 w-full" disabled={mutation.isPending} onClick={() => void addBidder().catch((cause: Error) => setError(cause.message))}>{mutation.isPending ? "Processing submission…" : "Add bidder"} <Plus size={14} /></Button></section>
    <section><div className="mb-3 flex items-center justify-between"><h2 className="text-sm font-medium">Submission pipeline</h2><span className="text-[10px] text-[#525252]">Extract · read · index</span></div><p className="mb-3 text-[10px] leading-4 text-[#525252]">Demo pipeline and ZIP file tree are simulated; archive contents are not uploaded or extracted.</p><div className="space-y-3">{pipeline && <BidderCard bidder={{ id: "pending", name: pipeline.name, registration: "Processing", stage: pipeline.stage, progress: pipeline.progress, files: files.map((file) => ({ path: file.name, status: pipeline.stage === "Ready" ? "Parsed" : "Reading", pages: pipeline.stage === "Ready" ? 12 : 0 })) }} activeIndex={pipelineIndex} />}{tender.bidders.map((bidder) => <BidderCard key={bidder.id} bidder={bidder} activeIndex={3} />)}{!pipeline && !tender.bidders.length && <EmptyState title="No submissions received" description="Add bidders as their submission archives arrive." />}</div></section></div>
    <div className="mt-7 flex justify-end"><Button disabled={!tender.bidders.length} onClick={() => navigate(`/tenders/${tender.id}/evaluation`)}>Continue to evaluation <ArrowRight size={14} /></Button></div>
  </ScreenFrame>;
}

function BidderCard({ bidder, activeIndex }: { bidder: Bidder; activeIndex: number }) {
  const stages: Bidder["stage"][] = ["Extracting", "Reading", "Indexing", "Ready"];
  const currentIndex = Math.max(activeIndex, stages.indexOf(bidder.stage));
  return <article className={`${surface} p-4 sm:p-5`}><div className="flex flex-wrap items-start justify-between gap-3"><div><div className="flex items-center gap-2"><h3 className="text-sm font-medium">{bidder.name}</h3>{bidder.stage === "Ready" && <span className="inline-flex items-center gap-1 rounded border border-[#303030] bg-[#171717] px-1.5 py-0.5 text-[9px] text-[#A3A3A3]"><Check size={10} />Ready</span>}</div><p className="mt-1 font-mono-numbers text-[9px] text-[#525252]">{bidder.registration}</p></div><span className="font-mono-numbers text-[10px] text-[#737373]">{bidder.progress}%</span></div><div className="mt-4 flex items-center gap-1">{stages.map((stage, index) => <div key={stage} className="flex min-w-0 flex-1 items-center gap-1"><span className={`flex size-5 shrink-0 items-center justify-center rounded-full border ${index <= currentIndex ? "border-[#737373] bg-[#171717] text-[#FAFAFA]" : "border-[#303030] text-[#525252]"}`}>{index < currentIndex ? <Check size={10} /> : <span className="font-mono-numbers text-[8px]">{index + 1}</span>}</span><span className={`hidden truncate text-[9px] sm:block ${index === currentIndex ? "text-[#A3A3A3]" : "text-[#525252]"}`}>{stage}</span>{index < stages.length - 1 && <span className={`h-px flex-1 ${index < currentIndex ? "bg-[#737373]" : "bg-[#262626]"}`} />}</div>)}</div><div className="my-4"><AnimatedProgress label="Archive processing" value={bidder.progress} /></div><FileTree files={bidder.files} /></article>;
}

export function EvaluationPage() {
  const { tender } = useTenderOutlet();
  const invalidateTender = useInvalidateTender();
  const client = useQueryClient();
  const navigate = useNavigate();
  const [progress, setProgress] = useState({ completed: tender.results.length, total: Math.max(1, tender.criteria.length * tender.bidders.length) });
  const mutation = useMutation({ mutationFn: () => api.runEvaluation(tender.id, (completed, total, result) => { setProgress({ completed, total }); client.setQueryData<Tender>(queryKeys.tender(tender.id), (current) => current ? { ...current, results: [...current.results.filter((existing) => existing.criterionId !== result.criterionId || existing.bidderId !== result.bidderId), result] } : current); }), onSuccess: (updated) => { invalidateTender(updated); navigate(`/tenders/${tender.id}/results`); } });
  const total = tender.criteria.length * tender.bidders.length;
  const resultFor = (criterionId: string, bidderId: string) => tender.results.find((result) => result.criterionId === criterionId && result.bidderId === bidderId);
  const completion = total ? Math.round((progress.completed / total) * 100) : 0;
  return (
    <ScreenFrame>
      <PageHeader eyebrow="Step 4 of 5" title="Run eligibility evaluation" description="Assess each bidder against every locked criterion. Results stream into the matrix as each check completes." actions={tender.results.length ? <span className="inline-flex items-center gap-2 rounded border border-[#262626] bg-[#111] px-2.5 py-1.5 text-[10px] text-[#A3A3A3]"><Activity size={12} />{mutation.isPending ? "Evaluating" : "Evaluation ready"}</span> : undefined} />
      <div className="mb-6 grid gap-4 md:grid-cols-[1fr_auto] md:items-end">
        <div className={`${surface} p-5`}>
          <div className="mb-4 flex items-center justify-between">
            <div><p className="text-xs font-medium">Evaluation progress</p><p className="mt-1 text-[10px] text-[#737373]">{progress.completed} of {total} bidder × criterion checks</p></div>
            <span className="font-mono-numbers text-xl text-[#FAFAFA]">{completion}%</span>
          </div>
          <AnimatedProgress label="Checks completed" value={completion} />
        </div>
        <Button disabled={mutation.isPending || !total || !tender.bidders.length} onClick={() => { setProgress({ completed: 0, total: Math.max(1, total) }); mutation.mutate(); }}>
          {mutation.isPending ? <><Activity size={14} className="animate-pulse" />Evaluating…</> : <><Activity size={14} />{tender.results.length ? "Run again" : "Start evaluation"}</>}
        </Button>
      </div>
      {mutation.error && <p role="alert" className="mb-4 text-xs text-[#d49a9a]">{mutation.error.message}</p>}
      <div className="overflow-x-auto rounded-lg border border-[#262626] bg-[#090909]">
        <table className="w-full min-w-175 text-left text-xs">
          <thead className="sticky top-0 bg-[#111]"><tr><th className="border-b border-[#262626] px-4 py-3 text-[10px] uppercase tracking-widest text-[#737373]">Criterion</th>{tender.bidders.map((bidder) => <th key={bidder.id} className="border-b border-[#262626] px-4 py-3"><span className="block text-[10px] font-medium text-[#FAFAFA]">{bidder.name}</span><span className="mt-1 block font-mono-numbers text-[9px] text-[#525252]">{bidder.registration}</span></th>)}</tr></thead>
          <tbody>{tender.criteria.map((criterion) => <tr key={criterion.id} className="border-b border-[#1d1d1d] last:border-0"><th scope="row" className="min-w-47.5 px-4 py-3 font-medium text-[#A3A3A3]">{criterion.title}{criterion.mandatory && <span className="ml-2 text-[8px] uppercase tracking-widest text-[#525252]">Required</span>}</th>{tender.bidders.map((bidder) => { const result = resultFor(criterion.id, bidder.id); const status = result?.override?.status ?? result?.status; return <td key={bidder.id} className="px-4 py-3.5">{result && status ? <StatusBadge status={status} /> : mutation.isPending ? <ShimmerSkeleton className="h-6 w-24" /> : <span className="text-[10px] text-[#525252]">Waiting</span>}</td>; })}</tr>)}</tbody>
        </table>
      </div>
      {!tender.criteria.length && <p className="mt-4 text-xs text-[#737373]">Add criteria before running an evaluation.</p>}
      <div className="mt-6 flex justify-end"><Button variant="outline" disabled={!tender.results.length} onClick={() => navigate(`/tenders/${tender.id}/results`)}>View results <ArrowRight size={14} /></Button></div>
    </ScreenFrame>
  );
}

function finalEligibility(tender: Tender, bidder: Bidder): { label: string; status: Status } {
  const mandatory = tender.criteria.filter((criterion) => criterion.mandatory);
  const verdicts = mandatory.map((criterion) => tender.results.find((result) => result.criterionId === criterion.id && result.bidderId === bidder.id));
  if (!verdicts.length || verdicts.some((result) => !result)) return { label: "Pending review", status: "Needs Review" };
  const statuses = verdicts.map((result) => result!.override?.status ?? result!.status);
  if (statuses.includes("Not Met")) return { label: "Not Eligible", status: "Not Met" };
  if (statuses.includes("Needs Review")) return { label: "Pending review", status: "Needs Review" };
  return { label: "Eligible", status: "Met" };
}

export function ResultsPage() {
  const { tender } = useTenderOutlet();
  const invalidateTender = useInvalidateTender();
  const [selected, setSelected] = useState<EvaluationResult | null>(null);
  const [overrideStatus, setOverrideStatus] = useState<Status>("Needs Review");
  const [reason, setReason] = useState("");
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);
  const mutation = useMutation({ mutationFn: ({ result, status, overrideReason }: { result: EvaluationResult; status: Status; overrideReason: string }) => api.overrideResult(tender.id, result.criterionId, result.bidderId, status, overrideReason), onSuccess: (updated) => { invalidateTender(updated); setSelected(null); setReason(""); setSaved(true); window.setTimeout(() => setSaved(false), 2400); } });
  const openEvidence = (result?: EvaluationResult) => { if (!result) return; setSelected(result); setOverrideStatus(result.override?.status ?? result.status); setReason(""); setError(""); };
  const getResult = (criterionId: string, bidderId: string) => tender.results.find((result) => result.criterionId === criterionId && result.bidderId === bidderId);
  return <ScreenFrame><PageHeader eyebrow="Step 5 of 5" title="Eligibility results" description="Compare each bidder against the locked criteria. Select a status to inspect its supporting evidence." actions={<Button variant="outline" size="sm" onClick={() => window.print()}>Export summary <ArrowDown size={13} /></Button>} />
    {saved && <p role="status" className="mb-4 text-xs text-[#A3A3A3]">Reviewer override saved.</p>}
    <div className="overflow-x-auto rounded-lg border border-[#262626] bg-[#090909]"><table className="w-full min-w-190 border-collapse text-left text-xs"><thead className="sticky top-0 z-10 bg-[#111]"><tr><th scope="col" className="min-w-52.5 border-b border-[#262626] px-4 py-3 text-[10px] font-medium uppercase tracking-[0.12em] text-[#737373]">Requirement</th>{tender.bidders.map((bidder) => <th scope="col" key={bidder.id} className="min-w-42.5 border-b border-[#262626] px-4 py-3"><span className="block text-[10px] font-medium text-[#FAFAFA]">{bidder.name}</span><span className="mt-1 block font-mono-numbers text-[9px] text-[#525252]">{bidder.registration}</span></th>)}</tr></thead><tbody>{tender.criteria.map((criterion) => <tr key={criterion.id} className="border-b border-[#1d1d1d] last:border-0"><th scope="row" className="px-4 py-3.5 font-medium text-[#A3A3A3]">{criterion.title}{criterion.mandatory && <span className="ml-2 text-[8px] uppercase tracking-widest text-[#525252]">Required</span>}</th>{tender.bidders.map((bidder) => { const result = getResult(criterion.id, bidder.id); const status = result?.override?.status ?? result?.status; return <td key={bidder.id} className="px-4 py-3.5">{result && status ? <button type="button" onClick={() => openEvidence(result)} aria-label={`${status} for ${criterion.title}, ${bidder.name}. View evidence`} className="rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/40"><StatusBadge status={status} /></button> : <Link to={`/tenders/${tender.id}/evaluation`} className="text-[10px] text-[#737373] underline decoration-[#303030] underline-offset-4">Run evaluation</Link>}</td>; })}</tr>)}</tbody><tfoot><tr className="border-t border-[#303030] bg-[#111]"><th scope="row" className="px-4 py-4 text-[10px] font-semibold uppercase tracking-[0.12em] text-[#A3A3A3]">Final eligibility</th>{tender.bidders.map((bidder) => { const verdict = finalEligibility(tender, bidder); return <td key={bidder.id} className="px-4 py-4"><StatusBadge status={verdict.status} /><span className="ml-2 text-[10px] text-[#A3A3A3]">{verdict.label}</span></td>; })}</tr></tfoot></table></div>
    <div className="mt-4 flex items-start gap-2 text-[10px] leading-5 text-[#525252]"><CircleHelp size={13} className="mt-0.5 shrink-0" />Eligibility is derived from mandatory requirements only. Any unmet requirement means Not Eligible; uncertain or missing evidence remains Pending review.</div>
    <Drawer open={Boolean(selected)} title="Evidence & reviewer decision" description={selected ? `${tender.bidders.find((bidder) => bidder.id === selected.bidderId)?.name ?? "Bidder"} · ${tender.criteria.find((criterion) => criterion.id === selected.criterionId)?.title ?? "Criterion"}` : undefined} onClose={() => setSelected(null)}>{selected && <div className="space-y-6"><div className="flex flex-wrap items-center justify-between gap-2"><p className="text-[10px] font-medium uppercase tracking-[0.12em] text-[#525252]">Automated assessment</p><StatusBadge status={selected.override?.status ?? selected.status} /></div><section className="rounded-md border border-[#262626] bg-[#111] p-4"><p className="text-[10px] font-medium uppercase tracking-widest text-[#737373]">Evidence quote</p><blockquote className="mt-3 border-l border-[#737373] pl-3 text-sm leading-6 text-[#FAFAFA]">“{selected.evidence.quote}”</blockquote><p className="mt-4 font-mono-numbers text-[10px] text-[#737373]">{selected.evidence.document} <span className="mx-1.5 text-[#303030]">·</span> PAGE {String(selected.evidence.page).padStart(2, "0")}</p></section><div><div className="mb-2 flex justify-between text-[10px]"><span className="text-[#737373]">Confidence</span><span className="font-mono-numbers text-[#A3A3A3]">{Math.round(selected.evidence.confidence * 100)}%</span></div><div className="h-1 overflow-hidden rounded-full bg-[#262626]"><div className="h-full rounded-full bg-[#A3A3A3]" style={{ width: `${selected.evidence.confidence * 100}%` }} /></div></div><section><p className="text-[10px] font-medium uppercase tracking-widest text-[#737373]">Reasoning</p><p className="mt-2 text-xs leading-5 text-[#A3A3A3]">{selected.evidence.reasoning}</p></section><form onSubmit={(event) => { event.preventDefault(); if (!reason.trim()) { setError("Enter a reason to record an override."); return; } setError(""); mutation.mutate({ result: selected, status: overrideStatus, overrideReason: reason }); }} className="space-y-3 border-t border-[#262626] pt-5"><div><label htmlFor="override-status" className={labelClass}>Override status</label><select id="override-status" value={overrideStatus} onChange={(event) => setOverrideStatus(event.target.value as Status)} className={fieldClass}>{["Met", "Not Met", "Needs Review"].map((status) => <option key={status}>{status}</option>)}</select></div><div><label htmlFor="override-reason" className={labelClass}>Reason <span className="text-[#737373]">· required</span></label><textarea id="override-reason" required minLength={4} value={reason} onChange={(event) => setReason(event.target.value)} rows={3} placeholder="Document the reviewer rationale" className={`${fieldClass} h-auto resize-y py-2 leading-5`} /></div>{error && <p role="alert" className="text-xs text-[#d49a9a]">{error}</p>}{mutation.error && <p role="alert" className="text-xs text-[#d49a9a]">{mutation.error.message}</p>}<Button type="submit" className="w-full" disabled={mutation.isPending}>{mutation.isPending ? "Saving override…" : "Save reviewer override"}</Button></form></div>}</Drawer>
  </ScreenFrame>;
}

