import { useState, useEffect } from "react";
import { motion, AnimatePresence } from "framer-motion";
import {
  Loader2, Copy, CheckCheck, Sparkles, Mic,
  AlertCircle, Tag, ChevronRight, Clock,
} from "lucide-react";
import { Button, Modal } from "@/components/ui";
import { useToast } from "@/hooks/use-toast";
import { API_BASE } from "@/lib/api";

/* ─── Domain colour map ──────────────────────────────────── */
const DOMAIN_COLORS: Record<string, { bg: string; text: string; border: string }> = {
  "AI":                     { bg: "bg-violet-50",  text: "text-violet-700",  border: "border-violet-200" },
  "Analytics":              { bg: "bg-blue-50",    text: "text-blue-700",    border: "border-blue-200"   },
  "Cloud":                  { bg: "bg-sky-50",      text: "text-sky-700",     border: "border-sky-200"    },
  "Data Engineering":       { bg: "bg-indigo-50",  text: "text-indigo-700",  border: "border-indigo-200" },
  "IT Services":            { bg: "bg-teal-50",     text: "text-teal-700",    border: "border-teal-200"   },
  "Digital Transformation": { bg: "bg-amber-50",   text: "text-amber-700",   border: "border-amber-200"  },
  "Unknown":                { bg: "bg-slate-50",    text: "text-slate-600",   border: "border-slate-200"  },
};

function domainStyle(domain: string) {
  return DOMAIN_COLORS[domain] ?? DOMAIN_COLORS["Unknown"];
}

/* ─── Timestamp helper ───────────────────────────────────── */
function formatTimestamp(ts: string | Date): string {
  const d = new Date(ts);
  return d.toLocaleString(undefined, {
    month: "short", day: "numeric", year: "numeric",
    hour: "numeric", minute: "2-digit",
  });
}

/* ─── Copy button ────────────────────────────────────────── */
function CopyButton({ text }: { text: string }) {
  const [copied, setCopied] = useState(false);
  const handleCopy = async () => {
    await navigator.clipboard.writeText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };
  return (
    <button
      onClick={handleCopy}
      className="flex items-center gap-1.5 text-xs font-medium text-slate-500 hover:text-primary transition-colors px-2 py-1 rounded-lg hover:bg-primary/5"
    >
      {copied ? (
        <><CheckCheck className="w-3.5 h-3.5 text-emerald-500" /> Copied!</>
      ) : (
        <><Copy className="w-3.5 h-3.5" /> Copy script</>
      )}
    </button>
  );
}

/* ─── Types ──────────────────────────────────────────────── */
interface PitchResult {
  domain: string;
  talkingPoints: string[];
  pitchScript: string;
  generatedAt?: string | Date | null;
}

