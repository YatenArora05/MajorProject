/**
 * ExtractionWorkspace
 *
 * Upload flow:
 *  1. User picks a file and clicks "Upload".
 *  2. POST /api/tenders/:id/upload  — saves file + parses pages, returns job_id.
 *  3. We immediately open an EventSource to GET /api/tenders/:id/stream/:job_id.
 *  4. As the backend calls the LLM window by window it fires:
 *       event: progress  → update the progress bar
 *       event: criterion → append the new row to the table in real time
 *       event: done      → mark extraction complete
 *       event: error     → show error
 *  5. After streaming ends the standard criteria query is refreshed so
 *     filters and summary cards reflect the final state.
 */
import { useEffect, useRef, useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Edit2,
  FileText,
  Loader2,
  Plus,
  RefreshCw,
  Sparkles,
  Trash2,
  X,
} from "lucide-react";
import { motion, AnimatePresence } from "framer-motion";
import { Button } from "@/components/ui/button";
import {
  Drawer,
  EmptyState,
  FileDropzone,
  ShimmerSkeleton,
  StatusBadge,
} from "@/components/design-system";
import {
  criteriaApi,
  tendersApi,
  type Criterion,
  type CriteriaSummary,
  type ReviewStatus,
} from "@/lib/api";
import { queryKeys } from "@/lib/query";
import type { Status } from "@/components/design-system";

const BASE = import.meta.env.VITE_API_URL ?? "http://localhost:8000";

// ---------------------------------------------------------------------------
// Helpers / styles
// ---------------------------------------------------------------------------

const surface = "rounded-lg border border-[#262626] bg-[#090909]";
const fieldClass =
  "h-10 w-full rounded-md border border-[#303030] bg-[#111] px-3 text-sm text-[#FAFAFA] outline-none transition placeholder:text-[#525252] focus:border-[#737373] focus:ring-2 focus:ring-white/10";
const labelClass = "mb-1.5 block text-[11px] font-medium text-[#A3A3A3]";

function reviewStatusToUiStatus(rs: ReviewStatus): Status {
  if (rs === "approved") return "Met";
  if (rs === "rejected") return "Not Met";
  return "Needs Review";
}

function categoryColor(cat: string | null): string {
  const map: Record<string, string> = {
    FINANCIAL: "text-[#7eaacc] border-[#263040] bg-[#101520]",
    EXPERIENCE: "text-[#c4a66b] border-[#4a3b24] bg-[#1b1710]",
    TECHNICAL: "text-[#8eb79a] border-[#24432e] bg-[#101b14]",
    LEGAL: "text-[#c98b8b] border-[#4a2929] bg-[#1d1111]",
    DOCUMENT: "text-[#b59fd4] border-[#3b2f4a] bg-[#171020]",
    OTHER: "text-[#A3A3A3] border-[#303030] bg-[#171717]",
  };
  return map[(cat ?? "OTHER").toUpperCase()] ?? map["OTHER"]!;
}

// ---------------------------------------------------------------------------
// Streaming state type
// ---------------------------------------------------------------------------

interface StreamState {
  active: boolean;
  window: number;
  totalWindows: number;
  pages: string;
  liveRows: Criterion[];   // criteria received during this stream
  total: number;
  error: string;
}

const idleStream: StreamState = {
  active: false,
  window: 0,
  totalWindows: 0,
  pages: "",
  liveRows: [],
  total: 0,
  error: "",
};

// ---------------------------------------------------------------------------
// Progress bar during streaming
// ---------------------------------------------------------------------------

