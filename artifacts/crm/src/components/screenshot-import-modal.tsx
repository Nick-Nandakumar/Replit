import { useState, useRef, useCallback } from "react";
import { motion, AnimatePresence } from "framer-motion";
import {
  Upload, CheckCircle2, AlertCircle, ImageIcon,
  Loader2, ChevronDown, ChevronUp, Save, Trash2,
} from "lucide-react";
import { Button, Modal, FormField, Input, Select, Textarea } from "@/components/ui";
import { useQueryClient } from "@tanstack/react-query";
import { useToast } from "@/hooks/use-toast";
import { API_BASE } from "@/lib/api";

type ActivityType = "CALL" | "EMAIL" | "LINKEDIN" | "MEETING" | "OTHER";
type Direction = "OUTBOUND" | "INBOUND";
type Outcome = "NO_RESPONSE" | "RESPONDED" | "CONNECTED" | "NOT_INTERESTED" | "";

interface ExtractedActivity {
  type: ActivityType;
  direction: Direction;
  outcome: Outcome | null;
  date: string;
  time: string | null;
  notes: string;
  nextFollowUpDate: string | null;
}

interface ImportItem {
  index: number;
  fileName: string;
  imageDataUrl: string;
  extracted: ExtractedActivity;
  confidence: number;
  error: string | null;
  selected: boolean;
  expanded: boolean;
}

interface Props {
  prospectId: number;
  isOpen: boolean;
  onClose: () => void;
}


function ConfidencePill({ confidence }: { confidence: number }) {
  const color =
    confidence >= 75 ? "bg-emerald-100 text-emerald-700" :
    confidence >= 40 ? "bg-amber-100 text-amber-700" :
    "bg-red-100 text-red-700";
  return (
    <span className={`text-xs font-medium px-2 py-0.5 rounded-full ${color}`}>
      {confidence}% confidence
    </span>
  );
}

