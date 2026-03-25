import { useState, useEffect, useCallback } from "react";
import { motion, AnimatePresence } from "framer-motion";
import {
  Wand2, RefreshCw, Copy, Loader2, AlertCircle,
  Phone, Mail, Linkedin, CheckCheck, Save, Info,
} from "lucide-react";
import { Button, Modal } from "@/components/ui";
import { API_BASE } from "@/lib/api";
import { useToast } from "@/hooks/use-toast";

/* ── Types ──────────────────────────────────────────────── */
type Tab = "call" | "email" | "linkedin";

interface FollowupMessages {
  callScript: string | null;
  email:      { subject: string | null; body: string | null };
  linkedIn:   string | null;
  insufficientData?: boolean;
}

interface Props {
  isOpen:        boolean;
  onClose:       () => void;
  prospectId:    number;
  prospectName:  string;
  lastActivity?: { type: string; date: string } | null;
  onSaveToNotes: (content: string) => void;
}

/* ── Tab config ─────────────────────────────────────────── */
const TABS: { id: Tab; label: string; Icon: React.ElementType }[] = [
  { id: "call",     label: "Call Script", Icon: Phone   },
  { id: "email",    label: "Email",       Icon: Mail    },
  { id: "linkedin", label: "LinkedIn",    Icon: Linkedin },
];

/* ── Copy button with "copied" flash ────────────────────── */
function CopyButton({ text }: { text: string }) {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      /* Fallback for browsers/environments without clipboard API */
      const el = document.createElement("textarea");
      el.value = text;
      el.style.position = "fixed";
      el.style.opacity = "0";
      document.body.appendChild(el);
      el.select();
      document.execCommand("copy");
      document.body.removeChild(el);
    }
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <Button
      variant="outline"
      onClick={handleCopy}
      className={`gap-1.5 h-8 text-xs px-3 transition-all ${
        copied ? "border-emerald-400 text-emerald-600 bg-emerald-50" : ""
      }`}
    >
      {copied
        ? <><CheckCheck className="w-3.5 h-3.5" /> Copied!</>
        : <><Copy className="w-3.5 h-3.5" /> Copy</>}
    </Button>
  );
}

