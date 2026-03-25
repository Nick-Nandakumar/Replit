import { useState, useRef, useCallback } from "react";
import { motion, AnimatePresence } from "framer-motion";
import * as XLSX from "xlsx";
import {
  Upload, FileSpreadsheet, AlertCircle, CheckCircle2,
  ChevronRight, ChevronLeft, Loader2, Trash2, SkipForward,
  RefreshCw, Copy, ArrowRight, Sparkles, Brain,
  Phone, Mail, Linkedin, Calendar, CheckSquare, Square,
  ChevronDown, ChevronUp,
} from "lucide-react";
import { Button, Modal, Select } from "@/components/ui";
import { useQueryClient } from "@tanstack/react-query";
import { useToast } from "@/hooks/use-toast";
import { API_BASE } from "@/lib/api";

/* ─── Types ──────────────────────────────────────────────── */
type Phase =
  | "upload" | "mapping" | "preview"
  | "ai-parsing" | "ai-preview"
  | "duplicates" | "saving" | "results";

type DuplicateAction = "skip" | "overwrite" | "keepBoth";

interface ParsedRow {
  _rowId: number;
  name: string; company: string; email: string;
  phone: string; linkedinUrl: string; notes: string;
  [key: string]: string | number;
}

interface AIActivity {
  _activityId: number;
  type: string;
  direction: string;
  notes: string;
  outcome: string | null;
  date: string | null;
  time: string | null;
  approved: boolean;
}

interface AIProspectGroup {
  _groupId: number;
  rowIndices: number[];
  prospect: {
    name: string; company: string; email: string;
    phone: string; linkedinUrl: string; notes: string; pitchNotes: string;
  };
  activities: AIActivity[];
}

interface DuplicateMatch {
  index: number;
  incoming: { name: string; company?: string | null; email?: string | null; phone?: string | null; linkedinUrl?: string | null };
  existing: { id: number; name: string; company: string | null; email: string | null; phone: string | null; linkedinUrl: string | null };
  matchField: "email" | "linkedinUrl";
  action: DuplicateAction;
}

interface ImportResult {
  created: number;
  skipped: number;
  overwritten: number;
  activitiesCreated?: number;
  failed: Array<{ index: number; name: string; reason: string }>;
}

/* ─── System fields ──────────────────────────────────────── */
const SYSTEM_FIELDS = [
  { key: "name",        label: "Name",        required: true },
  { key: "company",     label: "Company" },
  { key: "email",       label: "Email" },
  { key: "phone",       label: "Phone" },
  { key: "linkedinUrl", label: "LinkedIn URL" },
  { key: "notes",       label: "Notes" },
] as const;

const ALIASES: Record<string, string> = {
  name: "name", "full name": "name", fullname: "name",
  company: "company", org: "company", organization: "company", employer: "company",
  email: "email", "email address": "email", "e-mail": "email",
  phone: "phone", "phone number": "phone", mobile: "phone", tel: "phone",
  linkedin: "linkedinUrl", "linkedin url": "linkedinUrl", "linkedin profile": "linkedinUrl", linkedinurl: "linkedinUrl",
  notes: "notes", note: "notes", comments: "notes", description: "notes",
};

function suggestField(col: string): string {
  return ALIASES[col.toLowerCase().replace(/[_\-]/g, " ").trim()] ?? "";
}

const ACTIVITY_TYPE_COLORS: Record<string, string> = {
  CALL: "bg-blue-100 text-blue-700", EMAIL: "bg-violet-100 text-violet-700",
  LINKEDIN: "bg-sky-100 text-sky-700", MEETING: "bg-amber-100 text-amber-700",
  OTHER: "bg-slate-100 text-slate-600",
};

/* ─── File parser ────────────────────────────────────────── */
function parseFile(file: File): Promise<{ headers: string[]; rawRows: Record<string, string>[] }> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = (e) => {
      try {
        const data = new Uint8Array(e.target!.result as ArrayBuffer);
        const wb = XLSX.read(data, { type: "array" });
        const sheet = wb.Sheets[wb.SheetNames[0]];
        const jsonRows: Record<string, string>[] = XLSX.utils.sheet_to_json(sheet, { raw: false, defval: "" });
        if (!jsonRows.length) throw new Error("File appears to be empty");
        resolve({ headers: Object.keys(jsonRows[0]), rawRows: jsonRows });
      } catch (err: any) { reject(new Error(err?.message ?? "Failed to parse file")); }
    };
    reader.onerror = () => reject(new Error("Failed to read file"));
    reader.readAsArrayBuffer(file);
  });
}

function applyMapping(rawRows: Record<string, string>[], mapping: Record<string, string>): ParsedRow[] {
  return rawRows.map((raw, i) => {
    const row: ParsedRow = { _rowId: i, name: "", company: "", email: "", phone: "", linkedinUrl: "", notes: "" };
    for (const [col, field] of Object.entries(mapping)) {
      if (field && field in row) (row as any)[field] = String(raw[col] ?? "").trim();
    }
    return row;
  });
}

/* ─── Small UI bits ──────────────────────────────────────── */
function EditableCell({ value, onChange, placeholder, invalid }: {
  value: string; onChange: (v: string) => void; placeholder?: string; invalid?: boolean;
}) {
  return (
    <input value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder}
      className={`w-full text-xs px-2 py-1.5 rounded border bg-white focus:outline-none focus:ring-1 focus:ring-primary/50 transition-colors ${invalid ? "border-red-400 bg-red-50" : "border-slate-200"}`}
    />
  );
}