function ExtractionProgressBar({ state }: { state: StreamState }) {
  const pct =
    state.totalWindows > 0
      ? Math.round((state.window / state.totalWindows) * 100)
      : 10;

  return (
    <div className={`${surface} p-4 space-y-3`}>
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Sparkles size={14} className="animate-pulse text-[#A3A3A3]" />
          <span className="text-xs font-medium text-[#FAFAFA]">
            Extracting requirements…
          </span>
        </div>
        <span className="font-mono-numbers text-[10px] text-[#737373]">
          {state.liveRows.length} found
        </span>
      </div>

      {/* progress bar */}
      <div className="h-1 overflow-hidden rounded-full bg-[#262626]">
        <motion.div
          className="h-full rounded-full bg-[#A3A3A3]"
          initial={{ width: "5%" }}
          animate={{ width: `${pct}%` }}
          transition={{ duration: 0.4, ease: "easeOut" }}
        />
      </div>

      {state.pages && (
        <p className="text-[9px] text-[#525252]">
          Window {state.window} / {state.totalWindows} · pages {state.pages}
        </p>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Criterion row
// ---------------------------------------------------------------------------

function CriterionRow({
  criterion,
  tenderId,
  onSelect,
  isNew,
}: {
  criterion: Criterion;
  tenderId: string;
  onSelect: (c: Criterion) => void;
  isNew?: boolean;
}) {
  const qc = useQueryClient();

  const reviewMutation = useMutation({
    mutationFn: (action: "approve" | "reject" | "needs_review") =>
      criteriaApi.review(tenderId, criterion.id, action),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: queryKeys.criteria(tenderId) });
      void qc.invalidateQueries({ queryKey: queryKeys.criteriaSummary(tenderId) });
    },
  });

  const deleteMutation = useMutation({
    mutationFn: () => criteriaApi.delete(tenderId, criterion.id),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: queryKeys.criteria(tenderId) });
      void qc.invalidateQueries({ queryKey: queryKeys.criteriaSummary(tenderId) });
    },
  });

  return (
    <motion.tr
      layout
      initial={isNew ? { opacity: 0, y: -6, backgroundColor: "#1a2a1a" } : false}
      animate={{ opacity: 1, y: 0, backgroundColor: "rgba(0,0,0,0)" }}
      transition={{ duration: 0.35, ease: "easeOut" }}
      className="border-b border-[#1d1d1d] last:border-0 hover:bg-[#0f0f0f]"
    >
      <td className="px-4 py-3">
        <span
          className={`inline-flex items-center rounded border px-1.5 py-0.5 text-[9px] font-medium ${categoryColor(criterion.category)}`}
        >
          {criterion.category ?? "OTHER"}
        </span>
      </td>
      <td className="min-w-[220px] px-4 py-3">
        <button
          type="button"
          onClick={() => onSelect(criterion)}
          className="text-left text-xs font-medium text-[#FAFAFA] hover:underline"
        >
          {criterion.title}
        </button>
        {criterion.description && (
          <p className="mt-0.5 line-clamp-2 text-[10px] leading-4 text-[#737373]">
            {criterion.description}
          </p>
        )}
      </td>
      <td className="px-4 py-3 text-[10px] text-[#A3A3A3]">
        {criterion.applies_to.replace(/_/g, " ")}
      </td>
      <td className="px-4 py-3 text-[10px]">
        {criterion.is_mandatory ? (
          <span className="text-[#c98b8b]">Required</span>
        ) : (
          <span className="text-[#525252]">Optional</span>
        )}
      </td>
      <td className="px-4 py-3">
        <StatusBadge status={reviewStatusToUiStatus(criterion.review_status)} />
      </td>
      <td className="px-4 py-3">
        <div className="flex items-center gap-1">
          {criterion.review_status !== "approved" && (
            <button
              type="button"
              title="Approve"
              onClick={() => reviewMutation.mutate("approve")}
              disabled={reviewMutation.isPending}
              className="inline-flex size-7 items-center justify-center rounded-md border border-[#24432e] bg-[#101b14] text-[#8eb79a] hover:bg-[#1a3020] disabled:opacity-40"
            >
              <Check size={12} />
            </button>
          )}
          {criterion.review_status !== "rejected" && (
            <button
              type="button"
              title="Reject"
              onClick={() => reviewMutation.mutate("reject")}
              disabled={reviewMutation.isPending}
              className="inline-flex size-7 items-center justify-center rounded-md border border-[#4a2929] bg-[#1d1111] text-[#c98b8b] hover:bg-[#2a1515] disabled:opacity-40"
            >
              <X size={12} />
            </button>
          )}
          <button
            type="button"
            title="Edit / view details"
            onClick={() => onSelect(criterion)}
            className="inline-flex size-7 items-center justify-center rounded-md border border-[#303030] bg-[#171717] text-[#737373] hover:bg-[#222] hover:text-white"
          >
            <Edit2 size={12} />
          </button>
          {!criterion.locked && (
            <button
              type="button"
              title="Delete"
              onClick={() => deleteMutation.mutate()}
              disabled={deleteMutation.isPending}
              className="inline-flex size-7 items-center justify-center rounded-md border border-[#303030] bg-[#171717] text-[#737373] hover:border-[#4a2929] hover:bg-[#1d1111] hover:text-[#c98b8b] disabled:opacity-40"
            >
              <Trash2 size={12} />
            </button>
          )}
        </div>
      </td>
    </motion.tr>
  );
}

