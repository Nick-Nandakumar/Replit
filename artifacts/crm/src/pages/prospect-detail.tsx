import { useState, useMemo, useEffect } from "react";
import {
  useGetProspect,
  useDeleteProspect,
  useCreateActivity,
  useUpdateActivity,
  useUpdateProspect,
} from "@workspace/api-client-react";
import { Layout } from "@/components/layout";
import { Card, Button, Badge, Modal, FormField, Input, Select, Textarea } from "@/components/ui";
import { useRoute, useLocation } from "wouter";
import { motion, AnimatePresence } from "framer-motion";
import {
  ArrowLeft, Building2, Mail, Phone, Linkedin,
  Edit2, Trash2, Plus, Calendar, Save, FileText,
  Lightbulb, ChevronLeft, ChevronRight, Clock,
  Paperclip, Timer, ImagePlus, Sparkles, ToggleLeft, ToggleRight, Wand2,
} from "lucide-react";
import { useProspectAnalytics } from "@/hooks/use-analytics";
import { ScreenshotImportModal }   from "@/components/screenshot-import-modal";
import { PitchScriptModal }         from "@/components/pitch-script-modal";
import { FollowupMessageModal }     from "@/components/followup-message-modal";
import { ActivityIcon, OutcomeBadge } from "@/components/activity-components";
import { InsightsCard } from "@/components/insights-card";
import {
  getCurrentInTz, localTimeToUtcTime, utcTimeToLocalDisplay,
  formatDateInTz, formatResponseTimestampInTz, computeResponseDuration,
} from "@/lib/tz";
import { useTimezone } from "@/hooks/use-timezone";
import { TYPE_COLORS } from "@/lib/activity-config";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { useQueryClient } from "@tanstack/react-query";
import { useToast } from "@/hooks/use-toast";

/* ─── Schemas ──────────────────────────────────────────── */
const activitySchema = z.object({
  type:              z.enum(["CALL", "EMAIL", "LINKEDIN", "MEETING", "OTHER"]),
  direction:         z.enum(["OUTBOUND", "INBOUND"]),
  outcome:           z.enum(["NO_RESPONSE", "RESPONDED", "CONNECTED", "NOT_INTERESTED", ""])
                      .transform((v) => (v === "" ? null : v))
                      .nullable()
                      .optional(),
  date:              z.string().min(1, "Date is required"),
  time:              z.string().optional(),
  notes:             z.string().optional(),
  nextFollowUpDate:  z.string().optional(),
  responseTime:      z.string().optional().nullable(),
});
type ActivityFormData = z.infer<typeof activitySchema>;

const editSchema = z.object({
  name:        z.string().min(1, "Required"),
  company:     z.string().optional(),
  phone:       z.string().optional(),
  email:       z.string().email("Invalid email").optional().or(z.literal("")),
  linkedinUrl: z.string().url("Invalid URL").optional().or(z.literal("")),
  priority:    z.enum(["NORMAL", "PURSUIT"]),
  notes:       z.string().optional(),
  pitchNotes:  z.string().optional(),
});
type EditFormData = z.infer<typeof editSchema>;

/* ─── Contact info row ─────────────────────────────────── */
function ContactRow({
  icon: Icon,
  href,
  label,
  external = false,
}: {
  icon: React.ElementType;
  href: string;
  label: string;
  external?: boolean;
}) {
  return (
    <div className="flex items-center gap-3">
      <div className="p-2 bg-slate-100 rounded-lg shrink-0">
        <Icon className="w-4 h-4 text-slate-500" />
      </div>
      <a
        href={href}
        className="text-sm text-slate-700 hover:text-primary hover:underline truncate"
        {...(external ? { target: "_blank", rel: "noreferrer" } : {})}
      >
        {label}
      </a>
    </div>
  );
}

