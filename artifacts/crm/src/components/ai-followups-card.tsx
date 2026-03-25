import { useEffect } from "react";
import { Link } from "wouter";
import { motion, AnimatePresence } from "framer-motion";
import {
  Brain, RefreshCw, Loader2, AlertCircle,
  Phone, Mail, Linkedin, Calendar, Circle,
  ArrowRight, Zap, Sparkles, CheckCircle2,
} from "lucide-react";
import { Card, Button, Badge } from "@/components/ui";
import { useAIFollowups, type AIFollowup } from "@/hooks/use-ai-followups";

/* ── Action icon ────────────────────────────────────────── */
function ActionIcon({ action }: { action: string }) {
  switch (action) {
    case "CALL":     return <Phone    className="w-3.5 h-3.5" />;
    case "EMAIL":    return <Mail     className="w-3.5 h-3.5" />;
    case "LINKEDIN": return <Linkedin className="w-3.5 h-3.5" />;
    case "MEETING":  return <Calendar className="w-3.5 h-3.5" />;
    default:         return <Circle   className="w-3.5 h-3.5" />;
  }
}

/* ── Urgency styling ─────────────────────────────────────── */
const URGENCY_CONFIG = {
  HIGH: {
    badge:   "bg-red-100 text-red-700 border border-red-200",
    dot:     "bg-red-500",
    ring:    "border-red-200 bg-red-50/30",
    label:   "HIGH",
  },
  MEDIUM: {
    badge:   "bg-amber-100 text-amber-700 border border-amber-200",
    dot:     "bg-amber-400",
    ring:    "border-amber-200/60 bg-amber-50/20",
    label:   "MEDIUM",
  },
  LOW: {
    badge:   "bg-blue-100 text-blue-700 border border-blue-200",
    dot:     "bg-blue-400",
    ring:    "",
    label:   "LOW",
  },
} as const;

const ACTION_COLORS: Record<string, string> = {
  CALL:     "bg-blue-100 text-blue-700",
  EMAIL:    "bg-violet-100 text-violet-700",
  LINKEDIN: "bg-sky-100 text-sky-700",
  MEETING:  "bg-amber-100 text-amber-700",
};

/* ── Single recommendation row ──────────────────────────── */
function FollowupRow({ item, index }: { item: AIFollowup; index: number }) {
  const urg = URGENCY_CONFIG[item.urgencyLevel] ?? URGENCY_CONFIG.LOW;
  const isPursuit = item.priority === "PURSUIT";
  const actionColor = ACTION_COLORS[item.suggestedAction] ?? "bg-slate-100 text-slate-600";

  return (
    <motion.div
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay: index * 0.04 }}
    >
      <Link href={`/prospects/${item.prospectId}`}>
        <div className={`flex gap-3 p-3.5 rounded-xl border transition-all cursor-pointer group hover:shadow-sm hover:border-slate-300 ${urg.ring || "border-slate-200"}`}>

          {/* Urgency dot */}
          <div className="pt-1 shrink-0">
            <div className={`w-2 h-2 rounded-full mt-0.5 ${urg.dot}`} />
          </div>

          {/* Content */}
          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-2 flex-wrap mb-1">
              <span className="font-semibold text-sm text-slate-900 group-hover:text-primary transition-colors truncate">
                {item.name}
              </span>
              {item.company && (
                <span className="text-xs text-slate-400 truncate">· {item.company}</span>
              )}
              {isPursuit && (
                <span className="inline-flex items-center gap-1 text-xs font-bold px-1.5 py-0.5 rounded-md bg-amber-100 text-amber-700 border border-amber-200 shrink-0">
                  <Zap className="w-3 h-3" /> PURSUIT
                </span>
              )}
            </div>

            <p className="text-xs text-slate-500 leading-snug mb-2">{item.reason}</p>

            <div className="flex items-center gap-2 flex-wrap">
              {/* Urgency badge */}
              <span className={`inline-flex items-center gap-1 text-xs font-semibold px-2 py-0.5 rounded-full ${urg.badge}`}>
                {item.urgencyLevel}
              </span>

              {/* Suggested action */}
              <span className={`inline-flex items-center gap-1 text-xs font-medium px-2 py-0.5 rounded-full ${actionColor}`}>
                <ActionIcon action={item.suggestedAction} />
                {item.suggestedAction}
              </span>
            </div>
          </div>

          {/* Log activity cta */}
          <div className="flex flex-col items-end justify-between shrink-0 gap-2">
            <ArrowRight className="w-4 h-4 text-slate-300 group-hover:text-primary group-hover:translate-x-0.5 transition-all mt-0.5" />
            <span className="text-xs text-primary font-medium opacity-0 group-hover:opacity-100 transition-opacity whitespace-nowrap">
              Log Activity
            </span>
          </div>
        </div>
      </Link>
    </motion.div>
  );
}