// ---------------------------------------------------------------------------
// Criterion detail drawer
// ---------------------------------------------------------------------------

function CriterionDrawer({
  criterion,
  tenderId,
  onClose,
}: {
  criterion: Criterion | null;
  tenderId: string;
  onClose: () => void;
}) {
  const qc = useQueryClient();
  const [editing, setEditing] = useState(false);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [sourceQuote, setSourceQuote] = useState("");

  const updateMutation = useMutation({
    mutationFn: (patch: Partial<Criterion>) =>
      criteriaApi.update(tenderId, criterion!.id, patch),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: queryKeys.criteria(tenderId) });
      setEditing(false);
    },
  });

  if (!criterion) return null;

  const startEdit = () => {
    setTitle(criterion.title);
    setDescription(criterion.description ?? "");
    setSourceQuote(criterion.source_quote ?? "");
    setEditing(true);
  };

  const saveEdit = (e: FormEvent) => {
    e.preventDefault();
    updateMutation.mutate({ title, description, source_quote: sourceQuote });
  };

  const confidence = (criterion.params?.confidence as number | null) ?? null;

  return (
    <Drawer
      open={Boolean(criterion)}
      title={editing ? "Edit Criterion" : criterion.title}
      description={`${criterion.category ?? "OTHER"} · ${criterion.applies_to.replace(/_/g, " ")}`}
      onClose={() => {
        setEditing(false);
        onClose();
      }}
    >
      {!editing ? (
        <div className="space-y-5">
          <div className="flex flex-wrap items-center gap-2">
            <StatusBadge status={reviewStatusToUiStatus(criterion.review_status)} />
            <span
              className={`inline-flex items-center rounded border px-2 py-0.5 text-[9px] ${categoryColor(criterion.category)}`}
            >
              {criterion.category ?? "OTHER"}
            </span>
            {criterion.is_mandatory ? (
              <span className="rounded border border-[#4a2929] bg-[#1d1111] px-2 py-0.5 text-[9px] text-[#c98b8b]">
                Required
              </span>
            ) : (
              <span className="rounded border border-[#303030] px-2 py-0.5 text-[9px] text-[#525252]">
                Optional
              </span>
            )}
          </div>

          {criterion.description && (
            <div>
              <p className="mb-1 text-[9px] font-medium uppercase tracking-[0.12em] text-[#525252]">
                Description
              </p>
              <p className="text-xs leading-5 text-[#A3A3A3]">{criterion.description}</p>
            </div>
          )}

          {Object.keys(criterion.params).some(
            (k) =>
              ["minimum_value", "maximum_value", "unit", "currency", "applicable_period"].includes(
                k,
              ) && criterion.params[k] != null,
          ) && (
            <div className="rounded-md border border-[#262626] bg-[#111] p-3">
              <p className="mb-2 text-[9px] font-medium uppercase tracking-[0.12em] text-[#525252]">
                Extracted Parameters
              </p>
              <dl className="space-y-1">
                {(
                  [
                    "minimum_value",
                    "maximum_value",
                    "unit",
                    "currency",
                    "applicable_period",
                  ] as const
                ).map((k) =>
                  criterion.params[k] != null ? (
                    <div key={k} className="flex justify-between text-[10px]">
                      <dt className="text-[#737373]">{k.replace(/_/g, " ")}</dt>
                      <dd className="font-mono-numbers text-[#FAFAFA]">
                        {String(criterion.params[k])}
                      </dd>
                    </div>
                  ) : null,
                )}
              </dl>
            </div>
          )}

          {Array.isArray(criterion.params?.required_documents) &&
            (criterion.params.required_documents as string[]).length > 0 && (
              <div>
                <p className="mb-1.5 text-[9px] font-medium uppercase tracking-[0.12em] text-[#525252]">
                  Required Documents
                </p>
                <ul className="space-y-1">
                  {(criterion.params.required_documents as string[]).map((doc, i) => (
                    <li key={i} className="flex items-center gap-2 text-[10px] text-[#A3A3A3]">
                      <FileText size={11} className="shrink-0 text-[#525252]" />
                      {doc}
                    </li>
                  ))}
                </ul>
              </div>
            )}

          {criterion.source_quote && (
            <div className="rounded-md border border-[#262626] bg-[#111] p-3">
              <p className="mb-2 text-[9px] font-medium uppercase tracking-[0.12em] text-[#525252]">
                Evidence Quote
              </p>
              <blockquote className="border-l border-[#737373] pl-3 text-xs leading-5 text-[#FAFAFA]">
                "{criterion.source_quote}"
              </blockquote>
              {criterion.source_page && (
                <p className="mt-2 font-mono-numbers text-[9px] text-[#525252]">
                  Page {criterion.source_page}
                </p>
              )}
            </div>
          )}

          {confidence !== null && (
            <div>
              <div className="flex justify-between text-[10px]">
                <span className="text-[#737373]">Extraction confidence</span>
                <span className="font-mono-numbers text-[#A3A3A3]">
                  {Math.round(confidence * 100)}%
                </span>
              </div>
              <div className="mt-1 h-1 overflow-hidden rounded-full bg-[#262626]">
                <div
                  className="h-full rounded-full bg-[#A3A3A3]"
                  style={{ width: `${confidence * 100}%` }}
                />
              </div>
            </div>
          )}

          <Button className="w-full" variant="outline" onClick={startEdit}>
            <Edit2 size={13} /> Edit this criterion
          </Button>
        </div>
      ) : (
        <form onSubmit={saveEdit} className="space-y-4">
          <div>
            <label className={labelClass}>Title</label>
            <input
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              required
              className={fieldClass}
            />
          </div>
          <div>
            <label className={labelClass}>Description</label>
            <textarea
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              rows={4}
              className={`${fieldClass} h-auto resize-y py-2 leading-5`}
            />
          </div>
          <div>
            <label className={labelClass}>Evidence quote</label>
            <textarea
              value={sourceQuote}
              onChange={(e) => setSourceQuote(e.target.value)}
              rows={3}
              className={`${fieldClass} h-auto resize-y py-2 leading-5`}
            />
          </div>
          {updateMutation.error && (
            <p className="text-xs text-[#c98b8b]">{updateMutation.error.message}</p>
          )}
          <div className="flex gap-2">
            <Button type="submit" disabled={updateMutation.isPending} className="flex-1">
              {updateMutation.isPending ? "Saving…" : "Save changes"}
            </Button>
            <Button type="button" variant="outline" onClick={() => setEditing(false)}>
              Cancel
            </Button>
          </div>
        </form>
      )}
    </Drawer>
  );
}

