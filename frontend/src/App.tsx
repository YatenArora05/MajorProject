import { useState, type ReactNode } from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { Navigate, Route, Routes } from "react-router-dom";
import {
  Activity,
  ArrowDownRight,
  ArrowUpRight,
  FileArchive,
  FileCheck2,
  FileText,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  AnimatedProgress,
  AppShell,
  ConfirmDialog,
  DataTable,
  Drawer,
  EmptyState,
  FileDropzone,
  MotionList,
  PageHeader,
  RevealItem,
  ShimmerSkeleton,
  StatCard,
  StatusBadge,
  Stepper,
  Toast,
  type DataColumn,
  type Status,
} from "@/components/design-system";
import {
  CriteriaPage,
  DashboardPage,
  EvaluationPage,
  BidderExperiencePage,
  LoginPage,
  NewTenderPage,
  ProtectedLayout,
  ResultsPage,
  SubmissionsPage,
  TenderCircularPage,
  TenderWorkspaceLayout,
  TendersPage,
} from "@/pages";

interface RequirementRow {
  id: string;
  requirement: string;
  bidder: string;
  status: Status;
  evidence: string;
}

const rows: RequirementRow[] = [
  { id: "REQ-014", requirement: "Valid business registration", bidder: "Northstar Supplies", status: "Met", evidence: "Certificate · p. 04" },
  { id: "REQ-018", requirement: "Minimum five years' experience", bidder: "Northstar Supplies", status: "Needs Review", evidence: "Company profile · p. 12" },
  { id: "REQ-021", requirement: "ISO 9001 certification", bidder: "Northstar Supplies", status: "Not Met", evidence: "No supporting evidence" },
  { id: "REQ-024", requirement: "Delivery within 30 days", bidder: "Northstar Supplies", status: "Met", evidence: "Delivery schedule · p. 08" },
];

const columns: DataColumn<RequirementRow>[] = [
  { key: "id", header: "ID", sortable: true, className: "font-mono-numbers text-[10px] text-[#737373]" },
  { key: "requirement", header: "Requirement", sortable: true, className: "min-w-[220px] font-medium text-[#FAFAFA]" },
  { key: "bidder", header: "Bidder", sortable: true },
  { key: "status", header: "Status", render: (value) => <StatusBadge status={value as Status} /> },
  { key: "evidence", header: "Evidence", className: "min-w-[180px] text-xs text-[#737373]" },
];

function Section({ number, title, detail, children }: { number: string; title: string; detail?: string; children: ReactNode }) {
  return <section className="border-b border-[#262626] py-9 first:pt-0 last:border-0"><div className="mb-5 flex flex-wrap items-baseline justify-between gap-2"><div className="flex items-baseline gap-3"><span className="font-mono-numbers text-[10px] text-[#525252]">{number}</span><h2 className="text-sm font-medium tracking-[-0.01em]">{title}</h2></div>{detail && <span className="text-[10px] text-[#525252]">{detail}</span>}</div>{children}</section>;
}