export function ScreenshotImportModal({ prospectId, isOpen, onClose }: Props) {
  const [phase, setPhase] = useState<"upload" | "processing" | "review">("upload");
  const [items, setItems] = useState<ImportItem[]>([]);
  const [isDragging, setIsDragging] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [pendingFiles, setPendingFiles] = useState<File[]>([]);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const queryClient = useQueryClient();
  const { toast } = useToast();

  const reset = () => {
    setPhase("upload");
    setItems([]);
    setPendingFiles([]);
    setIsDragging(false);
  };

  const handleClose = () => {
    reset();
    onClose();
  };

  const processFiles = useCallback(async (files: File[]) => {
    if (files.length === 0) return;
    setPendingFiles(files);
    setPhase("processing");

    const formData = new FormData();
    files.forEach((f) => formData.append("images", f));

    try {
      const res = await fetch(`${API_BASE}/prospects/${prospectId}/import-screenshots`, {
        method: "POST",
        body: formData,
      });
      if (!res.ok) throw new Error("Import failed");
      const { items: raw } = await res.json();
      setItems(
        raw.map((item: any) => ({
          ...item,
          selected: !item.error,
          expanded: false,
        }))
      );
      setPhase("review");
    } catch (err: any) {
      toast({ title: "Failed to process screenshots", description: err.message, variant: "destructive" });
      setPhase("upload");
    }
  }, [prospectId, toast]);

  const handleFiles = (files: FileList | null) => {
    if (!files) return;
    const valid = Array.from(files).filter((f) => f.type.startsWith("image/"));
    if (valid.length === 0) {
      toast({ title: "No valid images selected", variant: "destructive" });
      return;
    }
    processFiles(valid);
  };

  const onDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    handleFiles(e.dataTransfer.files);
  };

  const updateItem = (index: number, patch: Partial<ImportItem> | Partial<ExtractedActivity>) => {
    setItems((prev) =>
      prev.map((item) => {
        if (item.index !== index) return item;
        if ("type" in patch || "direction" in patch || "outcome" in patch ||
            "date" in patch || "time" in patch || "notes" in patch || "nextFollowUpDate" in patch) {
          return { ...item, extracted: { ...item.extracted, ...(patch as Partial<ExtractedActivity>) } };
        }
        return { ...item, ...(patch as Partial<ImportItem>) };
      })
    );
  };

  const toggleExpand = (index: number) => {
    setItems((prev) =>
      prev.map((item) =>
        item.index === index ? { ...item, expanded: !item.expanded } : item
      )
    );
  };

  const handleSave = async () => {
    const toSave = items.filter((i) => i.selected);
    if (toSave.length === 0) {
      toast({ title: "No entries selected", variant: "destructive" });
      return;
    }
    setIsSaving(true);
    try {
      await Promise.all(
        toSave.map((item) =>
          fetch(`${API_BASE}/prospects/${prospectId}/activities`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              type: item.extracted.type,
              direction: item.extracted.direction,
              outcome: item.extracted.outcome || null,
              date: item.extracted.date,
              time: item.extracted.time || null,
              notes: item.extracted.notes || null,
              nextFollowUpDate: item.extracted.nextFollowUpDate || null,
            }),
          }).then((r) => { if (!r.ok) throw new Error("Failed to save activity"); })
        )
      );
      toast({ title: `${toSave.length} activit${toSave.length === 1 ? "y" : "ies"} saved` });
      queryClient.invalidateQueries({ queryKey: [`/api/prospects/${prospectId}`] });
      queryClient.invalidateQueries({ queryKey: ["/api/dashboard/stats"] });
      queryClient.invalidateQueries({ queryKey: ["analytics", "prospect", prospectId] });
      handleClose();
    } catch (err: any) {
      toast({ title: "Failed to save", description: err.message, variant: "destructive" });
    } finally {
      setIsSaving(false);
    }
  };

  const selectedCount = items.filter((i) => i.selected).length;

  return (
    <Modal
      isOpen={isOpen}
      onClose={handleClose}
      title="Import from Screenshots"
      size="lg"
    >
      <AnimatePresence mode="wait">

        {/* ── Upload phase ── */}
        {phase === "upload" && (
          <motion.div
            key="upload"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={{ duration: 0.15 }}
            className="space-y-4"
          >
            <div
              className={`relative border-2 border-dashed rounded-2xl p-10 text-center cursor-pointer transition-all duration-200 ${
                isDragging
                  ? "border-primary bg-primary/5 scale-[1.01]"
                  : "border-slate-200 hover:border-primary/50 hover:bg-slate-50"
              }`}
              onDragOver={(e) => { e.preventDefault(); setIsDragging(true); }}
              onDragLeave={() => setIsDragging(false)}
              onDrop={onDrop}
              onClick={() => fileInputRef.current?.click()}
            >
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                multiple
                className="hidden"
                onChange={(e) => handleFiles(e.target.files)}
              />
              <div className="flex flex-col items-center gap-3">
                <div className={`p-4 rounded-2xl transition-colors ${isDragging ? "bg-primary/10" : "bg-slate-100"}`}>
                  <Upload className={`w-7 h-7 ${isDragging ? "text-primary" : "text-slate-400"}`} />
                </div>
                <div>
                  <p className="font-semibold text-slate-800">Drop screenshots here</p>
                  <p className="text-sm text-muted-foreground mt-0.5">or click to browse — up to 10 images at once</p>
                </div>
                <div className="flex flex-wrap justify-center gap-1.5 mt-1">
                  {["LinkedIn messages", "Email threads", "Call notes", "Meeting notes"].map((t) => (
                    <span key={t} className="text-xs bg-slate-100 text-slate-600 px-2.5 py-1 rounded-full">{t}</span>
                  ))}
                </div>
              </div>
            </div>

            <p className="text-xs text-center text-muted-foreground">
              Screenshots are processed using AI vision. Images are not stored.
            </p>
          </motion.div>
        )}

        {/* ── Processing phase ── */}
        {phase === "processing" && (
          <motion.div
            key="processing"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={{ duration: 0.15 }}
            className="py-4 space-y-3"
          >
            <div className="flex items-center justify-center gap-3 mb-6">
              <Loader2 className="w-5 h-5 text-primary animate-spin" />
              <span className="text-sm font-semibold text-slate-700">
                Analyzing {pendingFiles.length} screenshot{pendingFiles.length !== 1 ? "s" : ""}…
              </span>
            </div>
            <div className="space-y-2">
              {pendingFiles.map((f, i) => (
                <div key={i} className="flex items-center gap-3 p-3 bg-slate-50 rounded-xl border">
                  <ImageIcon className="w-4 h-4 text-slate-400 shrink-0" />
                  <span className="text-sm text-slate-700 truncate flex-1">{f.name}</span>
                  <Loader2 className="w-3.5 h-3.5 text-primary animate-spin shrink-0" />
                </div>
              ))}
            </div>
          </motion.div>
        )}

        {/* ── Review phase ── */}
        {phase === "review" && (
          <motion.div
            key="review"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={{ duration: 0.15 }}
            className="space-y-3"
          >
            {/* Summary bar */}
            <div className="flex items-center justify-between bg-slate-50 border rounded-xl px-4 py-2.5">
              <span className="text-sm text-slate-700">
                <span className="font-bold">{selectedCount}</span> of {items.length} selected to save
              </span>
              <div className="flex gap-2">
                <button
                  className="text-xs text-primary hover:underline"
                  onClick={() => setItems((p) => p.map((i) => ({ ...i, selected: !i.error })))}
                >
                  Select all
                </button>
                <span className="text-slate-300">|</span>
                <button
                  className="text-xs text-muted-foreground hover:underline"
                  onClick={() => setItems((p) => p.map((i) => ({ ...i, selected: false })))}
                >
                  Deselect all
                </button>
              </div>
            </div>

            {/* Item cards */}
            <div className="space-y-2 max-h-[52vh] overflow-y-auto pr-1">
              {items.map((item) => (
                <motion.div
                  key={item.index}
                  layout
                  className={`border rounded-2xl overflow-hidden transition-all ${
                    item.selected
                      ? "border-primary/30 bg-primary/[0.02]"
                      : "border-slate-200 bg-slate-50 opacity-60"
                  }`}
                >
                  {/* Card header */}
                  <div className="flex items-center gap-3 px-4 py-3">
                    {/* Checkbox */}
                    <button
                      onClick={() => updateItem(item.index, { selected: !item.selected })}
                      className={`w-5 h-5 rounded-md border-2 flex items-center justify-center shrink-0 transition-colors ${
                        item.selected ? "bg-primary border-primary" : "border-slate-300"
                      }`}
                      disabled={!!item.error}
                    >
                      {item.selected && <CheckCircle2 className="w-3.5 h-3.5 text-white fill-white" />}
                    </button>

                    {/* Thumbnail */}
                    <div className="w-10 h-10 shrink-0 rounded-lg overflow-hidden bg-slate-200 border">
                      {item.imageDataUrl ? (
                        <img
                          src={item.imageDataUrl}
                          alt={item.fileName}
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <ImageIcon className="w-4 h-4 text-slate-400 m-3" />
                      )}
                    </div>

                    {/* Meta */}
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-xs font-semibold text-slate-800 truncate max-w-[120px]">
                          {item.fileName}
                        </span>
                        {item.error ? (
                          <span className="flex items-center gap-1 text-xs text-red-600 bg-red-50 px-2 py-0.5 rounded-full">
                            <AlertCircle className="w-3 h-3" /> Error
                          </span>
                        ) : (
                          <ConfidencePill confidence={item.confidence} />
                        )}
                      </div>
                      {!item.error && (
                        <p className="text-xs text-muted-foreground mt-0.5">
                          {item.extracted.type} · {item.extracted.direction} · {item.extracted.date}
                        </p>
                      )}
                      {item.error && (
                        <p className="text-xs text-red-500 mt-0.5 truncate">{item.error}</p>
                      )}
                    </div>

                    {/* Expand toggle */}
                    {!item.error && (
                      <button
                        onClick={() => toggleExpand(item.index)}
                        className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-500 transition-colors shrink-0"
                      >
                        {item.expanded
                          ? <ChevronUp className="w-4 h-4" />
                          : <ChevronDown className="w-4 h-4" />}
                      </button>
                    )}

                    {/* Remove */}
                    <button
                      onClick={() => setItems((p) => p.filter((x) => x.index !== item.index))}
                      className="p-1.5 rounded-lg hover:bg-red-50 text-slate-400 hover:text-red-500 transition-colors shrink-0"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  {/* Expanded edit form */}
                  <AnimatePresence>
                    {item.expanded && !item.error && (
                      <motion.div
                        initial={{ height: 0, opacity: 0 }}
                        animate={{ height: "auto", opacity: 1 }}
                        exit={{ height: 0, opacity: 0 }}
                        transition={{ duration: 0.2 }}
                        className="overflow-hidden"
                      >
                        <div className="border-t bg-white px-4 py-4 space-y-3">
                          {/* Image preview */}
                          {item.imageDataUrl && (
                            <div className="rounded-xl overflow-hidden border bg-slate-50 max-h-40 flex items-center justify-center">
                              <img
                                src={item.imageDataUrl}
                                alt={item.fileName}
                                className="max-h-40 max-w-full object-contain"
                              />
                            </div>
                          )}

                          {/* Form grid */}
                          <div className="grid grid-cols-2 gap-3">
                            <FormField label="Type">
                              <Select
                                value={item.extracted.type}
                                onChange={(e) => updateItem(item.index, { type: e.target.value as ActivityType })}
                              >
                                <option value="CALL">Call</option>
                                <option value="EMAIL">Email</option>
                                <option value="LINKEDIN">LinkedIn</option>
                                <option value="MEETING">Meeting</option>
                                <option value="OTHER">Other</option>
                              </Select>
                            </FormField>
                            <FormField label="Direction">
                              <Select
                                value={item.extracted.direction}
                                onChange={(e) => updateItem(item.index, { direction: e.target.value as Direction })}
                              >
                                <option value="OUTBOUND">Outbound</option>
                                <option value="INBOUND">Inbound</option>
                              </Select>
                            </FormField>
                            <FormField label="Outcome">
                              <Select
                                value={item.extracted.outcome ?? ""}
                                onChange={(e) => updateItem(item.index, { outcome: e.target.value as Outcome })}
                              >
                                <option value="">— None —</option>
                                <option value="NO_RESPONSE">No Response</option>
                                <option value="RESPONDED">Responded</option>
                                <option value="CONNECTED">Connected</option>
                                <option value="NOT_INTERESTED">Not Interested</option>
                              </Select>
                            </FormField>
                            <FormField label="Date">
                              <Input
                                type="date"
                                value={item.extracted.date}
                                onChange={(e) => updateItem(item.index, { date: e.target.value })}
                              />
                            </FormField>
                            <FormField label="Time (optional)">
                              <Input
                                type="time"
                                value={item.extracted.time ?? ""}
                                onChange={(e) => updateItem(item.index, { time: e.target.value || null })}
                              />
                            </FormField>
                            <FormField label="Follow-up Date (optional)">
                              <Input
                                type="date"
                                value={item.extracted.nextFollowUpDate ?? ""}
                                onChange={(e) => updateItem(item.index, { nextFollowUpDate: e.target.value || null })}
                              />
                            </FormField>
                          </div>
                          <FormField label="Notes">
                            <Textarea
                              value={item.extracted.notes}
                              onChange={(e) => updateItem(item.index, { notes: e.target.value })}
                              rows={3}
                              placeholder="Activity notes…"
                            />
                          </FormField>
                        </div>
                      </motion.div>
                    )}
                  </AnimatePresence>
                </motion.div>
              ))}
            </div>

            {/* Action bar */}
            <div className="flex items-center justify-between pt-2 border-t">
              <Button variant="ghost" onClick={() => { reset(); }} className="gap-1.5 text-sm">
                <Upload className="w-4 h-4" /> Upload more
              </Button>
              <div className="flex gap-2">
                <Button variant="outline" onClick={handleClose}>Cancel</Button>
                <Button
                  onClick={handleSave}
                  disabled={isSaving || selectedCount === 0}
                  className="gap-2"
                >
                  {isSaving ? (
                    <><Loader2 className="w-4 h-4 animate-spin" /> Saving…</>
                  ) : (
                    <><Save className="w-4 h-4" /> Save {selectedCount} {selectedCount === 1 ? "entry" : "entries"}</>
                  )}
                </Button>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </Modal>
  );
}