/* ─── Result display ─────────────────────────────────────── */
function PitchResultView({
  result,
  prospectName,
  isCached,
  hasNotes,
  onRegenerate,
  isRegenerating,
}: {
  result: PitchResult;
  prospectName: string;
  isCached: boolean;
  hasNotes: boolean;
  onRegenerate: () => void;
  isRegenerating: boolean;
}) {
  const ds = domainStyle(result.domain);
  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.2 }}
      className="space-y-4"
    >
      {/* Domain badge */}
      <div className="flex items-center gap-2 flex-wrap">
        <Tag className="w-3.5 h-3.5 text-slate-400 shrink-0" />
        <span className="text-xs text-slate-500 font-medium">Identified Domain</span>
        <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold border ${ds.bg} ${ds.text} ${ds.border}`}>
          {result.domain === "Unknown" ? "Could not determine domain" : result.domain}
        </span>
      </div>

      {/* Talking points */}
      <div>
        <h4 className="text-xs font-bold text-slate-500 uppercase tracking-wider mb-2">Key Talking Points</h4>
        <ul className="space-y-1.5">
          {result.talkingPoints.map((point, i) => (
            <li key={i} className="flex items-start gap-2 text-sm text-slate-700">
              <ChevronRight className="w-4 h-4 text-primary mt-0.5 shrink-0" />
              <span>{point}</span>
            </li>
          ))}
        </ul>
      </div>

      {/* Pitch script */}
      <div>
        <div className="flex items-center justify-between mb-2">
          <h4 className="text-xs font-bold text-slate-500 uppercase tracking-wider flex items-center gap-1.5">
            <Mic className="w-3.5 h-3.5" /> Call Script
          </h4>
          <CopyButton text={result.pitchScript} />
        </div>
        <div className="bg-gradient-to-b from-slate-50 to-white border border-slate-200 rounded-xl p-4 text-sm text-slate-800 leading-relaxed whitespace-pre-line font-[inherit] italic">
          {result.pitchScript}
        </div>
      </div>

      {/* Footer row: timestamp + regenerate */}
      <div className="flex items-center justify-between pt-3 border-t gap-3">
        <div className="space-y-0.5 min-w-0">
          {result.generatedAt ? (
            <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
              <Clock className="w-3 h-3 shrink-0" />
              <span>
                {isCached ? "Saved" : "Generated"} {formatTimestamp(result.generatedAt)}
              </span>
            </div>
          ) : (
            <p className="text-xs text-muted-foreground">
              {hasNotes ? "Based on your notes and company context." : "Based on company context only."}
            </p>
          )}
          <p className="text-xs text-muted-foreground">
            Personalized for <span className="font-medium">{prospectName}</span> · Powered by Nous AI
          </p>
        </div>
        <Button
          variant="outline"
          onClick={onRegenerate}
          disabled={isRegenerating}
          className="gap-1.5 text-xs h-8 px-3 shrink-0"
        >
          {isRegenerating
            ? <><Loader2 className="w-3 h-3 animate-spin" /> Generating…</>
            : <><Sparkles className="w-3 h-3" /> Regenerate</>
          }
        </Button>
      </div>
    </motion.div>
  );
}

/* ─── Main modal ─────────────────────────────────────────── */
interface Props {
  isOpen: boolean;
  onClose: () => void;
  prospectId: number;
  prospectName: string;
  hasNotes: boolean;
}

export function PitchScriptModal({ isOpen, onClose, prospectId, prospectName, hasNotes }: Props) {
  const { toast } = useToast();

  const [initialLoading, setInitialLoading] = useState(false);
  const [regenerating, setRegenerating]     = useState(false);
  const [result, setResult]                 = useState<PitchResult | null>(null);
  const [isCached, setIsCached]             = useState(false);
  const [error, setError]                   = useState<string | null>(null);

  /* On open: check for a cached version first */
  useEffect(() => {
    if (!isOpen) return;
    if (result) return;
    loadCached();
  }, [isOpen]);

  const loadCached = async () => {
    setInitialLoading(true);
    setError(null);
    try {
      const res = await fetch(`${API_BASE}/prospects/${prospectId}/generate-pitch`);
      if (!res.ok) throw new Error("Could not load saved pitch");
      const data = await res.json();
      if (data.cached) {
        setResult(data.cached);
        setIsCached(true);
        setInitialLoading(false);
      } else {
        setInitialLoading(false);
        await generate();
      }
    } catch {
      setInitialLoading(false);
      await generate();
    }
  };

  const generate = async () => {
    setRegenerating(true);
    setError(null);
    try {
      const res = await fetch(`${API_BASE}/prospects/${prospectId}/generate-pitch`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
      });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body?.error ?? "Failed to generate pitch");
      }
      const data = await res.json();
      setResult(data);
      setIsCached(false);
    } catch (err: any) {
      setError(err?.message ?? "Something went wrong. Please try again.");
      toast({ title: "Generation failed", description: err?.message, variant: "destructive" });
    } finally {
      setRegenerating(false);
    }
  };

  const handleClose = () => {
    onClose();
    setTimeout(() => {
      setResult(null);
      setIsCached(false);
      setError(null);
      setInitialLoading(false);
      setRegenerating(false);
    }, 300);
  };

  const loading = initialLoading || (regenerating && !result);

  return (
    <Modal isOpen={isOpen} onClose={handleClose} title="AI Pitch Script" size="md">
      <AnimatePresence mode="wait">

        {/* Initial load spinner */}
        {loading && (
          <motion.div
            key="loading"
            initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
            className="py-10 flex flex-col items-center gap-3"
          >
            <div className="relative">
              <Loader2 className="w-8 h-8 text-primary animate-spin" />
              <Sparkles className="w-3.5 h-3.5 text-violet-500 absolute -top-1 -right-1 animate-pulse" />
            </div>
            <p className="text-sm font-medium text-slate-600">Crafting your pitch for {prospectName}…</p>
            <p className="text-xs text-muted-foreground">Analyzing domain and talking points</p>
          </motion.div>
        )}

        {/* Error (no result at all) */}
        {!loading && error && !result && (
          <motion.div
            key="error"
            initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}
            className="space-y-4"
          >
            <div className="flex items-start gap-3 p-4 bg-red-50 border border-red-200 rounded-xl text-sm text-red-700">
              <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
              <div>
                <p className="font-semibold mb-0.5">Could not generate pitch</p>
                <p>{error}</p>
              </div>
            </div>
            {!hasNotes && (
              <p className="text-xs text-muted-foreground text-center">
                Tip: Add notes or pitch notes for this prospect to get better results.
              </p>
            )}
            <div className="flex justify-center">
              <Button onClick={generate} className="gap-2">
                <Sparkles className="w-4 h-4" /> Try Again
              </Button>
            </div>
          </motion.div>
        )}

        {/* Result (may be showing while regenerating in background) */}
        {!loading && result && (
          <div key="result">
            <PitchResultView
              result={result}
              prospectName={prospectName}
              isCached={isCached}
              hasNotes={hasNotes}
              onRegenerate={generate}
              isRegenerating={regenerating}
            />
          </div>
        )}

      </AnimatePresence>
    </Modal>
  );
}