/* ── Main modal ─────────────────────────────────────────── */
export function FollowupMessageModal({
  isOpen,
  onClose,
  prospectId,
  prospectName,
  lastActivity,
  onSaveToNotes,
}: Props) {
  const [activeTab, setActiveTab] = useState<Tab>("call");
  const [messages,  setMessages]  = useState<FollowupMessages | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [error,     setError]     = useState<string | null>(null);
  const { toast } = useToast();

  /* ── Generate (or regenerate) messages ─────────────────── */
  const generate = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const res = await fetch(`${API_BASE}/prospects/${prospectId}/generate-followup`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
      });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body?.error ?? "Generation failed");
      }
      const data: FollowupMessages = await res.json();
      setMessages(data);
    } catch (err: any) {
      setError(err?.message ?? "Failed to generate messages");
    } finally {
      setIsLoading(false);
    }
  }, [prospectId]);

  /* Auto-generate when modal opens */
  useEffect(() => {
    if (isOpen) {
      setMessages(null);
      setError(null);
      setActiveTab("call");
      generate();
    }
  }, [isOpen]);  // eslint-disable-line react-hooks/exhaustive-deps

  /* ── Derived content for active tab ────────────────────── */
  const getTabContent = (): { text: string; displayComponent: React.ReactNode } | null => {
    if (!messages || messages.insufficientData) return null;

    if (activeTab === "call") {
      const text = messages.callScript ?? "";
      return {
        text,
        displayComponent: (
          <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 min-h-[140px]">
            <p className="text-sm text-slate-700 leading-relaxed whitespace-pre-wrap font-mono">{text}</p>
          </div>
        ),
      };
    }

    if (activeTab === "email") {
      const { subject, body } = messages.email;
      const text = subject && body ? `Subject: ${subject}\n\n${body}` : (body ?? "");
      return {
        text,
        displayComponent: (
          <div className="space-y-3">
            {subject && (
              <div>
                <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-1">Subject</p>
                <div className="bg-slate-50 border border-slate-200 rounded-lg px-3 py-2">
                  <p className="text-sm font-semibold text-slate-800">{subject}</p>
                </div>
              </div>
            )}
            <div>
              <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-1">Body</p>
              <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 min-h-[120px]">
                <p className="text-sm text-slate-700 leading-relaxed whitespace-pre-wrap">{body ?? ""}</p>
              </div>
            </div>
          </div>
        ),
      };
    }

    if (activeTab === "linkedin") {
      const text = messages.linkedIn ?? "";
      return {
        text,
        displayComponent: (
          <div className="bg-sky-50 border border-sky-200 rounded-xl p-4 min-h-[120px]">
            <p className="text-sm text-slate-700 leading-relaxed whitespace-pre-wrap">{text}</p>
          </div>
        ),
      };
    }

    return null;
  };

  const tabContent = getTabContent();

  /* ── Handle "save to notes" ─────────────────────────────── */
  const handleSaveToNotes = () => {
    if (!tabContent?.text) return;
    onSaveToNotes(tabContent.text);
    toast({ title: "Pasted into notes", description: "The message is pre-filled in the Log Activity form." });
    onClose();
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={
        <div className="flex items-center gap-2">
          <div className="p-1.5 bg-violet-100 rounded-lg">
            <Wand2 className="w-4 h-4 text-violet-600" />
          </div>
          <div>
            <p className="font-bold text-slate-900 leading-none">Follow-up Messages</p>
            <p className="text-xs text-muted-foreground font-normal mt-0.5">
              {prospectName}
              {lastActivity && (
                <span className="ml-1">
                  · Based on last {lastActivity.type.toLowerCase()} on {lastActivity.date}
                </span>
              )}
            </p>
          </div>
        </div>
      }
    >
      <div className="space-y-4">

        {/* ── Loading ── */}
        {isLoading && (
          <div className="py-12 flex flex-col items-center gap-3">
            <div className="relative">
              <Loader2 className="w-8 h-8 text-violet-500 animate-spin" />
              <Wand2 className="w-3.5 h-3.5 text-violet-400 absolute -top-1 -right-1 animate-pulse" />
            </div>
            <div className="text-center">
              <p className="text-sm font-semibold text-slate-700">Generating messages…</p>
              <p className="text-xs text-muted-foreground mt-0.5">
                Writing call script, email, and LinkedIn message
              </p>
            </div>
          </div>
        )}

        {/* ── Error ── */}
        {error && !isLoading && (
          <div className="space-y-3 py-4">
            <div className="flex items-start gap-2 p-3 bg-red-50 border border-red-200 rounded-xl text-sm text-red-700">
              <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
              <span>{error}</span>
            </div>
            <div className="flex justify-center">
              <Button onClick={generate} className="gap-2">
                <RefreshCw className="w-4 h-4" /> Try Again
              </Button>
            </div>
          </div>
        )}

        {/* ── Insufficient data ── */}
        {messages?.insufficientData && !isLoading && (
          <div className="py-8 flex flex-col items-center gap-3 text-center">
            <div className="p-3 bg-amber-100 rounded-full">
              <Info className="w-6 h-6 text-amber-600" />
            </div>
            <div>
              <p className="text-sm font-semibold text-slate-700">Not enough context to generate message</p>
              <p className="text-xs text-muted-foreground mt-1 max-w-xs">
                Add notes, pitch notes, or log at least one activity to give the AI enough context.
              </p>
            </div>
            <Button variant="outline" onClick={onClose}>Close</Button>
          </div>
        )}

        {/* ── Content ── */}
        {messages && !messages.insufficientData && !isLoading && (
          <>
            {/* Tab bar */}
            <div className="flex gap-1 bg-slate-100 p-1 rounded-xl">
              {TABS.map(({ id, label, Icon }) => (
                <button
                  key={id}
                  onClick={() => setActiveTab(id)}
                  className={`flex-1 flex items-center justify-center gap-1.5 py-2 px-3 rounded-lg text-xs font-semibold transition-all ${
                    activeTab === id
                      ? "bg-white text-slate-900 shadow-sm"
                      : "text-slate-500 hover:text-slate-700"
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  {label}
                </button>
              ))}
            </div>

            {/* Tab content */}
            <AnimatePresence mode="wait">
              <motion.div
                key={activeTab}
                initial={{ opacity: 0, y: 4 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -4 }}
                transition={{ duration: 0.12 }}
              >
                {tabContent?.displayComponent}
              </motion.div>
            </AnimatePresence>

            {/* Action bar */}
            <div className="flex items-center justify-between pt-1 border-t">
              <Button
                variant="ghost"
                onClick={generate}
                className="gap-1.5 h-8 text-xs px-3 text-muted-foreground"
              >
                <RefreshCw className="w-3.5 h-3.5" /> Regenerate
              </Button>

              <div className="flex items-center gap-2">
                {tabContent?.text && <CopyButton text={tabContent.text} />}
                <Button
                  onClick={handleSaveToNotes}
                  disabled={!tabContent?.text}
                  className="gap-1.5 h-8 text-xs px-3"
                >
                  <Save className="w-3.5 h-3.5" /> Use as Notes
                </Button>
              </div>
            </div>
          </>
        )}
      </div>
    </Modal>
  );
}