// ---------------------------------------------------------------------------
// Add criterion form
// ---------------------------------------------------------------------------

function AddCriterionForm({ tenderId, onDone }: { tenderId: string; onDone: () => void }) {
  const qc = useQueryClient();
  const [title, setTitle] = useState("");
  const [category, setCategory] = useState("OTHER");
  const [description, setDescription] = useState("");
  const [isMandatory, setIsMandatory] = useState(true);
  const [appliesTo, setAppliesTo] = useState("bidder");
  const [sourceQuote, setSourceQuote] = useState("");
  const [sourcePage, setSourcePage] = useState("");

  const mutation = useMutation({
    mutationFn: () =>
      criteriaApi.add(tenderId, {
        title,
        category,
        description,
        is_mandatory: isMandatory,
        applies_to: appliesTo,
        source_quote: sourceQuote || undefined,
        source_page: sourcePage ? Number(sourcePage) : undefined,
      }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: queryKeys.criteria(tenderId) });
      void qc.invalidateQueries({ queryKey: queryKeys.criteriaSummary(tenderId) });
      onDone();
    },
  });

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        mutation.mutate();
      }}
      className={`${surface} p-5 space-y-4`}
    >
      <p className="text-sm font-medium">Add a criterion manually</p>
      <div>
        <label className={labelClass}>Title *</label>
        <input
          required
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          className={fieldClass}
        />
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div>
          <label className={labelClass}>Category</label>
          <select
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            className={fieldClass}
          >
            {["FINANCIAL", "EXPERIENCE", "TECHNICAL", "LEGAL", "DOCUMENT", "OTHER"].map((c) => (
              <option key={c}>{c}</option>
            ))}
          </select>
        </div>
        <div>
          <label className={labelClass}>Applies to</label>
          <select
            value={appliesTo}
            onChange={(e) => setAppliesTo(e.target.value)}
            className={fieldClass}
          >
            <option value="bidder">Bidder</option>
            <option value="oem">OEM</option>
            <option value="bidder_or_oem">Bidder or OEM</option>
          </select>
        </div>
      </div>
      <div>
        <label className={labelClass}>Description</label>
        <textarea
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          rows={3}
          className={`${fieldClass} h-auto resize-y py-2 leading-5`}
        />
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div>
          <label className={labelClass}>Source page</label>
          <input
            type="number"
            min={1}
            value={sourcePage}
            onChange={(e) => setSourcePage(e.target.value)}
            className={fieldClass}
          />
        </div>
        <div className="flex items-end pb-2">
          <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-[#A3A3A3]">
            <input
              type="checkbox"
              checked={isMandatory}
              onChange={(e) => setIsMandatory(e.target.checked)}
              className="size-3.5 accent-white"
            />
            Mandatory
          </label>
        </div>
      </div>
      <div>
        <label className={labelClass}>Evidence quote</label>
        <textarea
          value={sourceQuote}
          onChange={(e) => setSourceQuote(e.target.value)}
          rows={2}
          className={`${fieldClass} h-auto resize-y py-2 leading-5`}
        />
      </div>
      {mutation.error && <p className="text-xs text-[#c98b8b]">{mutation.error.message}</p>}
      <div className="flex gap-2">
        <Button type="submit" disabled={mutation.isPending} className="flex-1">
          {mutation.isPending ? "Adding…" : "Add criterion"}
        </Button>
        <Button type="button" variant="outline" onClick={onDone}>
          Cancel
        </Button>
      </div>
    </form>
  );
}