function ToggleAI({ value, onChange }: { value: boolean; onChange: (v: boolean) => void }) {
  return (
    <button
      onClick={() => onChange(!value)}
      className={`flex items-center gap-2 px-3.5 py-2 rounded-xl text-sm font-semibold border transition-all ${
        value ? "bg-violet-50 border-violet-300 text-violet-800" : "bg-slate-50 border-slate-200 text-slate-600 hover:border-slate-300"
      }`}
    >
      <Brain className={`w-4 h-4 ${value ? "text-violet-600" : "text-slate-400"}`} />
      AI Smart Import
      <span className={`ml-1 text-xs px-2 py-0.5 rounded-full font-bold ${value ? "bg-violet-600 text-white" : "bg-slate-200 text-slate-500"}`}>
        {value ? "ON" : "OFF"}
      </span>
    </button>
  );
}

/* ─── AI Prospect Group Card ─────────────────────────────── */
function AIGroupCard({
  group, index, total,
  onChange, onRemove,
}: {
  group: AIProspectGroup;
  index: number;
  total: number;
  onChange: (updated: AIProspectGroup) => void;
  onRemove: () => void;
}) {
  const [expanded, setExpanded] = useState(true);

  const setProspect = (field: string, value: string) => {
    onChange({ ...group, prospect: { ...group.prospect, [field]: value } });
  };

  const toggleActivity = (actId: number) => {
    onChange({
      ...group,
      activities: group.activities.map((a) =>
        a._activityId === actId ? { ...a, approved: !a.approved } : a
      ),
    });
  };

  const setActivityField = (actId: number, field: string, value: string) => {
    onChange({
      ...group,
      activities: group.activities.map((a) =>
        a._activityId === actId ? { ...a, [field]: value } : a
      ),
    });
  };

  const { prospect, activities } = group;
  const hasName = prospect.name.trim().length > 0;
  const approvedCount = activities.filter((a) => a.approved).length;

  return (
    <div className={`border rounded-xl overflow-hidden transition-colors ${hasName ? "border-slate-200" : "border-red-300"}`}>
      {/* Card header */}
      <div className={`flex items-center gap-2 px-4 py-2.5 ${hasName ? "bg-slate-50" : "bg-red-50"}`}>
        <span className="text-xs font-bold text-slate-400">#{index + 1}</span>
        <span className="font-semibold text-sm text-slate-900 flex-1 truncate">
          {prospect.name || <span className="text-red-500 italic font-normal">Name required</span>}
          {prospect.company && <span className="text-slate-400 font-normal ml-2">· {prospect.company}</span>}
        </span>
        {group.rowIndices.length > 0 && (
          <span className="text-xs bg-slate-200 text-slate-500 px-2 py-0.5 rounded-full shrink-0">
            {group.rowIndices.length === 1 ? `row ${group.rowIndices[0] + 1}` : `rows ${group.rowIndices.map((r) => r + 1).join(", ")}`}
          </span>
        )}
        {activities.length > 0 && (
          <span className={`text-xs px-2 py-0.5 rounded-full shrink-0 font-medium ${approvedCount > 0 ? "bg-emerald-100 text-emerald-700" : "bg-slate-100 text-slate-500"}`}>
            {approvedCount}/{activities.length} activit{activities.length !== 1 ? "ies" : "y"}
          </span>
        )}
        <button onClick={() => setExpanded((v) => !v)} className="p-1 text-slate-400 hover:text-slate-600">
          {expanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
        </button>
        <button onClick={onRemove} className="p-1 text-slate-300 hover:text-red-500 transition-colors">
          <Trash2 className="w-3.5 h-3.5" />
        </button>
      </div>

      {expanded && (
        <div className="p-4 space-y-3">
          {/* Prospect fields */}
          <div className="grid grid-cols-2 gap-2">
            {[
              { key: "name",        label: "Name *",      required: true },
              { key: "company",     label: "Company" },
              { key: "email",       label: "Email" },
              { key: "phone",       label: "Phone" },
              { key: "linkedinUrl", label: "LinkedIn URL" },
            ].map(({ key, label, required }) => (
              <div key={key} className={key === "linkedinUrl" ? "col-span-2" : ""}>
                <label className="text-xs text-slate-500 font-medium mb-0.5 block">{label}</label>
                <EditableCell
                  value={(prospect as any)[key] ?? ""}
                  onChange={(v) => setProspect(key, v)}
                  placeholder={required ? "Required" : label}
                  invalid={required && !(prospect as any)[key]?.trim()}
                />
              </div>
            ))}
          </div>

          {/* Notes fields — collapsible if both empty */}
          {(prospect.notes || prospect.pitchNotes || true) && (
            <div className="grid grid-cols-1 gap-2">
              {[
                { key: "notes",      label: "General Notes" },
                { key: "pitchNotes", label: "Pitch Notes" },
              ].map(({ key, label }) => (
                <div key={key}>
                  <label className="text-xs text-slate-500 font-medium mb-0.5 block">{label}</label>
                  <textarea
                    value={(prospect as any)[key] ?? ""}
                    onChange={(e) => setProspect(key, e.target.value)}
                    placeholder={`${label}…`}
                    rows={2}
                    className="w-full text-xs px-2 py-1.5 rounded border border-slate-200 bg-white focus:outline-none focus:ring-1 focus:ring-primary/50 resize-none"
                  />
                </div>
              ))}
            </div>
          )}

          {/* Activities */}
          {activities.length > 0 && (
            <div>
              <div className="flex items-center justify-between mb-2">
                <span className="text-xs font-bold text-slate-500 uppercase tracking-wider">
                  Detected Activities
                </span>
                <div className="flex gap-2">
                  <button onClick={() => onChange({ ...group, activities: group.activities.map((a) => ({ ...a, approved: true })) })}
                    className="text-xs text-emerald-600 hover:underline">Select all</button>
                  <span className="text-slate-300">·</span>
                  <button onClick={() => onChange({ ...group, activities: group.activities.map((a) => ({ ...a, approved: false })) })}
                    className="text-xs text-slate-500 hover:underline">None</button>
                </div>
              </div>
              <div className="space-y-1.5">
                {activities.map((act) => (
                  <div
                    key={act._activityId}
                    onClick={() => toggleActivity(act._activityId)}
                    className={`flex items-start gap-2.5 p-2.5 rounded-lg border cursor-pointer transition-all ${
                      act.approved
                        ? "bg-emerald-50 border-emerald-200"
                        : "bg-slate-50 border-slate-100 opacity-60"
                    }`}
                  >
                    <div className="mt-0.5 shrink-0">
                      {act.approved
                        ? <CheckSquare className="w-4 h-4 text-emerald-600" />
                        : <Square className="w-4 h-4 text-slate-300" />}
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className={`text-xs font-bold px-1.5 py-0.5 rounded ${ACTIVITY_TYPE_COLORS[act.type] ?? ACTIVITY_TYPE_COLORS.OTHER}`}>
                          {act.type}
                        </span>
                        <span className="text-xs text-slate-400">{act.direction}</span>
                        {act.outcome && (
                          <span className="text-xs text-slate-500 bg-slate-100 px-1.5 py-0.5 rounded">{act.outcome.replace("_", " ")}</span>
                        )}
                        {act.date && (
                          <span className="text-xs text-slate-400 flex items-center gap-1">
                            <Calendar className="w-3 h-3" />{act.date}
                          </span>
                        )}
                      </div>
                      {act.notes && <p className="text-xs text-slate-600 mt-1 line-clamp-2">{act.notes}</p>}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

/* ─── Main Modal ─────────────────────────────────────────── */
interface Props { isOpen: boolean; onClose: () => void; }

export function BulkImportModal({ isOpen, onClose }: Props) {
  const queryClient = useQueryClient();
  const { toast }   = useToast();
  const fileInputRef = useRef<HTMLInputElement>(null);

  /* ── shared state ── */
  const [phase, setPhase]           = useState<Phase>("upload");
  const [isDragging, setIsDragging] = useState(false);
  const [fileName, setFileName]     = useState("");
  const [rawRows, setRawRows]       = useState<Record<string, string>[]>([]);
  const [parseError, setParseError] = useState<string | null>(null);
  const [useAI, setUseAI]           = useState(true);
  const [savingMessage, setSavingMessage] = useState("Checking for duplicates…");

  /* ── manual-mode state ── */
  const [headers, setHeaders]   = useState<string[]>([]);
  const [mapping, setMapping]   = useState<Record<string, string>>({});
  const [rows, setRows]         = useState<ParsedRow[]>([]);

  /* ── AI-mode state ── */
  const [aiGroups, setAiGroups]       = useState<AIProspectGroup[]>([]);
  const [aiParseError, setAiParseError] = useState<string | null>(null);
  const [aiProgress, setAiProgress]   = useState<{ completed: number; total: number; rowsDone: number; rowsTotal: number } | null>(null);

  /* ── duplicate + result state ── */
  const [duplicates, setDuplicates]     = useState<DuplicateMatch[]>([]);
  const [globalDupAction, setGlobalDupAction] = useState<DuplicateAction>("skip");
  const [result, setResult]             = useState<ImportResult | null>(null);

  /* ── which rows are being saved (for duplicate resolution) ── */
  const [pendingRows, setPendingRows] = useState<any[]>([]);

  const reset = useCallback(() => {
    setPhase("upload"); setIsDragging(false); setFileName(""); setRawRows([]);
    setParseError(null); setHeaders([]); setMapping({}); setRows([]);
    setAiGroups([]); setAiParseError(null); setAiProgress(null);
    setDuplicates([]); setGlobalDupAction("skip"); setResult(null); setPendingRows([]);
    setSavingMessage("Checking for duplicates…");
  }, []);

  const handleClose = () => { reset(); onClose(); };

  /* ─────────── FILE HANDLING ─────────────────────────────── */
  const handleFile = useCallback(async (file: File) => {
    setParseError(null);
    const ok = /\.(xlsx|xls|csv)$/i.test(file.name) ||
      ["application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
       "application/vnd.ms-excel", "text/csv"].includes(file.type);
    if (!ok) { setParseError("Please upload an Excel (.xlsx, .xls) or CSV file."); return; }

    try {
      const { headers: h, rawRows: r } = await parseFile(file);
      setFileName(file.name); setRawRows(r);

      if (useAI) {
        setPhase("ai-parsing");
        await runAIParse(r);
      } else {
        setHeaders(h);
        const init: Record<string, string> = {};
        h.forEach((col) => { init[col] = suggestField(col); });
        setMapping(init);
        setPhase("mapping");
      }
    } catch (err: any) {
      setParseError(err?.message ?? "Failed to parse file");
    }
  }, [useAI]);

  const onDrop = (e: React.DragEvent) => {
    e.preventDefault(); setIsDragging(false);
    const f = e.dataTransfer.files[0]; if (f) handleFile(f);
  };

  /* ─────────── AI PARSING (SSE streaming) ────────────────── */
  const runAIParse = async (rows: Record<string, string>[]) => {
    setAiParseError(null);
    setAiGroups([]);
    const totalBatches = Math.ceil(rows.length / 25);
    setAiProgress({ completed: 0, total: totalBatches, rowsDone: 0, rowsTotal: rows.length });

    let actId       = 0;
    let groupIdx    = 0;
    const accumulated: AIProspectGroup[] = [];

    const enrichBatch = (rawGroups: any[]): AIProspectGroup[] =>
      rawGroups.map((g) => ({
        _groupId: groupIdx++,
        rowIndices: g.rowIndices ?? [],
        prospect: {
          name:        g.prospect?.name        ?? "",
          company:     g.prospect?.company     ?? "",
          email:       g.prospect?.email       ?? "",
          phone:       g.prospect?.phone       ?? "",
          linkedinUrl: g.prospect?.linkedinUrl ?? "",
          notes:       g.prospect?.notes       ?? "",
          pitchNotes:  g.prospect?.pitchNotes  ?? "",
        },
        activities: (g.activities ?? []).map((a: any) => ({
          _activityId: actId++,
          type:      a.type      ?? "OTHER",
          direction: a.direction ?? "OUTBOUND",
          notes:     a.notes     ?? "",
          outcome:   a.outcome   ?? null,
          date:      a.date      ?? null,
          time:      a.time      ?? null,
          approved:  true,
        })),
      }));

    try {
      const response = await fetch(`${API_BASE}/prospects/bulk-import/ai-parse`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ rows }),
      });

      if (!response.ok) {
        const body = await response.json().catch(() => ({}));
        throw new Error(body?.error ?? "AI parsing failed");
      }

      const reader  = response.body!.getReader();
      const decoder = new TextDecoder();
      let buffer    = "";

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split("\n");
        buffer = lines.pop() ?? "";

        for (const line of lines) {
          if (!line.startsWith("data: ")) continue;
          const json = line.slice(6).trim();
          if (!json) continue;

          let event: any;
          try { event = JSON.parse(json); } catch { continue; }

          if (event.type === "progress") {
            setAiProgress({
              completed: event.completed,
              total:     event.total,
              rowsDone:  event.rowsDone,
              rowsTotal: event.rowsTotal,
            });
            const newGroups = enrichBatch(event.groups ?? []);
            accumulated.push(...newGroups);
            setAiGroups([...accumulated]);

          } else if (event.type === "error") {
            throw new Error(event.error ?? "AI parsing failed");
          }
          // "done" event: just let the outer loop finish
        }
      }

      setPhase("ai-preview");
    } catch (err: any) {
      setAiParseError(err?.message ?? "AI parsing failed");
      setPhase("ai-parsing");
    }
  };

  /* ─────────── MANUAL MAPPING + PREVIEW ───────────────────── */
  const handleApplyMapping = () => {
    setRows(applyMapping(rawRows, mapping));
    setPhase("preview");
  };
  const nameIsMapped = Object.values(mapping).includes("name");

  const updateRow = (rowId: number, field: string, value: string) =>
    setRows((prev) => prev.map((r) => r._rowId === rowId ? { ...r, [field]: value } : r));

  const removeRow = (rowId: number) =>
    setRows((prev) => prev.filter((r) => r._rowId !== rowId));

  const validRows   = rows.filter((r) => r.name.trim().length > 0);
  const invalidRows = rows.filter((r) => !r.name.trim());

  /* ─────────── DUPLICATE CHECK ────────────────────────────── */
  const runDuplicateCheck = async (rowsToCheck: any[]) => {
    setSavingMessage("Checking for duplicates…");
    setPhase("saving");
    try {
      const res = await fetch(`${API_BASE}/prospects/bulk-import/check`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ rows: rowsToCheck }),
      });
      if (!res.ok) throw new Error("Duplicate check failed");
      const { duplicates: found } = await res.json();
      setPendingRows(rowsToCheck);
      if (found.length === 0) {
        await runSave(rowsToCheck, []);
      } else {
        setDuplicates(found.map((d: any) => ({ ...d, action: "skip" as DuplicateAction })));
        setPhase("duplicates");
      }
    } catch (err: any) {
      toast({ title: "Check failed", description: err.message, variant: "destructive" });
      setPhase(useAI ? "ai-preview" : "preview");
    }
  };

  /* From manual preview */
  const handleManualCheck = () => runDuplicateCheck(validRows);

  /* From AI preview */
  const handleAICheck = () => {
    const valid = aiGroups.filter((g) => g.prospect.name.trim());
    const rowsToCheck = valid.map((g) => ({
      name:        g.prospect.name,
      company:     g.prospect.company     || null,
      email:       g.prospect.email       || null,
      phone:       g.prospect.phone       || null,
      linkedinUrl: g.prospect.linkedinUrl || null,
      notes:       g.prospect.notes       || null,
      pitchNotes:  g.prospect.pitchNotes  || null,
      activities:  g.activities.filter((a) => a.approved).map((a) => ({
        type: a.type, direction: a.direction, notes: a.notes || null,
        outcome: a.outcome || null, date: a.date || null, time: a.time || null,
      })),
    }));
    runDuplicateCheck(rowsToCheck);
  };

  /* ─────────── SAVE ───────────────────────────────────────── */
  const runSave = async (rowsToSave: any[], resolvedDups: DuplicateMatch[]) => {
    setSavingMessage("Saving prospects…");
    setPhase("saving");
    const dupMap = new Map(resolvedDups.map((d) => [d.index, d]));

    const payload = rowsToSave.map((row, i) => {
      const dup = dupMap.get(i);
      const base = {
        name:        row.name,
        company:     row.company     || null,
        email:       row.email       || null,
        phone:       row.phone       || null,
        linkedinUrl: row.linkedinUrl || null,
        notes:       row.notes       || null,
        pitchNotes:  row.pitchNotes  || null,
        activities:  row.activities  ?? [],
      };
      if (dup) return { ...base, action: dup.action, existingId: dup.existing.id };
      return { ...base, action: "create" as const };
    });

    try {
      const res = await fetch(`${API_BASE}/prospects/bulk-import`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ rows: payload }),
      });
      if (!res.ok) throw new Error("Import failed");
      const data = await res.json();
      setResult(data);
      setPhase("results");
      queryClient.invalidateQueries({ queryKey: ["/api/prospects"] });
      queryClient.invalidateQueries({ queryKey: ["/api/dashboard/stats"] });
    } catch (err: any) {
      toast({ title: "Import failed", description: err.message, variant: "destructive" });
      setPhase(resolvedDups.length > 0 ? "duplicates" : useAI ? "ai-preview" : "preview");
    }
  };

  const handleDuplicateConfirm = () => runSave(pendingRows, duplicates);

  const updateDupAction  = (index: number, action: DuplicateAction) =>
    setDuplicates((prev) => prev.map((d) => d.index === index ? { ...d, action } : d));
  const applyGlobalDupAction = (action: DuplicateAction) => {
    setGlobalDupAction(action);
    setDuplicates((prev) => prev.map((d) => ({ ...d, action })));
  };

  /* ─────────── AI GROUP UPDATES ───────────────────────────── */
  const updateGroup = (groupId: number, updated: AIProspectGroup) =>
    setAiGroups((prev) => prev.map((g) => g._groupId === groupId ? updated : g));

  const removeGroup = (groupId: number) =>
    setAiGroups((prev) => prev.filter((g) => g._groupId !== groupId));

  const validAIGroups   = aiGroups.filter((g) => g.prospect.name.trim());
  const invalidAIGroups = aiGroups.filter((g) => !g.prospect.name.trim());
  const totalAIActivities = aiGroups.reduce((s, g) => s + g.activities.filter((a) => a.approved).length, 0);

  /* ═══════════════════════ RENDER ════════════════════════════ */
  return (
    <Modal isOpen={isOpen} onClose={handleClose} title="Bulk Import Prospects" size="lg">
      <AnimatePresence mode="wait">

        {/* ── UPLOAD ── */}
        {phase === "upload" && (
          <motion.div key="upload" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }} transition={{ duration: 0.15 }} className="space-y-4">

            {/* AI Toggle */}
            <div className="flex items-center justify-between p-3 bg-slate-50 rounded-xl border">
              <div className="text-sm text-slate-600">
                <span className="font-medium">Import mode</span>
                {useAI
                  ? <span className="text-xs text-slate-500 ml-2">AI reads any file format, maps fields automatically, and detects activities</span>
                  : <span className="text-xs text-slate-500 ml-2">Manually map columns to fields</span>}
              </div>
              <ToggleAI value={useAI} onChange={setUseAI} />
            </div>

            <div
              className={`relative border-2 border-dashed rounded-2xl p-10 text-center cursor-pointer transition-all duration-200 ${
                isDragging ? "border-primary bg-primary/5 scale-[1.01]" : "border-slate-200 hover:border-primary/50 hover:bg-slate-50"
              }`}
              onDragOver={(e) => { e.preventDefault(); setIsDragging(true); }}
              onDragLeave={() => setIsDragging(false)}
              onDrop={onDrop}
              onClick={() => fileInputRef.current?.click()}
            >
              <input ref={fileInputRef} type="file" accept=".xlsx,.xls,.csv" className="hidden"
                onChange={(e) => { const f = e.target.files?.[0]; if (f) handleFile(f); }} />
              <div className="flex flex-col items-center gap-3">
                <div className={`p-4 rounded-2xl transition-colors ${isDragging ? "bg-primary/10" : "bg-slate-100"}`}>
                  {useAI
                    ? <Brain className={`w-8 h-8 ${isDragging ? "text-primary" : "text-violet-500"}`} />
                    : <FileSpreadsheet className={`w-8 h-8 ${isDragging ? "text-primary" : "text-slate-400"}`} />}
                </div>
                <div>
                  <p className="font-semibold text-slate-800">Drop your file here</p>
                  <p className="text-sm text-muted-foreground mt-0.5">or click to browse</p>
                </div>
                <div className="flex gap-2 mt-1">
                  {[".xlsx", ".xls", ".csv"].map((ext) => (
                    <span key={ext} className="text-xs bg-slate-100 text-slate-600 px-2.5 py-1 rounded-full font-mono">{ext}</span>
                  ))}
                </div>
              </div>
            </div>

            {parseError && (
              <div className="flex items-center gap-2 p-3 bg-red-50 border border-red-200 rounded-xl text-sm text-red-700">
                <AlertCircle className="w-4 h-4 shrink-0" />{parseError}
              </div>
            )}

            <p className="text-xs text-center text-muted-foreground">
              {useAI
                ? "AI Smart Import understands any column layout — even mixed prospect + activity data."
                : "Your file should have column headers in the first row."}
            </p>
          </motion.div>
        )}

        {/* ── AI PARSING (loading) ── */}
        {phase === "ai-parsing" && (
          <motion.div key="ai-parsing" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }} transition={{ duration: 0.15 }}
            className="py-8 flex flex-col items-center gap-5 w-full">

            {!aiParseError && (
              <>
                <div className="relative">
                  <Loader2 className="w-10 h-10 text-primary animate-spin" />
                  <Sparkles className="w-4 h-4 text-violet-500 absolute -top-1 -right-1 animate-pulse" />
                </div>

                <div className="text-center space-y-0.5">
                  <p className="text-sm font-semibold text-slate-700">AI is reading your file…</p>
                  <p className="text-xs text-muted-foreground">
                    {aiProgress && aiProgress.completed > 0
                      ? `${aiProgress.completed} of ${aiProgress.total} batch${aiProgress.total !== 1 ? "es" : ""} complete`
                      : "Identifying prospects, mapping fields, detecting activities"}
                  </p>
                  <p className="text-xs text-muted-foreground font-mono">{fileName}</p>
                </div>

                {/* Progress bar */}
                {aiProgress && (
                  <div className="w-full space-y-1.5">
                    <div className="w-full bg-slate-100 rounded-full h-2 overflow-hidden">
                      <div
                        className="bg-primary h-2 rounded-full transition-all duration-500 ease-out"
                        style={{
                          width: aiProgress.rowsTotal > 0
                            ? `${Math.max(4, (aiProgress.rowsDone / aiProgress.rowsTotal) * 100)}%`
                            : "4%",
                        }}
                      />
                    </div>
                    <div className="flex justify-between text-xs text-muted-foreground">
                      <span>
                        {aiProgress.rowsDone > 0
                          ? `${aiProgress.rowsDone} / ${aiProgress.rowsTotal} rows processed`
                          : "Starting…"}
                      </span>
                      {aiProgress.rowsDone > 0 && aiGroups.length > 0 && (
                        <span className="text-emerald-600 font-medium">
                          {aiGroups.filter((g) => g.prospect.name.trim()).length} prospect{aiGroups.filter((g) => g.prospect.name.trim()).length !== 1 ? "s" : ""} found
                        </span>
                      )}
                    </div>
                  </div>
                )}
              </>
            )}

            {aiParseError && (
              <div className="w-full space-y-3">
                <div className="flex items-start gap-2 p-3 bg-red-50 border border-red-200 rounded-xl text-sm text-red-700">
                  <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
                  <div>
                    <p className="font-semibold">AI parsing failed</p>
                    <p>{aiParseError}</p>
                  </div>
                </div>
                <div className="flex gap-2 justify-center">
                  <Button variant="outline" onClick={() => { setAiParseError(null); setPhase("upload"); }}>Back</Button>
                  <Button onClick={() => { setAiParseError(null); runAIParse(rawRows); }}>
                    <Sparkles className="w-4 h-4 mr-1.5" /> Retry
                  </Button>
                </div>
              </div>
            )}
          </motion.div>
        )}

        {/* ── AI PREVIEW ── */}
        {phase === "ai-preview" && (
          <motion.div key="ai-preview" initial={{ opacity: 0, x: 12 }} animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: -12 }} transition={{ duration: 0.15 }} className="space-y-3">

            {/* Summary bar */}
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-sm">
                <Brain className="w-4 h-4 text-violet-600" />
                <span className="font-semibold text-slate-800">{validAIGroups.length} prospect{validAIGroups.length !== 1 ? "s" : ""} detected</span>
                {totalAIActivities > 0 && (
                  <span className="text-muted-foreground">· {totalAIActivities} activit{totalAIActivities !== 1 ? "ies" : "y"} approved</span>
                )}
                {invalidAIGroups.length > 0 && (
                  <span className="text-amber-600">· {invalidAIGroups.length} missing name</span>
                )}
              </div>
              <Button variant="ghost" onClick={() => { setAiParseError(null); runAIParse(rawRows); }}
                className="gap-1.5 h-7 text-xs px-2.5">
                <Sparkles className="w-3 h-3" /> Re-parse
              </Button>
            </div>

            {/* Group cards */}
            <div className="space-y-3 max-h-[52vh] overflow-y-auto pr-1">
              {aiGroups.map((group, i) => (
                <AIGroupCard
                  key={group._groupId}
                  group={group}
                  index={i}
                  total={aiGroups.length}
                  onChange={(updated) => updateGroup(group._groupId, updated)}
                  onRemove={() => removeGroup(group._groupId)}
                />
              ))}
              {aiGroups.length === 0 && (
                <div className="text-center py-8 text-sm text-muted-foreground">
                  No prospects detected. Try re-parsing or switch to manual import.
                </div>
              )}
            </div>

            <div className="flex justify-between items-center pt-2 border-t">
              <Button variant="ghost" onClick={() => setPhase("upload")} className="gap-1.5">
                <ChevronLeft className="w-4 h-4" /> Back
              </Button>
              <Button onClick={handleAICheck} disabled={validAIGroups.length === 0} className="gap-1.5">
                Check & Import {validAIGroups.length} prospect{validAIGroups.length !== 1 ? "s" : ""}
                <ChevronRight className="w-4 h-4" />
              </Button>
            </div>
          </motion.div>
        )}

        {/* ── MAPPING (manual) ── */}
        {phase === "mapping" && (
          <motion.div key="mapping" initial={{ opacity: 0, x: 12 }} animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: -12 }} transition={{ duration: 0.15 }} className="space-y-4">

            <div className="flex items-center gap-2 p-3 bg-blue-50 border border-blue-200 rounded-xl text-sm text-blue-700">
              <FileSpreadsheet className="w-4 h-4 shrink-0" />
              <span><strong>{fileName}</strong> — {rawRows.length} row{rawRows.length !== 1 ? "s" : ""} detected</span>
            </div>

            <div>
              <h3 className="text-sm font-bold text-slate-700 mb-3">Map columns to fields</h3>
              <div className="space-y-2">
                {SYSTEM_FIELDS.map(({ key, label, required }) => (
                  <div key={key} className="grid grid-cols-[120px_20px_1fr] items-center gap-2">
                    <div className="text-sm font-medium text-slate-700 text-right">
                      {label}{required && <span className="text-red-500 ml-0.5">*</span>}
                    </div>
                    <ArrowRight className="w-3.5 h-3.5 text-slate-300" />
                    <Select
                      value={Object.entries(mapping).find(([, v]) => v === key)?.[0] ?? ""}
                      onChange={(e) => {
                        const sel = e.target.value;
                        setMapping((prev) => {
                          const next = { ...prev };
                          Object.keys(next).forEach((c) => { if (next[c] === key) next[c] = ""; });
                          if (sel) next[sel] = key;
                          return next;
                        });
                      }}
                    >
                      <option value="">— not mapped —</option>
                      {headers.map((h) => <option key={h} value={h}>{h}</option>)}
                    </Select>
                  </div>
                ))}
              </div>
            </div>

            {!nameIsMapped && (
              <div className="flex items-center gap-2 p-3 bg-amber-50 border border-amber-200 rounded-xl text-sm text-amber-700">
                <AlertCircle className="w-4 h-4 shrink-0" />"Name" must be mapped — it's required for all records.
              </div>
            )}

            <div className="flex justify-between items-center pt-2 border-t">
              <Button variant="ghost" onClick={() => setPhase("upload")} className="gap-1.5">
                <ChevronLeft className="w-4 h-4" /> Back
              </Button>
              <Button onClick={handleApplyMapping} disabled={!nameIsMapped} className="gap-1.5">
                Preview {rawRows.length} rows <ChevronRight className="w-4 h-4" />
              </Button>
            </div>
          </motion.div>
        )}

        {/* ── PREVIEW (manual) ── */}
        {phase === "preview" && (
          <motion.div key="preview" initial={{ opacity: 0, x: 12 }} animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: -12 }} transition={{ duration: 0.15 }} className="space-y-3">

            <div className="flex items-center justify-between">
              <p className="text-sm text-slate-700">
                <span className="font-bold">{validRows.length}</span> valid
                {invalidRows.length > 0 && (
                  <span className="text-amber-600 ml-2">· <span className="font-bold">{invalidRows.length}</span> missing name (will be skipped)</span>
                )}
              </p>
              <span className="text-xs text-muted-foreground">{rows.length} total rows</span>
            </div>

            <div className="overflow-x-auto rounded-xl border border-slate-200 max-h-[45vh]">
              <table className="w-full text-xs">
                <thead className="bg-slate-50 sticky top-0 z-10">
                  <tr>
                    <th className="px-3 py-2 text-left font-semibold text-slate-600 w-6">#</th>
                    {SYSTEM_FIELDS.map(({ key, label }) => (
                      <th key={key} className="px-2 py-2 text-left font-semibold text-slate-600 min-w-[100px]">{label}</th>
                    ))}
                    <th className="px-2 py-2 w-8"></th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {rows.map((row, i) => {
                    const isInvalid = !row.name.trim();
                    return (
                      <tr key={row._rowId} className={isInvalid ? "bg-amber-50/60" : "hover:bg-slate-50/80"}>
                        <td className="px-3 py-1.5 text-slate-400">{i + 1}</td>
                        {SYSTEM_FIELDS.map(({ key }) => (
                          <td key={key} className="px-2 py-1.5">
                            <EditableCell
                              value={String(row[key] ?? "")}
                              onChange={(v) => updateRow(row._rowId, key, v)}
                              placeholder={key === "name" ? "Required" : ""}
                              invalid={key === "name" && isInvalid}
                            />
                          </td>
                        ))}
                        <td className="px-2 py-1.5">
                          <button onClick={() => removeRow(row._rowId)}
                            className="p-1 rounded hover:bg-red-50 text-slate-300 hover:text-red-500 transition-colors">
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <div className="flex justify-between items-center pt-2 border-t">
              <Button variant="ghost" onClick={() => setPhase("mapping")} className="gap-1.5">
                <ChevronLeft className="w-4 h-4" /> Back
              </Button>
              <Button onClick={handleManualCheck} disabled={validRows.length === 0} className="gap-1.5">
                Check & Import {validRows.length} prospect{validRows.length !== 1 ? "s" : ""}
                <ChevronRight className="w-4 h-4" />
              </Button>
            </div>
          </motion.div>
        )}

        {/* ── SAVING / CHECKING ── */}
        {phase === "saving" && (
          <motion.div key="saving" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }} transition={{ duration: 0.15 }}
            className="py-12 flex flex-col items-center gap-4">
            <Loader2 className="w-10 h-10 text-primary animate-spin" />
            <p className="text-sm font-semibold text-slate-700">{savingMessage}</p>
          </motion.div>
        )}

        {/* ── DUPLICATES ── */}
        {phase === "duplicates" && (
          <motion.div key="duplicates" initial={{ opacity: 0, x: 12 }} animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: -12 }} transition={{ duration: 0.15 }} className="space-y-4">

            <div className="flex items-center gap-2 p-3 bg-amber-50 border border-amber-200 rounded-xl text-sm text-amber-800">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span><strong>{duplicates.length}</strong> row{duplicates.length !== 1 ? "s" : ""} match existing records. Choose what to do with each.</span>
            </div>

            <div className="flex items-center gap-3 p-3 bg-slate-50 rounded-xl border text-sm">
              <span className="text-slate-600 font-medium shrink-0">Apply to all:</span>
              <div className="flex gap-2 flex-wrap">
                {(["skip", "overwrite", "keepBoth"] as DuplicateAction[]).map((a) => (
                  <button key={a} onClick={() => applyGlobalDupAction(a)}
                    className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border transition-all ${
                      globalDupAction === a ? "bg-primary text-white border-primary" : "bg-white text-slate-600 border-slate-200 hover:border-primary/40"
                    }`}>
                    {a === "skip"      && <><SkipForward className="w-3 h-3" /> Skip</>}
                    {a === "overwrite" && <><RefreshCw   className="w-3 h-3" /> Overwrite</>}
                    {a === "keepBoth" && <><Copy        className="w-3 h-3" /> Keep Both</>}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-2 max-h-[38vh] overflow-y-auto pr-1">
              {duplicates.map((dup) => (
                <div key={dup.index} className="border rounded-xl overflow-hidden text-xs">
                  <div className="grid grid-cols-2 divide-x bg-slate-50">
                    {[
                      { label: "Incoming", data: dup.incoming },
                      { label: "Existing in CRM", data: dup.existing },
                    ].map(({ label, data }) => (
                      <div key={label} className="p-3">
                        <p className="font-bold text-xs text-slate-400 uppercase tracking-wider mb-1.5">{label}</p>
                        <p className="font-semibold text-slate-900">{(data as any).name}</p>
                        {(data as any).company && <p className="text-slate-500">{(data as any).company}</p>}
                        {(data as any).email && <p className={`mt-1 ${dup.matchField === "email" ? "text-amber-700 font-semibold" : "text-slate-500"}`}>{(data as any).email}</p>}
                        {(data as any).linkedinUrl && <p className={`mt-0.5 truncate ${dup.matchField === "linkedinUrl" ? "text-amber-700 font-semibold" : "text-slate-500"}`}>{(data as any).linkedinUrl}</p>}
                      </div>
                    ))}
                  </div>
                  <div className="flex items-center gap-1.5 px-3 py-2 border-t bg-white">
                    <span className="text-slate-500 mr-1">Action:</span>
                    {(["skip", "overwrite", "keepBoth"] as DuplicateAction[]).map((a) => (
                      <button key={a} onClick={() => updateDupAction(dup.index, a)}
                        className={`flex items-center gap-1 px-2.5 py-1 rounded-lg font-semibold border transition-all ${
                          dup.action === a ? "bg-primary text-white border-primary" : "bg-white text-slate-600 border-slate-200 hover:border-primary/40"
                        }`}>
                        {a === "skip"      && <><SkipForward className="w-3 h-3" /> Skip</>}
                        {a === "overwrite" && <><RefreshCw   className="w-3 h-3" /> Overwrite</>}
                        {a === "keepBoth" && <><Copy        className="w-3 h-3" /> Keep Both</>}
                      </button>
                    ))}
                  </div>
                </div>
              ))}
            </div>

            <div className="flex justify-between items-center pt-2 border-t">
              <Button variant="ghost" onClick={() => setPhase(useAI ? "ai-preview" : "preview")} className="gap-1.5">
                <ChevronLeft className="w-4 h-4" /> Back
              </Button>
              <Button onClick={handleDuplicateConfirm} className="gap-1.5">
                Confirm & Import <ChevronRight className="w-4 h-4" />
              </Button>
            </div>
          </motion.div>
        )}

        {/* ── RESULTS ── */}
        {phase === "results" && result && (
          <motion.div key="results" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }} transition={{ duration: 0.15 }} className="space-y-5">

            <div className="flex items-center gap-3 p-4 bg-emerald-50 border border-emerald-200 rounded-xl">
              <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
              <div>
                <p className="font-bold text-emerald-900">Import complete</p>
                <p className="text-sm text-emerald-700 mt-0.5">
                  {result.created} created
                  {result.overwritten > 0 && `, ${result.overwritten} overwritten`}
                  {result.skipped > 0    && `, ${result.skipped} skipped`}
                  {(result.activitiesCreated ?? 0) > 0 && `, ${result.activitiesCreated} activit${result.activitiesCreated === 1 ? "y" : "ies"} logged`}
                  {result.failed.length > 0 && `, ${result.failed.length} failed`}
                </p>
              </div>
            </div>

            <div className={`grid gap-3 ${(result.activitiesCreated ?? 0) > 0 ? "grid-cols-2 sm:grid-cols-5" : "grid-cols-2 sm:grid-cols-4"}`}>
              {[
                { label: "Created",     value: result.created,                 color: "text-emerald-700 bg-emerald-50 border-emerald-200" },
                { label: "Overwritten", value: result.overwritten,              color: "text-blue-700 bg-blue-50 border-blue-200" },
                { label: "Skipped",     value: result.skipped,                 color: "text-slate-600 bg-slate-50 border-slate-200" },
                { label: "Activities",  value: result.activitiesCreated ?? 0,  color: "text-violet-700 bg-violet-50 border-violet-200", hide: !((result.activitiesCreated ?? 0) > 0) },
                { label: "Failed",      value: result.failed.length,            color: "text-red-700 bg-red-50 border-red-200" },
              ].filter((s) => !s.hide).map(({ label, value, color }) => (
                <div key={label} className={`rounded-xl border p-3 text-center ${color}`}>
                  <p className="text-2xl font-bold">{value}</p>
                  <p className="text-xs font-medium mt-0.5">{label}</p>
                </div>
              ))}
            </div>

            {result.failed.length > 0 && (
              <div className="rounded-xl border border-red-200 bg-red-50 overflow-hidden">
                <p className="px-4 py-2.5 text-xs font-bold text-red-700 border-b border-red-200 uppercase tracking-wider">Failed rows</p>
                <div className="max-h-32 overflow-y-auto divide-y divide-red-100">
                  {result.failed.map((f) => (
                    <div key={f.index} className="px-4 py-2 flex items-center gap-2 text-xs">
                      <span className="text-red-400">Row {f.index + 1}</span>
                      <span className="font-medium text-red-800">{f.name || "(unnamed)"}</span>
                      <span className="text-red-500 ml-auto">{f.reason}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div className="flex justify-between pt-2 border-t">
              <Button variant="ghost" onClick={reset} className="gap-1.5">
                <Upload className="w-4 h-4" /> Import another file
              </Button>
              <Button onClick={handleClose}>Done</Button>
            </div>
          </motion.div>
        )}

      </AnimatePresence>
    </Modal>
  );
}