export function DesignPage() {
  const [dialogOpen, setDialogOpen] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [toastVisible, setToastVisible] = useState(true);
  const [confirmed, setConfirmed] = useState(false);
  const reducedMotion = useReducedMotion();

  return <AppShell activePage="Design system">
    <motion.div initial={reducedMotion ? false : { opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: reducedMotion ? 0 : 0.5 }}>
      <div className="mb-12 flex flex-col justify-between gap-8 border-b border-[#262626] pb-9 lg:flex-row lg:items-end">
        <div className="max-w-2xl"><div className="mb-4 inline-flex items-center gap-2 rounded-full border border-[#262626] bg-[#0a0a0a] px-3 py-1.5 text-[10px] text-[#A3A3A3]"><Sparkles size={12} />BidCheck interface system <span className="font-mono-numbers text-[#525252]">01.0</span></div><h1 className="text-4xl font-semibold leading-[1.05] tracking-[-0.065em] sm:text-5xl">Decisions, made<br className="hidden sm:block" /> <span className="text-[#737373]">clearer.</span></h1><p className="mt-4 max-w-lg text-sm leading-6 text-[#A3A3A3]">A considered toolkit for confident procurement reviews. Quiet surfaces, clear evidence, meaningful motion.</p></div>
        <div className="flex items-center gap-2"><Button variant="outline" size="sm">Foundations</Button><Button size="sm">New assessment <ArrowUpRight size={14} /></Button></div>
      </div>

      <Section number="01" title="At a glance" detail="Hover cards to reveal the ambient spotlight"><MotionList className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4"><RevealItem><StatCard label="Open tenders" value="08" detail="Across 3 departments" icon={FileText} /></RevealItem><RevealItem><StatCard label="In assessment" value="12" detail="4 due this week" icon={FileCheck2} /></RevealItem><RevealItem><StatCard label="Compliance met" value="86%" detail="Across active reviews" icon={ShieldCheck} progress={86} /></RevealItem><RevealItem><StatCard label="Needs attention" value="03" detail="Human review recommended" icon={Activity} /></RevealItem></MotionList></Section>

      <Section number="02" title="Type & status" detail="Inter for interface · JetBrains Mono for data"><div className="grid gap-3 lg:grid-cols-[1.2fr_0.8fr]"><div className="rounded-lg border border-[#262626] bg-[#090909] p-6"><p className="mb-4 text-[10px] font-medium uppercase tracking-[0.14em] text-[#737373]">Interface typography</p><p className="text-2xl font-medium tracking-[-0.045em]">Evidence over noise.</p><p className="mt-2 max-w-md text-sm leading-6 text-[#737373]">Thoughtful hierarchy keeps the source, the decision, and its rationale in view.</p><div className="mt-6 border-t border-[#1d1d1d] pt-4"><p className="text-[10px] font-medium uppercase tracking-[0.14em] text-[#525252]">Identifiers & numbers</p><p className="mt-2 font-mono-numbers text-sm text-[#A3A3A3]">TND-2025-0084 <span className="ml-4 text-white">86.4%</span></p></div></div><div className="rounded-lg border border-[#262626] bg-[#090909] p-6"><p className="mb-5 text-[10px] font-medium uppercase tracking-[0.14em] text-[#737373]">Decision states</p><div className="flex flex-wrap gap-2"><StatusBadge status="Met" /><StatusBadge status="Not Met" /><StatusBadge status="Needs Review" /></div><p className="mt-6 border-t border-[#1d1d1d] pt-4 text-xs leading-5 text-[#737373]">Status colors stay muted and purposeful. Everything else is black, white, and grey.</p></div></div></Section>

      <Section number="03" title="Page header"><div className="rounded-lg border border-[#262626] bg-[#090909] p-5"><PageHeader eyebrow="Tender · TND-2025-0084" title="Office supplies framework" description="Review bidder responses against published eligibility requirements." actions={<Button variant="outline" size="sm">View tender <ArrowUpRight size={14} /></Button>} /></div></Section>

      <Section number="04" title="Sortable data table" detail="Click column headers · sticky table head · staggered rows"><DataTable columns={columns} rows={rows} rowKey="id" /><p className="mt-3 flex items-center gap-2 text-[10px] text-[#525252]"><span className="size-1 rounded-full bg-[#737373]" />Evidence stays attached to every requirement verdict</p></Section>

      <Section number="05" title="Document intake" detail="PDF · DOC · DOCX · ZIP"><FileDropzone onFiles={(files) => console.info("Selected file count:", files.length)} /></Section>

      <Section number="06" title="Progress & steps"><div className="grid gap-6 rounded-lg border border-[#262626] bg-[#090909] p-5 lg:grid-cols-[1.1fr_0.9fr]"><div className="flex items-center"><Stepper steps={["Tender", "Requirements", "Documents", "Review"]} currentStep={2} /></div><div className="border-t border-[#262626] pt-5 lg:border-l lg:border-t-0 lg:pl-6 lg:pt-0"><p className="mb-4 text-[10px] font-medium uppercase tracking-[0.14em] text-[#737373]">Animated progress</p><AnimatedProgress label="Requirements reviewed" value={72} /><div className="mt-5 flex gap-2"><ShimmerSkeleton className="h-8 flex-1" /><ShimmerSkeleton className="h-8 w-14" /></div><p className="mt-2 text-[10px] text-[#525252]">Loading skeleton · soft grayscale shimmer</p></div></div></Section>

      <Section number="07" title="Empty state"><EmptyState title="No assessments yet" description="Start a review to compare submitted bids against the published tender requirements." action={<Button size="sm">Create assessment <ArrowUpRight size={13} /></Button>} /></Section>

      <Section number="08" title="Feedback & overlays"><div className="grid gap-3 lg:grid-cols-3"><div className="flex min-h-40 items-center rounded-lg border border-[#262626] bg-[#090909] p-4"><AnimatePresence mode="wait">{toastVisible ? <Toast key="toast" title={confirmed ? "Assessment archived" : "Changes saved"} description={confirmed ? "This item is now in your archive." : "Your review progress is up to date."} onDismiss={() => setToastVisible(false)} /> : <motion.div key="show-toast" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}><Button variant="outline" size="sm" onClick={() => setToastVisible(true)}>Show toast</Button></motion.div>}</AnimatePresence></div><div className="flex min-h-40 flex-col items-start justify-center gap-3 rounded-lg border border-[#262626] bg-[#090909] p-5"><p className="text-sm font-medium">Spring modal</p><p className="text-xs leading-5 text-[#737373]">A deliberate pause before a consequential action.</p><Button variant="outline" size="sm" onClick={() => setDialogOpen(true)}>Open confirmation</Button></div><div className="flex min-h-40 flex-col items-start justify-center gap-3 rounded-lg border border-[#262626] bg-[#090909] p-5"><p className="text-sm font-medium">Slide-in drawer</p><p className="text-xs leading-5 text-[#737373]">Context and metadata, without losing your place.</p><Button variant="outline" size="sm" onClick={() => setDrawerOpen(true)}>Open drawer <ArrowDownRight size={13} /></Button></div></div></Section>

      <Section number="09" title="Actions"><div className="flex flex-wrap items-center gap-2 rounded-lg border border-[#262626] bg-[#090909] p-5"><Button>Primary action</Button><Button variant="outline">Secondary</Button><Button variant="ghost">Quiet action</Button><Button variant="destructive">Destructive</Button></div></Section>

      <div className="flex items-center justify-between border-t border-[#262626] pt-5 text-[10px] text-[#525252]"><span>BidCheck · Interface foundations</span><span className="font-mono-numbers">DESIGN / 001</span></div>
    </motion.div>
    <ConfirmDialog open={dialogOpen} title="Archive this assessment?" description="It will be removed from the active list. You can restore it from archived assessments." confirmLabel="Archive assessment" onConfirm={() => { setDialogOpen(false); setConfirmed(true); setToastVisible(true); }} onCancel={() => setDialogOpen(false)} />
    <Drawer open={drawerOpen} title="Assessment details" description="TND-2025-0084 · Northstar Supplies" onClose={() => setDrawerOpen(false)}><div className="space-y-6"><div><p className="text-[10px] font-medium uppercase tracking-[0.12em] text-[#525252]">Review status</p><div className="mt-2 flex items-center gap-2"><StatusBadge status="Needs Review" /><span className="text-xs text-[#737373]">Updated 2 minutes ago</span></div></div><div className="space-y-3 border-t border-[#262626] pt-5"><p className="text-[10px] font-medium uppercase tracking-[0.12em] text-[#525252]">Source documents</p><div className="flex items-center gap-3 rounded-md border border-[#262626] bg-[#111] p-3"><FileArchive size={16} className="text-[#737373]" /><span className="flex-1 text-xs">northstar-response.zip</span><span className="font-mono-numbers text-[10px] text-[#525252]">4.8 MB</span></div></div><div className="rounded-md border border-[#262626] bg-[#111] p-4"><p className="text-xs font-medium">Evidence excerpt</p><p className="mt-2 text-xs leading-5 text-[#A3A3A3]">“The company was established in 2019 and has delivered similar services…”</p><p className="mt-3 font-mono-numbers text-[10px] text-[#525252]">COMPANY PROFILE · P. 12</p></div><Button className="w-full" onClick={() => setDrawerOpen(false)}>Continue review</Button></div></Drawer>
  </AppShell>;
}

export default function App() {
  return <Routes>
    <Route path="/login" element={<LoginPage />} />
    <Route element={<ProtectedLayout />}>
      <Route index element={<Navigate to="/dashboard" replace />} />
      <Route path="/dashboard" element={<DashboardPage />} />
      <Route path="/tenders" element={<TendersPage />} />
      <Route path="/bidder-experience" element={<BidderExperiencePage />} />
      <Route path="/tenders/new" element={<NewTenderPage />} />
      <Route path="/tenders/:tenderId" element={<TenderWorkspaceLayout />}>
        <Route index element={<Navigate to="circular" replace />} />
        <Route path="circular" element={<TenderCircularPage />} />
        <Route path="criteria" element={<CriteriaPage />} />
        <Route path="submissions" element={<SubmissionsPage />} />
        <Route path="evaluation" element={<EvaluationPage />} />
        <Route path="results" element={<ResultsPage />} />
      </Route>
      <Route path="/design" element={<DesignPage />} />
    </Route>
    <Route path="*" element={<Navigate to="/dashboard" replace />} />
  </Routes>;
}