// ---------------------------------------------------------------------------
// Summary cards
// ---------------------------------------------------------------------------

function SummaryCard({ label, value, color }: { label: string; value: number; color: string }) {
  return (
    <div className={`rounded-lg border p-4 ${color}`}>
      <p className="text-[9px] font-medium uppercase tracking-[0.12em] opacity-70">{label}</p>
      <p className="mt-2 font-mono-numbers text-2xl font-semibold">{value}</p>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Upload panel (now two-phase: upload → stream)
// ---------------------------------------------------------------------------

function UploadPanel({
  tenderId,
  onStreamStart,
}: {
  tenderId: string;
  onStreamStart: (jobId: string) => void;
}) {
  const [files, setFiles] = useState<File[]>([]);
  const [error, setError] = useState("");

  // Phase 1: upload the file
  const uploadMutation = useMutation({
    mutationFn: () => tendersApi.uploadAndExtract(tenderId, files[0]!),
    onSuccess: (job) => {
      setFiles([]);
      onStreamStart(job.id);
    },
    onError: (err: Error) => setError(err.message),
  });

  return (
    <div className={`${surface} p-5`}>
      <p className="text-sm font-medium">Upload tender circular</p>
      <p className="mt-1 text-xs text-[#737373]">
        Upload a PDF or DOCX — requirements appear in the table as they are extracted.
      </p>
      <div className="mt-4">
        <FileDropzone accept=".pdf,.docx,.doc" multiple={false} onFiles={setFiles} />
      </div>
      {files[0] && (
        <p className="mt-2 flex items-center gap-2 text-[10px] text-[#A3A3A3]">
          <FileText size={13} /> {files[0].name}
        </p>
      )}
      {error && <p className="mt-2 text-xs text-[#c98b8b]">{error}</p>}
      <Button
        className="mt-4 w-full"
        disabled={!files.length || uploadMutation.isPending}
        onClick={() => {
          setError("");
          uploadMutation.mutate();
        }}
      >
        {uploadMutation.isPending ? (
          <>
            <Loader2 size={14} className="animate-spin" /> Preparing document…
          </>
        ) : (
          "Upload and extract requirements"
        )}
      </Button>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Main exported component
// ---------------------------------------------------------------------------

export function ExtractionWorkspace({ tenderId }: { tenderId: string }) {
  const qc = useQueryClient();

  // Live rows received from the SSE stream during extraction
  const [stream, setStream] = useState<StreamState>(idleStream);
  // IDs of rows that just arrived (for the green flash animation)
  const [newIds, setNewIds] = useState<Set<string>>(new Set());
  const esRef = useRef<EventSource | null>(null);

  const [selectedCriterion, setSelectedCriterion] = useState<Criterion | null>(null);
  const [showAddForm, setShowAddForm] = useState(false);
  const [categoryFilter, setCategoryFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState("");

  // Persisted criteria from the backend (after streaming finishes)
  const criteriaQuery = useQuery({
    queryKey: queryKeys.criteria(tenderId),
    queryFn: () =>
      criteriaApi.list(tenderId, {
        category: categoryFilter || undefined,
        review_status: statusFilter || undefined,
      }),
    enabled: !stream.active,  // don't poll while streaming
  });

  const summaryQuery = useQuery({
    queryKey: queryKeys.criteriaSummary(tenderId),
    queryFn: () => criteriaApi.summary(tenderId),
    enabled: !stream.active,
  });

  const approveAllMutation = useMutation({
    mutationFn: () => criteriaApi.approveAll(tenderId),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: queryKeys.criteria(tenderId) });
      void qc.invalidateQueries({ queryKey: queryKeys.criteriaSummary(tenderId) });
    },
  });

  const lockMutation = useMutation({
    mutationFn: () => criteriaApi.lock(tenderId),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: queryKeys.criteria(tenderId) });
    },
  });

  // Clean up SSE on unmount
  useEffect(() => {
    return () => {
      esRef.current?.close();
    };
  }, []);

  // Open SSE connection once we have a job_id
  const startStream = (jobId: string) => {
    esRef.current?.close();
    setStream({ ...idleStream, active: true });
    setNewIds(new Set());

    const url = `${BASE}/api/tenders/${tenderId}/stream/${jobId}`;
    const es = new EventSource(url);
    esRef.current = es;

    es.addEventListener("progress", (e) => {
      const d = JSON.parse(e.data) as { window: number; total_windows: number; pages: string };
      setStream((prev) => ({
        ...prev,
        window: d.window,
        totalWindows: d.total_windows,
        pages: d.pages,
      }));
    });

    es.addEventListener("criterion", (e) => {
      const criterion = JSON.parse(e.data) as Criterion;
      setStream((prev) => ({
        ...prev,
        liveRows: [...prev.liveRows, criterion],
      }));
      setNewIds((prev) => new Set([...prev, criterion.id]));
      // Remove the "new" highlight after 2 s
      setTimeout(() => {
        setNewIds((prev) => {
          const next = new Set(prev);
          next.delete(criterion.id);
          return next;
        });
      }, 2000);
    });

    es.addEventListener("done", (e) => {
      const d = JSON.parse(e.data) as { total: number };
      setStream((prev) => ({ ...prev, active: false, total: d.total }));
      es.close();
      // Refresh both queries now that streaming is complete
      void qc.invalidateQueries({ queryKey: queryKeys.criteria(tenderId) });
      void qc.invalidateQueries({ queryKey: queryKeys.criteriaSummary(tenderId) });
    });

    es.addEventListener("error", (e) => {
      let detail = "Extraction failed.";
      if (e instanceof MessageEvent) {
        try {
          detail = (JSON.parse(e.data) as { detail: string }).detail;
        } catch {
          /* ignore */
        }
      }
      setStream((prev) => ({ ...prev, active: false, error: detail }));
      es.close();
    });

    // Generic onerror (network drop etc.)
    es.onerror = () => {
      if (es.readyState === EventSource.CLOSED) {
        setStream((prev) =>
          prev.active ? { ...prev, active: false, error: "Connection closed unexpectedly." } : prev,
        );
      }
    };
  };

  const refresh = () => {
    void qc.invalidateQueries({ queryKey: queryKeys.criteria(tenderId) });
    void qc.invalidateQueries({ queryKey: queryKeys.criteriaSummary(tenderId) });
  };

  // During streaming, show live rows; after, show persisted rows
  const displayRows: Criterion[] = stream.active
    ? stream.liveRows
    : (criteriaQuery.data ?? []);

  const summary: CriteriaSummary = summaryQuery.data ?? {
    total: 0,
    by_category: {},
    by_review_status: {},
  };

  return (
    <div className="space-y-6">
      {/* Upload */}
      <UploadPanel tenderId={tenderId} onStreamStart={startStream} />

      {/* Streaming progress bar */}
      {stream.active && <ExtractionProgressBar state={stream} />}

      {/* Stream error */}
      {stream.error && (
        <div className="flex items-center gap-2 rounded-lg border border-[#4a2929] bg-[#1d1111] p-4 text-sm text-[#c98b8b]">
          <AlertCircle size={16} /> {stream.error}
        </div>
      )}

      {/* Summary cards (shown after stream completes) */}
      {!stream.active && summary.total > 0 && (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
          <SummaryCard
            label="Total"
            value={summary.total}
            color="border-[#262626] bg-[#090909] text-[#FAFAFA]"
          />
          {Object.entries(summary.by_category).map(([cat, count]) => (
            <SummaryCard key={cat} label={cat} value={count} color={categoryColor(cat)} />
          ))}
        </div>
      )}

      {/* Review status bar */}
      {!stream.active && summary.total > 0 && (
        <div className={`${surface} flex flex-wrap items-center justify-between gap-3 p-4`}>
          <div className="flex flex-wrap gap-3 text-xs">
            {Object.entries(summary.by_review_status).map(([st, count]) => (
              <span key={st} className="flex items-center gap-1.5 text-[#A3A3A3]">
                <span className="font-mono-numbers font-semibold text-[#FAFAFA]">{count}</span>
                {st.replace(/_/g, " ")}
              </span>
            ))}
          </div>
          <div className="flex flex-wrap gap-2">
            <Button
              size="sm"
              variant="outline"
              disabled={approveAllMutation.isPending}
              onClick={() => approveAllMutation.mutate()}
            >
              <CheckCircle2 size={13} /> Approve all pending
            </Button>
            <Button
              size="sm"
              disabled={
                lockMutation.isPending || (summary.by_review_status["approved"] ?? 0) === 0
              }
              onClick={() => lockMutation.mutate()}
            >
              Lock approved criteria
            </Button>
          </div>
        </div>
      )}

      {/* Filters + add button */}
      {(displayRows.length > 0 || !stream.active) && (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap gap-2">
            <select
              value={categoryFilter}
              onChange={(e) => {
                setCategoryFilter(e.target.value);
                refresh();
              }}
              className="h-8 rounded-md border border-[#303030] bg-[#111] px-2 text-[11px] text-[#A3A3A3] outline-none"
            >
              <option value="">All categories</option>
              {["FINANCIAL", "EXPERIENCE", "TECHNICAL", "LEGAL", "DOCUMENT", "OTHER"].map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
            <select
              value={statusFilter}
              onChange={(e) => {
                setStatusFilter(e.target.value);
                refresh();
              }}
              className="h-8 rounded-md border border-[#303030] bg-[#111] px-2 text-[11px] text-[#A3A3A3] outline-none"
            >
              <option value="">All statuses</option>
              <option value="pending_review">Pending review</option>
              <option value="approved">Approved</option>
              <option value="rejected">Rejected</option>
              <option value="needs_review">Needs review</option>
            </select>
            {!stream.active && (
              <button
                type="button"
                onClick={refresh}
                className="inline-flex size-8 items-center justify-center rounded-md border border-[#303030] text-[#737373] hover:bg-[#111] hover:text-white"
              >
                <RefreshCw size={13} />
              </button>
            )}
          </div>
          {!stream.active && (
            <Button size="sm" variant="outline" onClick={() => setShowAddForm((v) => !v)}>
              <Plus size={13} /> Add criterion
            </Button>
          )}
        </div>
      )}

      {/* Add form */}
      <AnimatePresence>
        {showAddForm && (
          <motion.div
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: "auto" }}
            exit={{ opacity: 0, height: 0 }}
            className="overflow-hidden"
          >
            <AddCriterionForm tenderId={tenderId} onDone={() => setShowAddForm(false)} />
          </motion.div>
        )}
      </AnimatePresence>

      {/* Live counter while streaming */}
      {stream.active && stream.liveRows.length > 0 && (
        <p className="text-[10px] text-[#737373]">
          <span className="font-mono-numbers font-semibold text-[#A3A3A3]">
            {stream.liveRows.length}
          </span>{" "}
          requirement{stream.liveRows.length !== 1 ? "s" : ""} found so far — reviewing continues after extraction completes
        </p>
      )}

      {/* Criteria table */}
      {criteriaQuery.isPending && !stream.active ? (
        <div className="space-y-2">
          {[0, 1, 2, 3].map((k) => (
            <ShimmerSkeleton key={k} className="h-14" />
          ))}
        </div>
      ) : criteriaQuery.error && !stream.active ? (
        <div className="flex items-center gap-2 rounded-lg border border-[#4a2929] bg-[#1d1111] p-4 text-sm text-[#c98b8b]">
          <AlertCircle size={16} /> {criteriaQuery.error.message}
        </div>
      ) : displayRows.length === 0 ? (
        <EmptyState
          title={stream.active ? "Extracting…" : "No requirements extracted yet"}
          description={
            stream.active
              ? "Requirements will appear here as each section of the document is processed."
              : "Upload a tender circular above to automatically extract all eligibility requirements."
          }
        />
      ) : (
        <div className="overflow-x-auto rounded-lg border border-[#262626] bg-[#090909]">
          <table className="w-full min-w-[800px] border-collapse text-left">
            <thead className="sticky top-0 z-10 bg-[#111]">
              <tr>
                {["Category", "Requirement", "Applies To", "Mandatory", "Status", "Actions"].map(
                  (h) => (
                    <th
                      key={h}
                      className="border-b border-[#262626] px-4 py-3 text-[9px] font-medium uppercase tracking-[0.12em] text-[#737373]"
                    >
                      {h}
                    </th>
                  ),
                )}
              </tr>
            </thead>
            <tbody>
              {displayRows.map((c) => (
                <CriterionRow
                  key={c.id}
                  criterion={c}
                  tenderId={tenderId}
                  onSelect={setSelectedCriterion}
                  isNew={newIds.has(c.id)}
                />
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Completion notice */}
      {!stream.active && stream.total > 0 && (
        <p className="text-[10px] text-[#525252]">
          Extraction complete —{" "}
          <span className="font-mono-numbers text-[#A3A3A3]">{stream.total}</span>{" "}
          requirement{stream.total !== 1 ? "s" : ""} extracted from this document.
        </p>
      )}

      {/* Detail drawer */}
      <CriterionDrawer
        criterion={selectedCriterion}
        tenderId={tenderId}
        onClose={() => setSelectedCriterion(null)}
      />
    </div>
  );
}
