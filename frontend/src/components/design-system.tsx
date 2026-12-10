import {
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
  type CSSProperties,
  type DragEvent,
  type ReactNode,
} from "react";
import {
  AnimatePresence,
  motion,
  useInView,
  useReducedMotion,
} from "framer-motion";
import { Link } from "react-router-dom";
import {
  Activity,
  ArrowDown,
  ArrowDownUp,
  ArrowUp,
  Bell,
  CheckCircle2,
  Check,
  ChevronRight,
  CircleHelp,
  FileCheck2,
  FileText,
  FolderOpen,
  LayoutDashboard,
  LogOut,
  Menu,
  Search,
  Settings2,
  Sun,
  Moon,
  Upload,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export type Status = "Met" | "Not Met" | "Needs Review";
export type ShellNavItem = { label: string; href: string; icon: typeof LayoutDashboard };

const spring = { type: "spring", stiffness: 320, damping: 30 } as const;
const easeOut = [0.22, 1, 0.36, 1] as const;

export function AppShell({ children, activePage = "Design system", navigation: customNavigation, userName = "Jordan Davis", onLogout }: { children: ReactNode; activePage?: string; navigation?: ShellNavItem[]; userName?: string; onLogout?: () => void }) {
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [theme, setTheme] = useState<"dark" | "light">(() => {
    const saved = window.localStorage.getItem("bidcheck-theme");
    return saved === "light" ? "light" : "dark";
  });
  const reducedMotion = useReducedMotion();
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    window.localStorage.setItem("bidcheck-theme", theme);
  }, [theme]);
  const defaultNavigation: ShellNavItem[] = [
    { label: "Overview", icon: LayoutDashboard, href: "/" },
    { label: "Tenders", icon: FolderOpen, href: "/tenders" },
    { label: "Assessments", icon: FileCheck2, href: "/assessments" },
    { label: "Design system", icon: Settings2, href: "/design" },
  ];
  const navigation = customNavigation ?? defaultNavigation;

  return (
    <div className="min-h-screen bg-black text-[#FAFAFA]">
      <motion.aside
        animate={{ width: mobileOpen ? 248 : collapsed ? 76 : 248 }}
        transition={reducedMotion ? { duration: 0 } : spring}
        className={cn(
          "fixed inset-y-0 left-0 z-30 hidden flex-col overflow-hidden border-r border-[#262626] bg-[#080808] md:flex",
          mobileOpen && "flex",
        )}
      >
        <Link to="/dashboard" className="flex h-17 min-w-62 items-center gap-3 border-b border-[#262626] px-5">
          <span className="flex size-8 shrink-0 items-center justify-center rounded-md bg-white text-black"><FileCheck2 size={16} /></span>
          <AnimatePresence initial={false}>
            {!collapsed && <motion.span initial={reducedMotion ? false : { opacity: 0, x: -8 }} animate={{ opacity: 1, x: 0 }} exit={reducedMotion ? { opacity: 0 } : { opacity: 0, x: -8 }} transition={reducedMotion ? { duration: 0 } : spring} className="text-[15px] font-semibold tracking-[-0.04em]">BidCheck</motion.span>}
          </AnimatePresence>
          {!collapsed && <span className="ml-auto rounded border border-[#303030] px-1.5 py-0.5 text-[9px] font-medium tracking-[0.12em] text-[#737373]">BETA</span>}
        </Link>
        <div className="min-w-62 px-4 pt-7">
          {!collapsed && <p className="mb-3 px-2 text-[10px] font-semibold uppercase tracking-[0.14em] text-[#737373]">Workspace</p>}
          <nav className="space-y-1">
            {navigation.map(({ label, icon: Icon, href }) => {
              const active = activePage === label;
              return <Link key={label} to={href} title={collapsed ? label : undefined} className={cn("flex h-9 items-center gap-3 rounded-md px-2.5 text-[13px] transition-colors", active ? "bg-[#171717] font-medium text-white" : "text-[#A3A3A3] hover:bg-[#111] hover:text-white")}><Icon size={16} strokeWidth={1.8} />{!collapsed && label}</Link>;
            })}
          </nav>
        </div>
        <div className="mt-auto min-w-62 border-t border-[#262626] p-4">
          <div className="flex w-full items-center gap-3 rounded-md p-2 text-left hover:bg-[#111]">
            <span className="flex size-8 shrink-0 items-center justify-center rounded-full border border-[#303030] bg-[#171717] text-[10px] font-medium">JD</span>
            {!collapsed && <span className="min-w-0 flex-1"><span className="block truncate text-xs font-medium">{userName}</span><span className="mt-0.5 block text-[11px] text-[#737373]">Procurement team</span></span>}
            {!collapsed && onLogout && <button aria-label="Sign out" onClick={onLogout} className="text-[#737373] hover:text-white"><LogOut size={15} /></button>}
            {!collapsed && !onLogout && <Settings2 size={15} className="text-[#737373]" />}
          </div>
        </div>
      </motion.aside>
      <div className={cn("min-h-screen transition-[margin] duration-300 ease-out", collapsed ? "md:ml-19" : "md:ml-62")}>
        <header className="sticky top-0 z-20 flex h-17 items-center justify-between border-b border-[#262626] bg-black/90 px-5 backdrop-blur-xl sm:px-8">
          <div className="flex items-center gap-3 text-[13px] text-[#737373]"><button aria-label="Toggle sidebar" onClick={() => { if (window.matchMedia("(min-width: 768px)").matches) setCollapsed((value) => !value); else setMobileOpen((value) => !value); }} className="flex size-8 items-center justify-center rounded-md text-[#A3A3A3] hover:bg-[#171717] hover:text-white"><Menu size={17} /></button><span className="hidden sm:inline">Workspace</span><ChevronRight size={14} className="hidden sm:block" /><span className="font-medium text-[#FAFAFA]">{activePage}</span></div>
          <div className="flex items-center gap-2"><button aria-label="Search" className="flex size-9 items-center justify-center rounded-md text-[#A3A3A3] hover:bg-[#171717] hover:text-white"><Search size={17} /></button><button aria-label="Notifications" className="relative flex size-9 items-center justify-center rounded-md text-[#A3A3A3] hover:bg-[#171717] hover:text-white"><Bell size={17} /><span className="absolute right-2 top-2 size-1.5 rounded-full bg-white" /></button><button type="button" aria-label={`Switch to ${theme === "dark" ? "day" : "night"} mode`} title={`Switch to ${theme === "dark" ? "day" : "night"} mode`} onClick={() => setTheme((current) => current === "dark" ? "light" : "dark")} className="flex size-9 items-center justify-center rounded-md text-[#A3A3A3] transition-colors hover:bg-[#171717] hover:text-white">{theme === "dark" ? <Sun size={17} /> : <Moon size={17} />}</button><div className="ml-1 hidden h-6 border-l border-[#262626] sm:block" /><span className="hidden text-xs font-medium text-[#A3A3A3] sm:block">College procurement</span></div>
        </header>
        <main className="mx-auto w-full max-w-360 px-5 py-8 sm:px-8 lg:px-10">
          <motion.div initial={reducedMotion ? false : { opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={reducedMotion ? { duration: 0 } : { duration: 0.55, ease: easeOut }}>{children}</motion.div>
        </main>
      </div>
      <AnimatePresence>{mobileOpen && <motion.button aria-label="Close navigation" initial={reducedMotion ? false : { opacity: 0 }} animate={{ opacity: 0.4 }} exit={{ opacity: 0 }} transition={reducedMotion ? { duration: 0 } : undefined} onClick={() => setMobileOpen(false)} className="fixed inset-0 z-20 bg-black md:hidden" />}</AnimatePresence>
    </div>
  );
}

export function PageHeader({ eyebrow, title, description, actions }: { eyebrow?: string; title: string; description?: string; actions?: ReactNode }) {
  return <div className="mb-10 flex flex-col justify-between gap-5 border-b border-[#262626] pb-7 sm:flex-row sm:items-end"><div>{eyebrow && <p className="mb-2 text-[10px] font-medium uppercase tracking-[0.16em] text-[#737373]">{eyebrow}</p>}<h1 className="text-[30px] font-semibold leading-tight tracking-[-0.055em] sm:text-[36px]">{title}</h1>{description && <p className="mt-2 max-w-2xl text-sm leading-6 text-[#A3A3A3]">{description}</p>}</div>{actions && <div className="flex shrink-0 items-center gap-2">{actions}</div>}</div>;
}

const statusStyles: Record<Status, string> = {
  Met: "border-[#24432e] bg-[#101b14] text-[#8eb79a]",
  "Not Met": "border-[#4a2929] bg-[#1d1111] text-[#c98b8b]",
  "Needs Review": "border-[#4a3b24] bg-[#1b1710] text-[#c4a66b]",
};

export function StatusBadge({ status }: { status: Status }) {
  const reducedMotion = useReducedMotion();
  const CheckIcon = status === "Met" ? Check : status === "Not Met" ? X : CircleHelp;
  return <motion.span initial={reducedMotion ? false : { opacity: 0, scale: 0.88 }} animate={{ opacity: 1, scale: 1 }} transition={reducedMotion ? { duration: 0 } : spring} className={cn("inline-flex items-center gap-1.5 rounded border px-2 py-1 text-[10px] font-medium", statusStyles[status])}>
    {status !== "Needs Review" ? <svg aria-hidden="true" viewBox="0 0 12 12" className="size-3"><motion.path d={status === "Met" ? "M2 6.2 4.7 9 10 3" : "m3 3 6 6m0-6L3 9"} fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" initial={reducedMotion ? false : { pathLength: 0 }} animate={{ pathLength: 1 }} transition={reducedMotion ? { duration: 0 } : { duration: 0.45, ease: easeOut }} /></svg> : <CheckIcon size={12} />}{status}
  </motion.span>;
}

export type DataColumn<T> = { key: keyof T; header: string; render?: (value: T[keyof T], row: T) => ReactNode; className?: string; sortable?: boolean };

export function DataTable<T extends object>({ columns, rows, rowKey }: { columns: DataColumn<T>[]; rows: T[]; rowKey: keyof T }) {
  const [sort, setSort] = useState<{ key: keyof T; direction: "asc" | "desc" } | null>(null);
  const reducedMotion = useReducedMotion();
  const sortedRows = sort ? [...rows].sort((a, b) => {
    const av = String(a[sort.key] ?? "").toLocaleLowerCase();
    const bv = String(b[sort.key] ?? "").toLocaleLowerCase();
    return av.localeCompare(bv, undefined, { numeric: true }) * (sort.direction === "asc" ? 1 : -1);
  }) : rows;
  return <div className="overflow-hidden rounded-lg border border-[#262626] bg-[#090909]"><div className="max-h-90 overflow-auto"><table className="w-full border-collapse text-left text-[13px]"><thead className="sticky top-0 z-10 bg-[#111]"><tr>{columns.map((column) => <th key={String(column.key)} className={cn("border-b border-[#262626] px-4 py-3 text-[10px] font-medium uppercase tracking-[0.12em] text-[#737373]", column.className)}><button className={cn("inline-flex items-center gap-1.5", column.sortable && "hover:text-white")} onClick={() => column.sortable && setSort((current) => ({ key: column.key, direction: current?.key === column.key && current.direction === "asc" ? "desc" : "asc" }))} disabled={!column.sortable}>{column.header}{column.sortable && (sort?.key === column.key ? sort.direction === "asc" ? <ArrowUp size={12} /> : <ArrowDown size={12} /> : <ArrowDownUp size={12} className="opacity-50" />)}</button></th>)}</tr></thead><tbody>{sortedRows.map((row, index) => <motion.tr key={String(row[rowKey])} initial={reducedMotion ? false : { opacity: 0, y: 7 }} animate={{ opacity: 1, y: 0 }} transition={reducedMotion ? { duration: 0 } : { delay: Math.min(index * 0.045, 0.3), duration: 0.35, ease: easeOut }} className="border-b border-[#1d1d1d] last:border-0 hover:bg-[#111]">{columns.map((column) => <td key={String(column.key)} className={cn("px-4 py-3.5 text-[#A3A3A3]", column.className)}>{column.render ? column.render(row[column.key], row) : String(row[column.key] ?? "—")}</td>)}</motion.tr>)}</tbody></table></div></div>;
}

function AnimatedNumber({ value }: { value: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  const isInView = useInView(ref, { once: true, amount: 0.4 });
  const reducedMotion = useReducedMotion();
  const number = Number.parseFloat(value.replace(/[^0-9.]/g, ""));
  const suffix = value.replace(/[0-9.]/g, "");
  const decimals = value.includes(".") ? value.split(".")[1].replace(/[^0-9]/g, "").length : 0;
  const [display, setDisplay] = useState(0);
  useEffect(() => {
    if (!isInView) return;
    if (reducedMotion) return;
    let frame = 0;
    const duration = 950;
    const start = performance.now();
    const tick = (now: number) => {
      const progress = Math.min((now - start) / duration, 1);
      setDisplay(number * (1 - Math.pow(1 - progress, 4)));
      if (progress < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [isInView, number, reducedMotion]);
  return <span ref={ref}>{(reducedMotion ? number : display).toFixed(decimals)}{suffix}</span>;
}

function SpotlightCard({ children, className }: { children: ReactNode; className?: string }) {
  const [spot, setSpot] = useState({ x: 0, y: 0 });
  return <div onMouseMove={(event) => { const rect = event.currentTarget.getBoundingClientRect(); setSpot({ x: event.clientX - rect.left, y: event.clientY - rect.top }); }} style={{ "--spot-x": `${spot.x}px`, "--spot-y": `${spot.y}px` } as CSSProperties} className={cn("spotlight-card rounded-lg border border-[#262626] bg-[#111]", className)}>{children}</div>;
}

export function StatCard({ label, value, detail, icon: Icon = Activity, progress }: { label: string; value: string; detail?: string; icon?: typeof Activity; progress?: number }) {
  const reducedMotion = useReducedMotion();
  return <SpotlightCard className="group p-5 transition-colors hover:border-[#3a3a3a]"><div className="flex items-center justify-between"><p className="text-xs font-medium text-[#A3A3A3]">{label}</p><Icon size={16} className="text-[#737373] transition-colors group-hover:text-[#FAFAFA]" /></div><p className="mt-5 font-mono-numbers text-[28px] font-medium leading-none tracking-[-0.06em] text-[#FAFAFA]"><AnimatedNumber value={value} /></p>{detail && <p className="mt-2 text-[11px] text-[#737373]">{detail}</p>}{progress !== undefined && <div className="mt-5 h-1 overflow-hidden rounded-full bg-[#262626]"><motion.div initial={{ scaleX: 0 }} whileInView={{ scaleX: progress / 100 }} viewport={{ once: true }} style={{ transformOrigin: "left" }} transition={reducedMotion ? { duration: 0 } : { duration: 0.9, ease: easeOut }} className="h-full rounded-full bg-[#A3A3A3]" /></div>}</SpotlightCard>;
}

export function ShimmerSkeleton({ className }: { className?: string }) {
  return <div aria-label="Loading" className={cn("skeleton-shimmer rounded-md bg-[#171717]", className)} />;
}

export function EmptyState({ title, description, action }: { title: string; description: string; action?: ReactNode }) {
  const reducedMotion = useReducedMotion();
  return <motion.div initial={reducedMotion ? false : { opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={reducedMotion ? { duration: 0 } : { duration: 0.4, ease: easeOut }} className="flex min-h-52 flex-col items-center justify-center rounded-lg border border-dashed border-[#303030] bg-[#090909] px-6 py-10 text-center"><span className="mb-4 flex size-10 items-center justify-center rounded-lg border border-[#262626] bg-[#111] text-[#A3A3A3]"><FileText size={18} /></span><h3 className="text-sm font-medium text-[#FAFAFA]">{title}</h3><p className="mt-1.5 max-w-sm text-xs leading-5 text-[#737373]">{description}</p>{action && <div className="mt-4">{action}</div>}</motion.div>;
}

export function FileDropzone({ onFiles, accept = ".pdf,.doc,.docx,.zip", multiple = true, sizeHint = "up to 25 MB each" }: { onFiles?: (files: File[]) => void; accept?: string; multiple?: boolean; sizeHint?: string }) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);
  const [files, setFiles] = useState<File[]>([]);
  const [fileError, setFileError] = useState("");
  const reducedMotion = useReducedMotion();
  const acceptedExtensions = accept.split(",").map((extension) => extension.trim()).filter(Boolean);
  const updateFiles = (nextFiles: File[]) => {
    const allowedExtensions = accept.split(",").map((extension) => extension.trim().toLowerCase()).filter((extension) => extension.startsWith("."));
    const acceptedFiles = nextFiles.filter((file) => allowedExtensions.some((extension) => file.name.toLowerCase().endsWith(extension)));
    setFileError(acceptedFiles.length === nextFiles.length ? "" : `Unsupported file type. Accepted: ${allowedExtensions.join(", ")}.`);
    setFiles(acceptedFiles);
    onFiles?.(acceptedFiles);
  };
  const handleChange = (event: ChangeEvent<HTMLInputElement>) => updateFiles(Array.from(event.target.files ?? []));
  const handleDrop = (event: DragEvent<HTMLDivElement>) => { event.preventDefault(); setDragging(false); updateFiles(Array.from(event.dataTransfer.files)); };
  return <motion.div onDragOver={(event) => { event.preventDefault(); setDragging(true); }} onDragLeave={() => setDragging(false)} onDrop={handleDrop} animate={dragging && !reducedMotion ? { scale: 1.01 } : { scale: 1 }} transition={spring} className={cn("rounded-lg border border-dashed px-6 py-8 text-center transition-colors", dragging ? "border-[#737373] bg-[#171717]" : "border-[#303030] bg-[#090909] hover:bg-[#0d0d0d]")}><input ref={inputRef} className="hidden" type="file" accept={accept} multiple={multiple} onChange={handleChange} /><motion.span animate={dragging && !reducedMotion ? { y: -4 } : { y: 0 }} className="mx-auto mb-3 flex size-10 items-center justify-center rounded-lg border border-[#262626] bg-[#111] text-[#A3A3A3]"><Upload size={17} /></motion.span><p className="text-sm font-medium text-[#FAFAFA]">{files.length ? `${files.length} file${files.length === 1 ? "" : "s"} selected` : "Drop tender documents here"}</p><p className="mt-1.5 text-xs text-[#737373]">Accepted: {acceptedExtensions.join(", ")} · {sizeHint}</p>{fileError && <p role="alert" className="mt-2 text-xs text-[#c98b8b]">{fileError}</p>}
  <Button variant="outline" size="sm" className="mt-4" onClick={() => inputRef.current?.click()}>Browse files</Button></motion.div>;
}

export function ConfirmDialog({ open, title, description, confirmLabel = "Confirm", onConfirm, onCancel }: { open: boolean; title: string; description: string; confirmLabel?: string; onConfirm: () => void; onCancel: () => void }) {
  const reducedMotion = useReducedMotion();
  const transition = reducedMotion ? { duration: 0 } : undefined;
  return <AnimatePresence>{open && <motion.div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm" initial={reducedMotion ? false : { opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={transition} onMouseDown={(event) => event.target === event.currentTarget && onCancel()}><motion.div role="alertdialog" aria-modal="true" aria-labelledby="confirm-title" aria-describedby="confirm-description" initial={reducedMotion ? false : { opacity: 0, scale: 0.94, y: 12 }} animate={{ opacity: 1, scale: 1, y: 0 }} exit={reducedMotion ? { opacity: 0 } : { opacity: 0, scale: 0.97, y: 8 }} transition={reducedMotion ? { duration: 0 } : spring} className="w-full max-w-105 rounded-lg border border-[#303030] bg-[#111] p-6 shadow-2xl shadow-black/50"><div className="mb-4 flex size-9 items-center justify-center rounded-md border border-[#262626] bg-[#171717] text-[#A3A3A3]"><CircleHelp size={17} /></div><h2 id="confirm-title" className="text-base font-semibold tracking-[-0.02em]">{title}</h2><p id="confirm-description" className="mt-2 text-sm leading-6 text-[#A3A3A3]">{description}</p><div className="mt-6 flex justify-end gap-2"><Button variant="outline" onClick={onCancel}>Cancel</Button><Button onClick={onConfirm}>{confirmLabel}</Button></div></motion.div></motion.div>}</AnimatePresence>;
}

export function Drawer({ open, title, description, children, onClose }: { open: boolean; title: string; description?: string; children?: ReactNode; onClose: () => void }) {
  const reducedMotion = useReducedMotion();
  const transition = reducedMotion ? { duration: 0 } : undefined;
  return <AnimatePresence>{open && <motion.div className="fixed inset-0 z-40 bg-black/70 backdrop-blur-sm" initial={reducedMotion ? false : { opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={transition} onMouseDown={(event) => event.target === event.currentTarget && onClose()}><motion.aside role="dialog" aria-modal="true" aria-labelledby="drawer-title" initial={reducedMotion ? false : { x: "100%" }} animate={{ x: 0 }} exit={reducedMotion ? { opacity: 0 } : { x: "100%" }} transition={reducedMotion ? { duration: 0 } : spring} className="absolute inset-y-0 right-0 flex w-full max-w-md flex-col border-l border-[#262626] bg-[#0a0a0a] shadow-2xl shadow-black/50"><div className="flex items-start justify-between border-b border-[#262626] p-6"><div><h2 id="drawer-title" className="text-base font-semibold">{title}</h2>{description && <p className="mt-1 text-xs text-[#737373]">{description}</p>}</div><button aria-label="Close drawer" onClick={onClose} className="rounded-md p-1.5 text-[#737373] hover:bg-[#171717] hover:text-white"><X size={16} /></button></div><div className="flex-1 overflow-y-auto p-6">{children}</div></motion.aside></motion.div>}</AnimatePresence>;
}

export function Stepper({ steps, currentStep }: { steps: string[]; currentStep: number }) {
  const reducedMotion = useReducedMotion();
  const progress = steps.length <= 1 ? 1 : currentStep / (steps.length - 1);
  return <ol className="relative flex w-full items-start">{steps.map((step, index) => { const complete = index < currentStep; const active = index === currentStep; return <li key={step} className="relative flex flex-1 flex-col items-center text-center"><span className="absolute left-1/2 right-[-50%] top-3.5 h-px bg-[#262626] last:hidden" /><span className={cn("z-10 flex size-7 items-center justify-center rounded-full border bg-[#090909] text-[10px] font-medium", complete || active ? "border-[#FAFAFA] text-[#FAFAFA]" : "border-[#303030] text-[#737373]")}>{complete ? <Check size={13} /> : String(index + 1).padStart(2, "0")}</span><span className={cn("mt-2.5 text-[10px] sm:text-[11px]", active || complete ? "font-medium text-[#A3A3A3]" : "text-[#525252]")}>{step}</span></li>; })}<motion.div className="absolute left-0 top-3.5 z-5 h-px w-[calc(100%-2rem)] origin-left bg-[#FAFAFA]" initial={{ scaleX: 0 }} animate={{ scaleX: progress }} transition={reducedMotion ? { duration: 0 } : { type: "spring", stiffness: 100, damping: 22 }} /></ol>;
}

export function Toast({ title, description, onDismiss }: { title: string; description?: string; onDismiss?: () => void }) {
  const reducedMotion = useReducedMotion();
  return <motion.div role="status" initial={reducedMotion ? false : { opacity: 0, y: 14, scale: 0.98 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={reducedMotion ? { opacity: 0 } : { opacity: 0, y: 8 }} transition={reducedMotion ? { duration: 0 } : spring} className="flex max-w-sm items-start gap-3 rounded-lg border border-[#303030] bg-[#111] p-4 shadow-xl shadow-black/20"><span className="mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-full border border-[#262626] bg-[#171717] text-[#A3A3A3]"><Check size={14} /></span><div className="min-w-0 flex-1"><p className="text-xs font-medium">{title}</p>{description && <p className="mt-1 text-xs leading-5 text-[#737373]">{description}</p>}</div>{onDismiss && <button aria-label="Dismiss notification" onClick={onDismiss} className="text-[#737373] hover:text-white"><X size={15} /></button>}</motion.div>;
}

export function ScreenFrame({ children, className }: { children: ReactNode; className?: string }) {
  const reducedMotion = useReducedMotion();
  return <motion.div initial={reducedMotion ? false : { opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={reducedMotion ? { duration: 0 } : { duration: 0.42, ease: easeOut }} className={className}>{children}</motion.div>;
}

export function LoadingMark({ label = "Loading workspace" }: { label?: string }) {
  return <div role="status" aria-live="polite" className="flex items-center gap-2 text-xs text-[#737373]"><span className="size-1.5 animate-pulse rounded-full bg-[#A3A3A3]" /><span>{label}</span><span className="sr-only">Please wait</span></div>;
}

export function SuccessMark() {
  return <CheckCircle2 aria-hidden="true" size={14} className="text-[#A3A3A3]" />;
}

export function MotionList({ children, className }: { children: ReactNode; className?: string }) {
  const reducedMotion = useReducedMotion();
  return <motion.div className={className} initial="hidden" animate="visible" variants={{ hidden: {}, visible: { transition: reducedMotion ? { staggerChildren: 0 } : { staggerChildren: 0.07 } } }}>{children}</motion.div>;
}

export function RevealItem({ children, className }: { children: ReactNode; className?: string }) {
  const reducedMotion = useReducedMotion();
  return <motion.div className={className} variants={{ hidden: reducedMotion ? {} : { opacity: 0, y: 10 }, visible: { opacity: 1, y: 0, transition: reducedMotion ? { duration: 0 } : { duration: 0.45, ease: easeOut } } }}>{children}</motion.div>;
}

export function AnimatedProgress({ value, label }: { value: number; label: string }) {
  const reducedMotion = useReducedMotion();
  return <div><div className="mb-2 flex justify-between text-[11px]"><span className="text-[#A3A3A3]">{label}</span><span className="font-mono-numbers text-[#737373]">{value}%</span></div><div className="h-1.5 overflow-hidden rounded-full bg-[#262626]"><motion.div initial={{ scaleX: 0 }} whileInView={{ scaleX: value / 100 }} viewport={{ once: true }} transition={reducedMotion ? { duration: 0 } : { duration: 1, ease: easeOut }} style={{ transformOrigin: "left" }} className="h-full rounded-full bg-[#A3A3A3]" /></div></div>;
}