/* ── Main card ──────────────────────────────────────────── */
export function AIFollowupsCard() {
  const { data, isLoading, error, load } = useAIFollowups();

  // Auto-load on mount
  useEffect(() => { load(); }, [load]);

  const highCount   = data?.filter((d) => d.urgencyLevel === "HIGH").length   ?? 0;
  const mediumCount = data?.filter((d) => d.urgencyLevel === "MEDIUM").length ?? 0;

  return (
    <Card className="border-violet-200/60 bg-gradient-to-b from-violet-50/40 to-transparent overflow-hidden">
      {/* Header */}
      <div className="flex items-center gap-2.5 px-5 py-4 border-b border-violet-100">
        <div className="p-1.5 bg-violet-100 rounded-lg shrink-0">
          <Brain className="w-4 h-4 text-violet-600" />
        </div>
        <div className="flex-1 min-w-0">
          <h2 className="text-base font-bold text-slate-900 leading-none">
            AI Follow-up Suggestions
          </h2>
          {data && data.length > 0 && (
            <p className="text-xs text-muted-foreground mt-0.5">
              {data.length} prospect{data.length !== 1 ? "s" : ""} to reach out to
              {highCount > 0 && (
                <span className="text-red-600 font-semibold ml-1">· {highCount} high urgency</span>
              )}
            </p>
          )}
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <span className="hidden sm:flex items-center gap-1 text-xs text-violet-600 font-medium bg-violet-100 px-2 py-0.5 rounded-full">
            <Sparkles className="w-3 h-3" /> AI-powered
          </span>
          <Button
            variant="ghost"
            onClick={load}
            disabled={isLoading}
            className="h-8 w-8 p-0 text-slate-400 hover:text-violet-600"
            title="Refresh recommendations"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? "animate-spin" : ""}`} />
          </Button>
        </div>
      </div>

      {/* Body */}
      <div className="p-4">
        <AnimatePresence mode="wait">

          {/* Loading */}
          {isLoading && !data && (
            <motion.div
              key="loading"
              initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
              className="py-10 flex flex-col items-center gap-3"
            >
              <div className="relative">
                <Loader2 className="w-8 h-8 text-violet-500 animate-spin" />
                <Sparkles className="w-3.5 h-3.5 text-violet-400 absolute -top-1 -right-1 animate-pulse" />
              </div>
              <div className="text-center">
                <p className="text-sm font-semibold text-slate-700">AI is analyzing your pipeline…</p>
                <p className="text-xs text-muted-foreground mt-0.5">Scoring prospects and generating recommendations</p>
              </div>
            </motion.div>
          )}

          {/* Error */}
          {error && !isLoading && (
            <motion.div
              key="error"
              initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
              className="py-6 flex flex-col items-center gap-3"
            >
              <div className="flex items-center gap-2 p-3 bg-red-50 border border-red-200 rounded-xl text-sm text-red-700 w-full">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{error}</span>
              </div>
              <Button variant="outline" onClick={load} className="gap-2 h-8 text-xs">
                <RefreshCw className="w-3 h-3" /> Retry
              </Button>
            </motion.div>
          )}

          {/* Empty state */}
          {data && data.length === 0 && !isLoading && (
            <motion.div
              key="empty"
              initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
              className="py-8 flex flex-col items-center gap-2 text-center"
            >
              <div className="p-3 bg-emerald-100 rounded-full">
                <CheckCircle2 className="w-6 h-6 text-emerald-600" />
              </div>
              <p className="text-sm font-semibold text-slate-700">All caught up!</p>
              <p className="text-xs text-muted-foreground">No urgent follow-ups right now. Add more prospects or log activities to get AI suggestions.</p>
            </motion.div>
          )}

          {/* Recommendations list */}
          {data && data.length > 0 && !isLoading && (
            <motion.div
              key="list"
              initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
              className="space-y-2"
            >
              {data.map((item, i) => (
                <FollowupRow key={item.prospectId} item={item} index={i} />
              ))}
            </motion.div>
          )}

          {/* Refreshing overlay (data already loaded) */}
          {data && data.length > 0 && isLoading && (
            <motion.div
              key="refreshing"
              initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
              className="space-y-2 opacity-50 pointer-events-none"
            >
              {data.map((item, i) => (
                <FollowupRow key={item.prospectId} item={item} index={i} />
              ))}
            </motion.div>
          )}

        </AnimatePresence>
      </div>
    </Card>
  );
}