/* ─── Calendar component ───────────────────────────────── */
function ActivityCalendar({ activities }: { activities: any[] }) {
  const today = new Date();
  const [viewDate, setViewDate] = useState(new Date(today.getFullYear(), today.getMonth(), 1));
  const [selectedDay, setSelectedDay] = useState<string | null>(null);
  const { tz, abbr } = useTimezone();

  const prevMonth = () => setViewDate((d) => new Date(d.getFullYear(), d.getMonth() - 1, 1));
  const nextMonth = () => setViewDate((d) => new Date(d.getFullYear(), d.getMonth() + 1, 1));

  const activityMap = useMemo(() => {
    const map = new Map<string, any[]>();
    for (const act of activities) {
      const key = String(act.date).split("T")[0];
      if (!map.has(key)) map.set(key, []);
      map.get(key)!.push(act);
    }
    return map;
  }, [activities]);

  const { days, monthLabel } = useMemo(() => {
    const year  = viewDate.getFullYear();
    const month = viewDate.getMonth();
    const firstDay = new Date(year, month, 1);
    const lastDay  = new Date(year, month + 1, 0);
    const startDow = (firstDay.getDay() + 6) % 7;
    const totalDays = lastDay.getDate();

    const cells: Array<{ date: string; day: number; inMonth: boolean }> = [];

    for (let i = 0; i < startDow; i++) {
      const d = new Date(year, month, 1 - (startDow - i));
      cells.push({ date: d.toISOString().split("T")[0], day: d.getDate(), inMonth: false });
    }
    for (let d = 1; d <= totalDays; d++) {
      const dateObj = new Date(year, month, d);
      cells.push({ date: dateObj.toISOString().split("T")[0], day: d, inMonth: true });
    }
    const remaining = (7 - (cells.length % 7)) % 7;
    for (let i = 1; i <= remaining; i++) {
      const d = new Date(year, month + 1, i);
      cells.push({ date: d.toISOString().split("T")[0], day: d.getDate(), inMonth: false });
    }

    return {
      days: cells,
      monthLabel: firstDay.toLocaleDateString("en-US", { month: "long", year: "numeric" }),
    };
  }, [viewDate]);

  const todayStr = today.toISOString().split("T")[0];
  const selectedActivities = selectedDay ? (activityMap.get(selectedDay) ?? []) : [];

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <button
          onClick={prevMonth}
          className="p-2 rounded-lg hover:bg-slate-100 transition-colors text-slate-500 hover:text-slate-900"
        >
          <ChevronLeft className="w-4 h-4" />
        </button>
        <h3 className="text-sm font-bold text-slate-900">{monthLabel}</h3>
        <button
          onClick={nextMonth}
          className="p-2 rounded-lg hover:bg-slate-100 transition-colors text-slate-500 hover:text-slate-900"
        >
          <ChevronRight className="w-4 h-4" />
        </button>
      </div>

      <div className="grid grid-cols-7 gap-px">
        {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((d) => (
          <div key={d} className="text-center text-xs font-semibold text-muted-foreground py-1.5">{d}</div>
        ))}
      </div>

      <div className="grid grid-cols-7 gap-1">
        {days.map((cell, idx) => {
          const dayActs  = activityMap.get(cell.date) ?? [];
          const isToday  = cell.date === todayStr;
          const isSelected = cell.date === selectedDay;
          const hasActs  = dayActs.length > 0;
          const types    = [...new Set(dayActs.map((a: any) => a.type))].slice(0, 3);

          return (
            <button
              key={idx}
              onClick={() => hasActs && setSelectedDay(isSelected ? null : cell.date)}
              className={`
                relative flex flex-col items-center justify-start pt-1.5 pb-1 min-h-[52px] rounded-xl border transition-all
                ${!cell.inMonth ? "opacity-30 cursor-default" : hasActs ? "cursor-pointer hover:bg-slate-50" : "cursor-default"}
                ${isSelected ? "bg-primary/5 border-primary/40 shadow-sm" : "border-transparent"}
                ${isToday && !isSelected ? "border-primary/30 bg-primary/5" : ""}
              `}
            >
              <span className={`
                text-xs font-semibold leading-none mb-1.5
                ${isToday ? "bg-primary text-white w-5 h-5 rounded-full flex items-center justify-center" : "text-slate-700"}
                ${!cell.inMonth ? "text-slate-400" : ""}
              `}>
                {cell.day}
              </span>
              {types.length > 0 && (
                <div className="flex items-center gap-0.5 flex-wrap justify-center px-1">
                  {types.map((type: string) => (
                    <div
                      key={type}
                      className={`w-1.5 h-1.5 rounded-full ${TYPE_COLORS[type]?.dot ?? "bg-slate-400"}`}
                      title={TYPE_COLORS[type]?.label ?? type}
                    />
                  ))}
                  {dayActs.length > 3 && (
                    <span className="text-[9px] text-muted-foreground leading-none">+{dayActs.length - 3}</span>
                  )}
                </div>
              )}
            </button>
          );
        })}
      </div>

      <div className="flex flex-wrap gap-x-4 gap-y-1.5 pt-2 border-t">
        {Object.entries(TYPE_COLORS).map(([type, cfg]) => (
          <div key={type} className="flex items-center gap-1.5 text-xs text-slate-500">
            <div className={`w-2 h-2 rounded-full ${cfg.dot}`} />
            {cfg.label}
          </div>
        ))}
      </div>

      <AnimatePresence>
        {selectedDay && selectedActivities.length > 0 && (
          <motion.div
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: "auto" }}
            exit={{ opacity: 0, height: 0 }}
            className="overflow-hidden"
          >
            <div className="pt-3 border-t space-y-2">
              <p className="text-xs font-bold text-slate-500 uppercase tracking-wider">
                {new Date(selectedDay + "T12:00:00").toLocaleDateString("en-US", {
                  weekday: "long", month: "short", day: "numeric",
                })}
              </p>
              {selectedActivities.map((act: any) => {
                const cfg = TYPE_COLORS[act.type] ?? TYPE_COLORS.OTHER;
                return (
                  <div key={act.id} className={`flex items-start gap-2.5 p-2.5 rounded-lg ${cfg.bg}`}>
                    <div className={`w-2 h-2 rounded-full mt-1.5 shrink-0 ${cfg.dot}`} />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className={`text-xs font-bold ${cfg.text}`}>{cfg.label}</span>
                        <span className="text-xs text-muted-foreground">{act.direction}</span>
                        {act.time && (
                          <span className="text-xs text-muted-foreground flex items-center gap-0.5">
                            <Clock className="w-3 h-3" />
                            {utcTimeToLocalDisplay(String(act.date).split("T")[0], act.time, tz)}{" "}
                            <span className="font-mono">{abbr}</span>
                          </span>
                        )}
                      </div>
                      {act.notes && (
                        <p className="text-xs text-slate-600 mt-0.5 line-clamp-2">{act.notes}</p>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

/* ─── Main page ────────────────────────────────────────── */
export default function ProspectDetail() {
  const [, params] = useRoute("/prospects/:id");
  const id = parseInt(params?.id || "0");
  const [, setLocation] = useLocation();
  const queryClient = useQueryClient();
  const { toast } = useToast();

  const { data: prospect, isLoading } = useGetProspect(id);
  const { data: analytics } = useProspectAnalytics(id);
  const deleteMutation        = useDeleteProspect();
  const createActivityMutation = useCreateActivity();
  const updateProspectMutation = useUpdateProspect();

  const { tz, abbr } = useTimezone();

  const [isLogModalOpen,      setIsLogModalOpen]      = useState(false);
  const [isEditModalOpen,     setIsEditModalOpen]     = useState(false);
  const [isImportModalOpen,   setIsImportModalOpen]   = useState(false);
  const [isPitchModalOpen,    setIsPitchModalOpen]    = useState(false);
  const [isFollowupModalOpen, setIsFollowupModalOpen] = useState(false);
  const [activeTab, setActiveTab] = useState<"timeline" | "calendar">("timeline");

  /* --- Editing an existing activity --- */
  const [editingActivity, setEditingActivity] = useState<any | null>(null);
  const updateActivityMutation = useUpdateActivity();

  /* --- "Use current time" toggle for the log form --- */
  const [useCurrentTime, setUseCurrentTime] = useState(true);

  /* --- Activity log form --- */
  const {
    register: regActivity,
    handleSubmit: handleActivity,
    reset: resetActivity,
    watch: watchActivity,
    setValue: setActivityValue,
    formState: { isSubmitting: isLoggingActivity },
  } = useForm<ActivityFormData>({
    resolver: zodResolver(activitySchema),
    defaultValues: {
      type:      "CALL",
      direction: "OUTBOUND",
      date:      "",
      time:      "",
      outcome:   "",
    },
  });

  const watchedOutcome = watchActivity("outcome");
  const watchedDate    = watchActivity("date");
  const watchedTime    = watchActivity("time");

  /* Auto-fill date + time each time the log modal opens (in user's timezone) */
  useEffect(() => {
    if (isLogModalOpen) {
      const { date, time } = getCurrentInTz(tz);
      setActivityValue("date", date);
      setActivityValue("time", time);
      setUseCurrentTime(true);
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isLogModalOpen]);

  /* --- Edit activity form --- */
  const {
    register: regEditAct,
    handleSubmit: handleEditAct,
    reset: resetEditAct,
    watch: watchEditAct,
    formState: { isSubmitting: isSavingEditAct },
  } = useForm<ActivityFormData>({
    resolver: zodResolver(activitySchema),
    defaultValues: { type: "CALL", direction: "OUTBOUND", date: "", outcome: "" },
  });

  const watchedEditOutcome = watchEditAct("outcome");
  const watchedEditDate    = watchEditAct("date");
  const watchedEditTime    = watchEditAct("time");

  const openEditActivity = (act: any) => {
    setEditingActivity(act);
    const storedDate  = String(act.date).split("T")[0];
    // Convert stored UTC time to the user's local time for display in the form
    const localTime   = act.time ? utcTimeToLocalDisplay(storedDate, act.time, tz) : "";
    resetEditAct({
      type:             act.type,
      direction:        act.direction,
      outcome:          act.outcome ?? "",
      date:             storedDate,
      time:             localTime,
      notes:            act.notes ?? "",
      nextFollowUpDate: act.nextFollowUpDate ? String(act.nextFollowUpDate).split("T")[0] : "",
      responseTime:     act.responseTime ? String(act.responseTime).slice(0, 16) : "",
    });
  };

  const onSaveEditActivity = async (data: ActivityFormData) => {
    if (!editingActivity) return;
    try {
      // Convert the user's local time back to UTC before storing
      const payload = { ...data } as any;
      if (payload.time && payload.date) {
        payload.time = localTimeToUtcTime(payload.date, payload.time, tz);
      }
      await updateActivityMutation.mutateAsync({ id: editingActivity.id, data: payload });
      toast({ title: "Activity updated" });
      setEditingActivity(null);
      queryClient.invalidateQueries({ queryKey: [`/api/prospects/${id}`] });
      queryClient.invalidateQueries({ queryKey: ["/api/dashboard/stats"] });
    } catch (err: any) {
      toast({ title: "Failed to update activity", description: err.message, variant: "destructive" });
    }
  };

  /* --- Edit form --- */
  const {
    register: regEdit,
    handleSubmit: handleEdit,
    reset: resetEdit,
    formState: { isSubmitting: isSavingEdit },
  } = useForm<EditFormData>({ resolver: zodResolver(editSchema) });

  const openEditModal = () => {
    if (!prospect) return;
    resetEdit({
      name:        prospect.name,
      company:     prospect.company     ?? "",
      phone:       prospect.phone       ?? "",
      email:       prospect.email       ?? "",
      linkedinUrl: prospect.linkedinUrl ?? "",
      priority:    prospect.priority as "NORMAL" | "PURSUIT",
      notes:       prospect.notes       ?? "",
      pitchNotes:  prospect.pitchNotes  ?? "",
    });
    setIsEditModalOpen(true);
  };

  const onLogActivity = async (data: ActivityFormData) => {
    try {
      // Convert the user's local time to UTC before storing
      const payload = { ...data } as any;
      if (payload.time && payload.date) {
        payload.time = localTimeToUtcTime(payload.date, payload.time, tz);
      }
      await createActivityMutation.mutateAsync({ id, data: payload });
      toast({ title: "Activity logged" });
      setIsLogModalOpen(false);
      resetActivity({ type: "CALL", direction: "OUTBOUND", date: "", time: "", outcome: "" });
      queryClient.invalidateQueries({ queryKey: [`/api/prospects/${id}`] });
      queryClient.invalidateQueries({ queryKey: ["/api/dashboard/stats"] });
    } catch (err: any) {
      toast({ title: "Failed to log activity", description: err.message, variant: "destructive" });
    }
  };

  const onEditProspect = async (data: EditFormData) => {
    try {
      await updateProspectMutation.mutateAsync({ id, data });
      toast({ title: "Prospect updated" });
      setIsEditModalOpen(false);
      queryClient.invalidateQueries({ queryKey: [`/api/prospects/${id}`] });
      queryClient.invalidateQueries({ queryKey: ["/api/prospects"] });
    } catch (err: any) {
      toast({ title: "Failed to update", description: err.message, variant: "destructive" });
    }
  };

  const handleDelete = async () => {
    if (!confirm("Delete this prospect? This cannot be undone.")) return;
    try {
      await deleteMutation.mutateAsync({ id });
      toast({ title: "Prospect deleted" });
      setLocation("/prospects");
    } catch {
      toast({ title: "Failed to delete", variant: "destructive" });
    }
  };

  const chronoActivities = useMemo(
    () => prospect
      ? [...prospect.activities].sort((a, b) => (String(a.date) < String(b.date) ? 1 : -1))
      : [],
    [prospect],
  );

  if (isLoading) {
    return (
      <Layout>
        <div className="flex items-center justify-center h-[60vh]">
          <div className="animate-spin rounded-full h-8 w-8 border-2 border-primary border-t-transparent" />
        </div>
      </Layout>
    );
  }

  if (!prospect) {
    return (
      <Layout>
        <div className="p-8 text-center text-muted-foreground">Prospect not found.</div>
      </Layout>
    );
  }

  return (
    <Layout>
      <motion.div
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        className="space-y-5 max-w-5xl mx-auto"
      >
        {/* ── Page Header ── */}
        <div className="flex flex-col sm:flex-row justify-between items-start gap-4">
          <div className="flex items-start gap-3">
            <Button variant="ghost" size="icon" onClick={() => setLocation("/prospects")} className="mt-0.5 shrink-0">
              <ArrowLeft className="w-5 h-5" />
            </Button>
            <div>
              <div className="flex flex-wrap items-center gap-2.5">
                <h1 className="text-2xl sm:text-3xl font-bold text-slate-900 leading-tight">{prospect.name}</h1>
                {prospect.priority === "PURSUIT"
                  ? <Badge variant="warning">Pursuit</Badge>
                  : <Badge variant="secondary">Normal</Badge>}
              </div>
              {prospect.company && (
                <div className="flex items-center gap-1.5 text-muted-foreground mt-1">
                  <Building2 className="w-4 h-4" />
                  <span className="text-base">{prospect.company}</span>
                </div>
              )}
            </div>
          </div>
          <div className="flex items-center gap-2 ml-12 sm:ml-0 shrink-0">
            <Button variant="outline" onClick={openEditModal} className="gap-2">
              <Edit2 className="w-4 h-4" /> Edit
            </Button>
            <Button variant="destructive" size="icon" onClick={handleDelete} title="Delete prospect">
              <Trash2 className="w-4 h-4" />
            </Button>
          </div>
        </div>

        {/* ── Main Grid ── */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-5">

          {/* ── Left column ── */}
          <div className="space-y-5">

            {/* Contact Info */}
            <Card className="p-5">
              <h3 className="text-xs font-bold text-muted-foreground uppercase tracking-wider mb-4">Contact Info</h3>
              <div className="space-y-3">
                {prospect.email && (
                  <ContactRow icon={Mail} href={`mailto:${prospect.email}`} label={prospect.email} />
                )}
                {prospect.phone && (
                  <ContactRow icon={Phone} href={`tel:${prospect.phone}`} label={prospect.phone} />
                )}
                {prospect.linkedinUrl && (
                  <ContactRow icon={Linkedin} href={prospect.linkedinUrl} label="LinkedIn Profile" external />
                )}
                {!prospect.email && !prospect.phone && !prospect.linkedinUrl && (
                  <p className="text-sm text-muted-foreground italic">No contact info provided.</p>
                )}
              </div>
            </Card>

            {/* Pitch Strategy */}
            <Card className="p-5 border-blue-200 bg-gradient-to-b from-blue-50/60 to-transparent">
              <div className="flex items-center justify-between gap-2 mb-3">
                <div className="flex items-center gap-2">
                  <div className="p-1.5 bg-blue-100 rounded-lg">
                    <Lightbulb className="w-4 h-4 text-blue-600" />
                  </div>
                  <h3 className="font-bold text-slate-900 text-sm">Pitch Strategy</h3>
                </div>
                <Button
                  variant="outline"
                  onClick={() => setIsPitchModalOpen(true)}
                  className="gap-1.5 h-7 text-xs px-2.5 border-violet-200 text-violet-700 hover:bg-violet-50 hover:border-violet-300"
                >
                  <Sparkles className="w-3 h-3" /> Generate Script
                </Button>
              </div>
              {prospect.pitchNotes ? (
                <p className="text-sm text-slate-700 leading-relaxed whitespace-pre-wrap">{prospect.pitchNotes}</p>
              ) : (
                <p className="text-sm text-muted-foreground italic">
                  No pitch notes yet.{" "}
                  <button onClick={openEditModal} className="text-primary underline underline-offset-2">Add them →</button>
                </p>
              )}
            </Card>

            {/* Reach Out Tips */}
            {analytics && analytics.totalActivities >= 2 && analytics.insights.length > 0 && (
              <InsightsCard
                analytics={analytics}
                variant="emerald"
                title="Reach Out Tips"
                iconStrategy="content"
              />
            )}

            {/* General Notes */}
            {prospect.notes && (
              <Card className="p-5">
                <div className="flex items-center gap-2 mb-3">
                  <div className="p-1.5 bg-slate-100 rounded-lg">
                    <FileText className="w-4 h-4 text-slate-500" />
                  </div>
                  <h3 className="font-bold text-slate-900 text-sm">General Notes</h3>
                </div>
                <p className="text-sm text-slate-700 leading-relaxed whitespace-pre-wrap">{prospect.notes}</p>
              </Card>
            )}

            <p className="text-xs text-muted-foreground px-1">Added {formatDateInTz(String(prospect.createdAt), tz)}</p>
          </div>

          {/* ── Right column ── */}
          <div className="md:col-span-2">
            <Card className="overflow-hidden">
              {/* Tab bar + action buttons */}
              <div className="flex items-center justify-between px-5 pt-4 pb-0 border-b">
                <div className="flex gap-1">
                  {(["timeline", "calendar"] as const).map((tab) => (
                    <button
                      key={tab}
                      onClick={() => setActiveTab(tab)}
                      className={`px-4 py-2.5 text-sm font-semibold rounded-t-lg transition-all capitalize border-b-2 -mb-px ${
                        activeTab === tab
                          ? "text-primary border-primary bg-primary/5"
                          : "text-muted-foreground border-transparent hover:text-slate-700 hover:bg-slate-50"
                      }`}
                    >
                      {tab === "timeline" ? (
                        <span className="flex items-center gap-1.5"><FileText className="w-3.5 h-3.5" /> Timeline</span>
                      ) : (
                        <span className="flex items-center gap-1.5"><Calendar className="w-3.5 h-3.5" /> Calendar</span>
                      )}
                    </button>
                  ))}
                </div>
                <div className="flex items-center gap-2 mb-2">
                  <Button
                    variant="outline"
                    onClick={() => setIsFollowupModalOpen(true)}
                    className="gap-1.5 h-8 text-xs px-3 border-violet-200 text-violet-700 hover:bg-violet-50 hover:border-violet-300"
                  >
                    <Wand2 className="w-3.5 h-3.5" /> Generate Follow-up
                  </Button>
                  <Button variant="outline" onClick={() => setIsImportModalOpen(true)} className="gap-1.5 h-8 text-xs px-3">
                    <ImagePlus className="w-3.5 h-3.5" /> Import Screenshots
                  </Button>
                  <Button onClick={() => setIsLogModalOpen(true)} className="gap-1.5 h-8 text-xs px-3">
                    <Plus className="w-3.5 h-3.5" /> Log Activity
                  </Button>
                </div>
              </div>

              <AnimatePresence mode="wait">
                {activeTab === "timeline" ? (
                  <motion.div
                    key="timeline"
                    initial={{ opacity: 0, x: -8 }}
                    animate={{ opacity: 1, x: 0 }}
                    exit={{ opacity: 0, x: -8 }}
                    transition={{ duration: 0.15 }}
                    className="p-5"
                  >
                    {chronoActivities.length === 0 ? (
                      <div className="text-center py-12 bg-slate-50 rounded-xl border border-dashed">
                        <Calendar className="w-10 h-10 text-slate-300 mx-auto mb-3" />
                        <h3 className="font-semibold text-slate-700">No activities yet</h3>
                        <p className="text-sm text-muted-foreground mt-1 mb-4">Log calls, emails, and meetings.</p>
                        <Button variant="outline" onClick={() => setIsLogModalOpen(true)} className="gap-2">
                          <Plus className="w-4 h-4" /> Log First Activity
                        </Button>
                      </div>
                    ) : (
                      <div className="space-y-5 pl-1">
                        {chronoActivities.map((act, i) => {
                          const cfg         = TYPE_COLORS[act.type] ?? TYPE_COLORS.OTHER;
                          const attachments: any[] = (act as any).attachments ?? [];
                          const responseTimeRaw    = (act as any).responseTime;

                          return (
                            <div key={act.id} className="relative flex gap-4 group">
                              {i !== chronoActivities.length - 1 && (
                                <div className="absolute left-[18px] top-10 bottom-[-20px] w-px bg-border/70 group-hover:bg-border transition-colors" />
                              )}
                              <div className="z-10 mt-0.5 shrink-0">
                                <ActivityIcon type={act.type} direction={act.direction} />
                              </div>
                              <div className="flex-1 min-w-0 bg-slate-50/80 border border-border/40 rounded-xl p-4 hover:border-border/70 hover:bg-white transition-all">

                                {/* Header */}
                                <div className="flex flex-wrap items-center gap-2 mb-2">
                                  <span className={`text-xs font-bold px-2 py-0.5 rounded-full ${cfg.bg} ${cfg.text}`}>
                                    {cfg.label}
                                  </span>
                                  <span className="text-xs bg-slate-200 text-slate-600 px-2 py-0.5 rounded-md font-medium">
                                    {act.direction}
                                  </span>
                                  <div className="ml-auto flex items-center gap-1.5 text-xs text-muted-foreground">
                                    <Calendar className="w-3 h-3" />
                                    {formatDateInTz(String(act.date), tz)}
                                    {act.time && (
                                      <>
                                        <Clock className="w-3 h-3 ml-1" />
                                        {utcTimeToLocalDisplay(String(act.date).split("T")[0], act.time, tz)}{" "}
                                        <span className="font-mono text-muted-foreground/70">{abbr}</span>
                                      </>
                                    )}
                                    <button
                                      onClick={() => openEditActivity(act)}
                                      className="ml-1 p-1 rounded opacity-0 group-hover:opacity-100 transition-opacity hover:bg-slate-200 text-slate-400 hover:text-slate-700"
                                      title="Edit activity"
                                    >
                                      <Edit2 className="w-3 h-3" />
                                    </button>
                                  </div>
                                </div>

                                {act.notes && (
                                  <p className="text-sm text-slate-700 whitespace-pre-wrap leading-relaxed">{act.notes}</p>
                                )}

                                {/* Attachments */}
                                {attachments.length > 0 && (
                                  <div className="mt-3 space-y-1.5">
                                    <p className="text-xs font-semibold text-muted-foreground flex items-center gap-1">
                                      <Paperclip className="w-3.5 h-3.5" /> Attachments
                                    </p>
                                    <div className="flex flex-wrap gap-2">
                                      {attachments.map((att: any, ai: number) => {
                                        const isImage = att.mimeType?.startsWith("image/");
                                        return isImage ? (
                                          <a key={ai} href={att.url} target="_blank" rel="noreferrer" className="block">
                                            <img
                                              src={att.url}
                                              alt={att.name}
                                              className="w-20 h-20 object-cover rounded-lg border hover:opacity-90 transition-opacity"
                                            />
                                          </a>
                                        ) : (
                                          <a
                                            key={ai}
                                            href={att.url}
                                            download={att.name}
                                            className="flex items-center gap-1.5 px-2.5 py-1.5 bg-white border rounded-lg text-xs text-slate-700 hover:text-primary hover:border-primary/40 transition-colors"
                                          >
                                            <Paperclip className="w-3 h-3" />
                                            <span className="max-w-[120px] truncate">{att.name}</span>
                                          </a>
                                        );
                                      })}
                                    </div>
                                  </div>
                                )}

                                {/* Response time */}
                                {responseTimeRaw && (
                                  <div className="mt-3 pt-3 border-t border-border/40 space-y-1.5">
                                    <div className="flex flex-wrap items-center gap-2">
                                      <div className="flex items-center gap-1.5 text-xs font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2.5 py-1 rounded-lg">
                                        <Timer className="w-3.5 h-3.5" />
                                        Replied: {formatResponseTimestampInTz(String(responseTimeRaw), tz)}{" "}
                                        <span className="font-mono font-normal text-emerald-500">{abbr}</span>
                                      </div>
                                      {(() => {
                                        const dur = computeResponseDuration(
                                          String(act.date).split("T")[0],
                                          act.time,
                                          String(responseTimeRaw),
                                        );
                                        return dur ? (
                                          <div className="flex items-center gap-1 text-xs text-muted-foreground font-medium">
                                            <Clock className="w-3 h-3" />
                                            Response in {dur}
                                          </div>
                                        ) : null;
                                      })()}
                                    </div>
                                  </div>
                                )}

                                {/* Outcome + Follow-up */}
                                {(act.outcome || act.nextFollowUpDate) && (
                                  <div className={`flex flex-wrap items-center gap-2 pt-3 border-t border-border/40 ${responseTimeRaw ? "mt-1" : "mt-3"}`}>
                                    {act.outcome && <OutcomeBadge outcome={act.outcome} />}
                                    {act.nextFollowUpDate && (
                                      <div className="flex items-center gap-1.5 text-xs font-semibold text-primary bg-primary/5 border border-primary/20 px-2.5 py-1 rounded-lg">
                                        <Calendar className="w-3.5 h-3.5" />
                                        Follow-up: {formatDateInTz(String(act.nextFollowUpDate), tz)}
                                      </div>
                                    )}
                                  </div>
                                )}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </motion.div>
                ) : (
                  <motion.div
                    key="calendar"
                    initial={{ opacity: 0, x: 8 }}
                    animate={{ opacity: 1, x: 0 }}
                    exit={{ opacity: 0, x: 8 }}
                    transition={{ duration: 0.15 }}
                    className="p-5"
                  >
                    {prospect.activities.length === 0 ? (
                      <div className="text-center py-12 bg-slate-50 rounded-xl border border-dashed">
                        <Calendar className="w-10 h-10 text-slate-300 mx-auto mb-3" />
                        <p className="text-sm text-muted-foreground">No activities to show on calendar yet.</p>
                      </div>
                    ) : (
                      <ActivityCalendar activities={prospect.activities} />
                    )}
                  </motion.div>
                )}
              </AnimatePresence>
            </Card>
          </div>
        </div>
      </motion.div>

      {/* ── Log Activity Modal ── */}
      <Modal
        isOpen={isLogModalOpen}
        onClose={() => setIsLogModalOpen(false)}
        title="Log Activity"
        footer={
          <div className="flex justify-end gap-3">
            <Button type="button" variant="outline" onClick={() => setIsLogModalOpen(false)}>Cancel</Button>
            <Button type="submit" form="log-activity-form" disabled={isLoggingActivity} className="min-w-[120px] gap-2">
              <Save className="w-4 h-4" />
              {isLoggingActivity ? "Saving..." : "Save Activity"}
            </Button>
          </div>
        }
      >
        <form id="log-activity-form" onSubmit={handleActivity(onLogActivity)} className="space-y-5">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <FormField label="Activity Type">
              <Select {...regActivity("type")}>
                <option value="CALL">📞 Call</option>
                <option value="EMAIL">✉️ Email</option>
                <option value="LINKEDIN">🔗 LinkedIn</option>
                <option value="MEETING">🤝 Meeting</option>
                <option value="OTHER">🔵 Other</option>
              </Select>
            </FormField>
            <FormField label="Direction">
              <Select {...regActivity("direction")}>
                <option value="OUTBOUND">↑ Outbound</option>
                <option value="INBOUND">↓ Inbound</option>
              </Select>
            </FormField>
          </div>

          {/* Date / Time with "Use current time" toggle */}
          <div>
            <div className="flex items-center justify-between mb-2">
              <span className="text-sm font-medium text-slate-700">When</span>
              <button
                type="button"
                onClick={() => {
                  const next = !useCurrentTime;
                  setUseCurrentTime(next);
                  if (next) {
                    const { date, time } = getCurrentInTz(tz);
                    setActivityValue("date", date);
                    setActivityValue("time", time);
                  }
                }}
                className={`flex items-center gap-1.5 text-xs font-semibold transition-colors ${
                  useCurrentTime ? "text-primary" : "text-muted-foreground hover:text-slate-700"
                }`}
              >
                {useCurrentTime
                  ? <ToggleRight className="w-4 h-4" />
                  : <ToggleLeft  className="w-4 h-4" />}
                Use current time
              </button>
            </div>

            {useCurrentTime ? (
              <div className="flex items-center gap-2 px-3.5 py-2.5 bg-primary/5 border border-primary/20 rounded-xl text-sm text-primary font-medium">
                <Clock className="w-4 h-4 shrink-0" />
                <span>
                  {watchedDate && new Date(watchedDate + "T12:00:00Z").toLocaleDateString("en-US", { timeZone: "UTC", weekday: "short", month: "short", day: "numeric" })}
                  {watchedTime && <>, {watchedTime} <span className="font-mono text-xs">{abbr}</span></>}
                </span>
                <span className="ml-auto text-xs text-muted-foreground font-normal">auto-captured</span>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <FormField label="Date">
                  <Input type="date" {...regActivity("date")} />
                </FormField>
                <FormField label={`Time (${abbr})`}>
                  <Input type="time" {...regActivity("time")} />
                </FormField>
              </div>
            )}
          </div>

          <FormField label="Outcome">
            <Select {...regActivity("outcome")}>
              <option value="">— Select outcome —</option>
              <option value="NO_RESPONSE">No Response</option>
              <option value="RESPONDED">Responded</option>
              <option value="CONNECTED">Connected / Meaningful Conversation</option>
              <option value="NOT_INTERESTED">Not Interested</option>
            </Select>
          </FormField>

          <AnimatePresence>
            {(watchedOutcome === "RESPONDED" || watchedOutcome === "CONNECTED") && (
              <motion.div
                initial={{ opacity: 0, height: 0 }}
                animate={{ opacity: 1, height: "auto" }}
                exit={{ opacity: 0, height: 0 }}
                className="overflow-hidden"
              >
                <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-4 space-y-2">
                  <div className="flex items-center gap-2">
                    <Timer className="w-4 h-4 text-emerald-600" />
                    <span className="text-sm font-semibold text-emerald-800">Response Time (optional)</span>
                  </div>
                  <p className="text-xs text-emerald-600">
                    When did the prospect reply?
                    {watchedDate && watchedTime && <> Sent at {watchedTime} <span className="font-mono">{abbr}</span> on {watchedDate}.</>}
                  </p>
                  <p className="text-xs text-emerald-500 font-medium">{abbr} timezone</p>
                  <Input type="datetime-local" {...regActivity("responseTime")} className="bg-white" />
                </div>
              </motion.div>
            )}
          </AnimatePresence>

          <FormField label="Notes" hint="What was discussed? Key points or next steps.">
            <Textarea
              {...regActivity("notes")}
              placeholder="Discussed pricing concerns, agreed to send proposal..."
              className="min-h-[80px]"
            />
          </FormField>

          <div className="bg-blue-50 border border-blue-200 rounded-xl p-4 space-y-2">
            <div className="flex items-center gap-2">
              <Calendar className="w-4 h-4 text-blue-600" />
              <span className="text-sm font-semibold text-blue-800">Schedule Follow-up (optional)</span>
            </div>
            <p className="text-xs text-blue-600">Setting a date adds this to your dashboard reminders.</p>
            <Input type="date" {...regActivity("nextFollowUpDate")} className="bg-white" />
          </div>
        </form>
      </Modal>

      {/* ── Edit Prospect Modal ── */}
      <Modal
        isOpen={isEditModalOpen}
        onClose={() => setIsEditModalOpen(false)}
        title="Edit Prospect"
        size="lg"
        footer={
          <div className="flex justify-end gap-3">
            <Button type="button" variant="outline" onClick={() => setIsEditModalOpen(false)}>Cancel</Button>
            <Button type="submit" form="edit-prospect-form" disabled={isSavingEdit} className="min-w-[120px]">
              {isSavingEdit ? "Saving..." : "Save Changes"}
            </Button>
          </div>
        }
      >
        <form id="edit-prospect-form" onSubmit={handleEdit(onEditProspect)} className="space-y-5">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <FormField label="Full Name *"><Input {...regEdit("name")} /></FormField>
            <FormField label="Company"><Input {...regEdit("company")} /></FormField>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <FormField label="Email"><Input {...regEdit("email")} type="email" /></FormField>
            <FormField label="Phone"><Input {...regEdit("phone")} type="tel" /></FormField>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <FormField label="LinkedIn URL">
              <Input {...regEdit("linkedinUrl")} placeholder="https://linkedin.com/in/..." />
            </FormField>
            <FormField label="Priority">
              <Select {...regEdit("priority")}>
                <option value="NORMAL">Normal</option>
                <option value="PURSUIT">Pursuit (High Priority)</option>
              </Select>
            </FormField>
          </div>
          <div className="border-t border-dashed pt-4" />
          <FormField label="Pitch Notes / Key Talking Points" hint="Your angle and key points for this prospect.">
            <Textarea {...regEdit("pitchNotes")} className="min-h-[90px]" />
          </FormField>
          <FormField label="General Notes">
            <Textarea {...regEdit("notes")} className="min-h-[80px]" />
          </FormField>
        </form>
      </Modal>

      {/* ── Screenshot Import Modal ── */}
      <ScreenshotImportModal
        prospectId={id}
        isOpen={isImportModalOpen}
        onClose={() => setIsImportModalOpen(false)}
      />

      {/* ── AI Pitch Script Modal ── */}
      <PitchScriptModal
        prospectId={id}
        prospectName={prospect.name}
        hasNotes={!!(prospect.notes || prospect.pitchNotes)}
        isOpen={isPitchModalOpen}
        onClose={() => setIsPitchModalOpen(false)}
      />

      {/* ── Edit Activity Modal ── */}
      <Modal
        isOpen={!!editingActivity}
        onClose={() => setEditingActivity(null)}
        title="Edit Activity"
        footer={
          <div className="flex justify-end gap-3">
            <Button type="button" variant="outline" onClick={() => setEditingActivity(null)}>Cancel</Button>
            <Button type="submit" form="edit-activity-form" disabled={isSavingEditAct} className="min-w-[120px] gap-2">
              <Save className="w-4 h-4" />
              {isSavingEditAct ? "Saving..." : "Save Changes"}
            </Button>
          </div>
        }
      >
        <form id="edit-activity-form" onSubmit={handleEditAct(onSaveEditActivity)} className="space-y-5">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <FormField label="Activity Type">
              <Select {...regEditAct("type")}>
                <option value="CALL">📞 Call</option>
                <option value="EMAIL">✉️ Email</option>
                <option value="LINKEDIN">🔗 LinkedIn</option>
                <option value="MEETING">🤝 Meeting</option>
                <option value="OTHER">🔵 Other</option>
              </Select>
            </FormField>
            <FormField label="Direction">
              <Select {...regEditAct("direction")}>
                <option value="OUTBOUND">↑ Outbound</option>
                <option value="INBOUND">↓ Inbound</option>
              </Select>
            </FormField>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <FormField label="Date">
              <Input type="date" {...regEditAct("date")} />
            </FormField>
            <FormField label={`Time — ${abbr} (optional)`}>
              <Input type="time" {...regEditAct("time")} />
            </FormField>
          </div>

          <FormField label="Outcome">
            <Select {...regEditAct("outcome")}>
              <option value="">— Select outcome —</option>
              <option value="NO_RESPONSE">No Response</option>
              <option value="RESPONDED">Responded</option>
              <option value="CONNECTED">Connected / Meaningful Conversation</option>
              <option value="NOT_INTERESTED">Not Interested</option>
            </Select>
          </FormField>

          <AnimatePresence>
            {(watchedEditOutcome === "RESPONDED" || watchedEditOutcome === "CONNECTED") && (
              <motion.div
                initial={{ opacity: 0, height: 0 }}
                animate={{ opacity: 1, height: "auto" }}
                exit={{ opacity: 0, height: 0 }}
                className="overflow-hidden"
              >
                <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-4 space-y-2">
                  <div className="flex items-center gap-2">
                    <Timer className="w-4 h-4 text-emerald-600" />
                    <span className="text-sm font-semibold text-emerald-800">Response Time (optional)</span>
                  </div>
                  <p className="text-xs text-emerald-600">
                    When did the prospect reply?
                    {watchedEditDate && watchedEditTime && <> Sent at {watchedEditTime} on {watchedEditDate}.</>}
                  </p>
                  <Input type="datetime-local" {...regEditAct("responseTime")} className="bg-white" />
                </div>
              </motion.div>
            )}
          </AnimatePresence>

          <FormField label="Notes" hint="What was discussed? Key points or next steps.">
            <Textarea
              {...regEditAct("notes")}
              placeholder="Discussed pricing concerns, agreed to send proposal..."
              className="min-h-[80px]"
            />
          </FormField>

          <div className="bg-blue-50 border border-blue-200 rounded-xl p-4 space-y-2">
            <div className="flex items-center gap-2">
              <Calendar className="w-4 h-4 text-blue-600" />
              <span className="text-sm font-semibold text-blue-800">Schedule Follow-up (optional)</span>
            </div>
            <p className="text-xs text-blue-600">Setting a date adds this to your dashboard reminders.</p>
            <Input type="date" {...regEditAct("nextFollowUpDate")} className="bg-white" />
          </div>
        </form>
      </Modal>

      {/* ── Follow-up Message Modal ── */}
      {prospect && (
        <FollowupMessageModal
          isOpen={isFollowupModalOpen}
          onClose={() => setIsFollowupModalOpen(false)}
          prospectId={id}
          prospectName={prospect.name}
          lastActivity={
            chronoActivities[0]
              ? {
                  type: chronoActivities[0].type,
                  date: formatDateInTz(String(chronoActivities[0].date), tz),
                }
              : null
          }
          onSaveToNotes={(content) => {
            setActivityValue("notes", content);
            setIsLogModalOpen(true);
          }}
        />
      )}
    </Layout>
  );
}
