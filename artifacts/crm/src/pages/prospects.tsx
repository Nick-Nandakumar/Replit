import { useState, useEffect } from "react";
import { useListProspects, useCreateProspect } from "@workspace/api-client-react";
import { Layout } from "@/components/layout";
import { Card, Button, Input, Select, Badge, Modal, FormField, Textarea } from "@/components/ui";
import { motion } from "framer-motion";
import { Search, Plus, Building2, Mail, Phone, Calendar as CalendarIcon, X, AlertCircle, Clock, Upload } from "lucide-react";
import { Link, useSearch } from "wouter";
import { formatDateInTz } from "@/lib/tz";
import { useTimezone } from "@/hooks/use-timezone";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { useQueryClient } from "@tanstack/react-query";
import { useToast } from "@/hooks/use-toast";
import { BulkImportModal } from "@/components/bulk-import-modal";

const prospectSchema = z.object({
  name: z.string().min(1, "Name is required"),
  company: z.string().optional(),
  phone: z.string().optional(),
  email: z.string().email("Invalid email").optional().or(z.literal("")),
  linkedinUrl: z.string().url("Invalid URL").optional().or(z.literal("")),
  priority: z.enum(["NORMAL", "PURSUIT"]),
  notes: z.string().optional(),
  pitchNotes: z.string().optional(),
});

type ProspectFormData = z.infer<typeof prospectSchema>;

function AddProspectModal({ isOpen, onClose }: { isOpen: boolean; onClose: () => void }) {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const createMutation = useCreateProspect();

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<ProspectFormData>({
    resolver: zodResolver(prospectSchema),
    defaultValues: { priority: "NORMAL" },
  });

  const onSubmit = async (data: ProspectFormData) => {
    try {
      const result = await createMutation.mutateAsync({ data });
      toast({ title: "Prospect added", description: `${result.name} has been added to your pipeline.` });
      queryClient.invalidateQueries({ queryKey: ["/api/prospects"] });
      reset();
      onClose();
    } catch (err: any) {
      toast({ title: "Error", description: err.message || "Failed to create prospect", variant: "destructive" });
    }
  };

  const handleClose = () => { reset(); onClose(); };

  return (
    <Modal
      isOpen={isOpen}
      onClose={handleClose}
      title="Add New Prospect"
      size="lg"
      footer={
        <div className="flex justify-end gap-3">
          <Button type="button" variant="outline" onClick={handleClose}>Cancel</Button>
          <Button
            type="submit"
            form="add-prospect-form"
            disabled={isSubmitting}
            className="min-w-[120px]"
          >
            {isSubmitting ? "Saving..." : "Save Prospect"}
          </Button>
        </div>
      }
    >
      <form id="add-prospect-form" onSubmit={handleSubmit(onSubmit)} className="space-y-6">
        {/* Basic Info */}
        <div className="space-y-4">
          <h3 className="text-sm font-bold text-slate-500 uppercase tracking-wider">Basic Info</h3>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <FormField label="Full Name *" error={errors.name?.message}>
              <Input {...register("name")} placeholder="Jane Doe" autoFocus />
            </FormField>
            <FormField label="Company">
              <Input {...register("company")} placeholder="Acme Corp" />
            </FormField>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <FormField label="Email" error={errors.email?.message}>
              <Input {...register("email")} type="email" placeholder="jane@example.com" />
            </FormField>
            <FormField label="Phone">
              <Input {...register("phone")} type="tel" placeholder="+1 (555) 000-0000" />
            </FormField>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <FormField label="LinkedIn URL" error={errors.linkedinUrl?.message}>
              <Input {...register("linkedinUrl")} placeholder="https://linkedin.com/in/..." />
            </FormField>
            <FormField label="Priority Level">
              <Select {...register("priority")}>
                <option value="NORMAL">Normal</option>
                <option value="PURSUIT">Pursuit (High Priority)</option>
              </Select>
            </FormField>
          </div>
        </div>

        {/* Divider */}
        <div className="border-t border-dashed" />

        {/* Notes */}
        <div className="space-y-4">
          <h3 className="text-sm font-bold text-slate-500 uppercase tracking-wider">Notes & Strategy</h3>

          <FormField
            label="Pitch Notes / Key Talking Points"
            hint="What's your angle? Key pain points, talking points to reference."
          >
            <Textarea
              {...register("pitchNotes")}
              placeholder="e.g. They struggle with manual reporting. Emphasize automation ROI..."
              className="min-h-[90px]"
            />
          </FormField>

          <FormField label="General Notes" hint="Background info, how you met, context.">
            <Textarea
              {...register("notes")}
              placeholder="Met at TechSummit 2025. Referred by Alex..."
              className="min-h-[80px]"
            />
          </FormField>
        </div>
      </form>
    </Modal>
  );
}

export default function Prospects() {
  const searchStr = useSearch();
  const params = new URLSearchParams(searchStr);
  const urlPriority = params.get("priority") as "NORMAL" | "PURSUIT" | null;
  const urlFollowUp = params.get("followUp") as "today" | "overdue" | null;

  const { tz } = useTimezone();
  const [search, setSearch] = useState("");
  const [priority, setPriority] = useState<"NORMAL" | "PURSUIT" | "ALL">(urlPriority ?? "ALL");
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [isBulkImportOpen, setIsBulkImportOpen] = useState(false);

  // Sync URL params to state on navigation
  useEffect(() => {
    if (urlPriority) setPriority(urlPriority);
  }, [urlPriority]);

  const { data: allProspects, isLoading } = useListProspects({
    search: search || undefined,
    priority: priority !== "ALL" ? priority : undefined,
  });

  // Client-side follow-up date filtering
  const today = new Date().toISOString().split("T")[0];
  const prospects = allProspects?.filter((p) => {
    if (!urlFollowUp) return true;
    const fu = p.nextFollowUpDate ? String(p.nextFollowUpDate).split("T")[0] : null;
    if (urlFollowUp === "today") return fu === today;
    if (urlFollowUp === "overdue") return fu != null && fu < today;
    return true;
  });

  const hasActiveFilter = urlFollowUp != null || priority !== "ALL" || search !== "";

  const followUpFilterLabel = urlFollowUp === "today"
    ? "Due Today"
    : urlFollowUp === "overdue"
    ? "Overdue"
    : null;

  return (
    <Layout>
      <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="space-y-6">
        {/* Header */}
        <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
          <div>
            <h1 className="text-3xl font-bold text-slate-900">Prospects</h1>
            <p className="text-muted-foreground mt-1">Manage and track your sales pipeline.</p>
          </div>
          <div className="flex gap-2 w-full sm:w-auto">
            <Button variant="outline" onClick={() => setIsBulkImportOpen(true)} className="gap-2 flex-1 sm:flex-none">
              <Upload className="w-4 h-4" /> Bulk Import
            </Button>
            <Button onClick={() => setIsAddModalOpen(true)} className="gap-2 flex-1 sm:flex-none shrink-0">
              <Plus className="w-4 h-4" /> Add Prospect
            </Button>
          </div>
        </div>

        {/* Active filter banner from dashboard */}
        {followUpFilterLabel && (
          <div className={`flex items-center gap-3 px-4 py-2.5 rounded-xl border text-sm font-medium ${
            urlFollowUp === "overdue"
              ? "bg-red-50 border-red-200 text-red-800"
              : "bg-amber-50 border-amber-200 text-amber-800"
          }`}>
            {urlFollowUp === "overdue" ? <AlertCircle className="w-4 h-4" /> : <Clock className="w-4 h-4" />}
            Showing prospects with <span className="font-bold mx-1">{followUpFilterLabel}</span> follow-ups
            <Link href="/prospects" className="ml-auto flex items-center gap-1 hover:opacity-70 transition-opacity">
              <X className="w-3.5 h-3.5" /> Clear
            </Link>
          </div>
        )}

        {/* Filters */}
        <div className="flex flex-col sm:flex-row gap-3">
          <div className="relative flex-1">
            <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 text-muted-foreground w-4 h-4 pointer-events-none" />
            <Input
              placeholder="Search by name or company..."
              className="pl-10"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
          <div className="w-full sm:w-44 shrink-0">
            <Select value={priority} onChange={(e) => setPriority(e.target.value as any)}>
              <option value="ALL">All Priorities</option>
              <option value="NORMAL">Normal</option>
              <option value="PURSUIT">Pursuit</option>
            </Select>
          </div>
        </div>

        {/* List */}
        {isLoading ? (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {[1, 2, 3, 4].map((i) => (
              <div key={i} className="h-48 rounded-2xl animate-pulse bg-slate-100 border border-border/40" />
            ))}
          </div>
        ) : prospects?.length === 0 ? (
          <Card className="p-12 text-center border-dashed">
            <div className="w-12 h-12 rounded-full bg-slate-100 flex items-center justify-center mx-auto mb-4">
              <Building2 className="w-6 h-6 text-slate-400" />
            </div>
            <h3 className="text-lg font-bold text-slate-900">No prospects found</h3>
            <p className="text-muted-foreground mt-1 mb-6 text-sm">
              {hasActiveFilter ? "No prospects match the current filters." : "Add your first prospect to get started."}
            </p>
            <Button onClick={() => setIsAddModalOpen(true)}>
              <Plus className="w-4 h-4 mr-2" /> Add Prospect
            </Button>
          </Card>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {prospects?.map((prospect, i) => (
              <motion.div
                key={prospect.id}
                initial={{ opacity: 0, scale: 0.98 }}
                animate={{ opacity: 1, scale: 1 }}
                transition={{ delay: i * 0.04 }}
              >
                <Link href={`/prospects/${prospect.id}`}>
                  <Card className="p-5 hover:shadow-lg transition-all hover:border-primary/30 cursor-pointer group h-full flex flex-col">
                    {/* Card header */}
                    <div className="flex justify-between items-start mb-3 gap-3">
                      <div className="min-w-0">
                        <h3 className="text-base font-bold text-slate-900 group-hover:text-primary transition-colors truncate">
                          {prospect.name}
                        </h3>
                        {prospect.company && (
                          <div className="flex items-center gap-1.5 text-sm text-slate-500 mt-0.5">
                            <Building2 className="w-3.5 h-3.5 shrink-0" />
                            <span className="truncate">{prospect.company}</span>
                          </div>
                        )}
                      </div>
                      {prospect.priority === "PURSUIT" ? (
                        <Badge variant="warning" className="shrink-0">Pursuit</Badge>
                      ) : (
                        <Badge variant="secondary" className="shrink-0">Normal</Badge>
                      )}
                    </div>

                    {/* Contact info — stacked, no overlap */}
                    <div className="space-y-1.5 mb-4">
                      {prospect.email && (
                        <div className="flex items-center gap-2 text-sm text-slate-600">
                          <Mail className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                          <span className="truncate">{prospect.email}</span>
                        </div>
                      )}
                      {prospect.phone && (
                        <div className="flex items-center gap-2 text-sm text-slate-600">
                          <Phone className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                          <span>{prospect.phone}</span>
                        </div>
                      )}
                    </div>

                    {/* Footer */}
                    <div className="mt-auto pt-3 border-t border-border/50 flex items-center justify-between text-xs text-slate-500 gap-2">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <CalendarIcon className="w-3.5 h-3.5 shrink-0" />
                        <span className="truncate">
                          Last: {formatDateInTz(prospect.lastActivityDate, tz) || "No activity"}
                        </span>
                      </div>
                      {prospect.nextFollowUpDate && (() => {
                        const fuDate = String(prospect.nextFollowUpDate).split("T")[0];
                        const isOverdue = fuDate < today;
                        const isDueToday = fuDate === today;
                        return (
                          <div className={`flex items-center gap-1 font-semibold shrink-0 ${
                            isOverdue ? "text-red-600" : isDueToday ? "text-amber-600" : "text-primary"
                          }`}>
                            {isOverdue ? "Overdue: " : isDueToday ? "Due today: " : "Follow-up: "}
                            {formatDateInTz(prospect.nextFollowUpDate, tz)}
                          </div>
                        );
                      })()}
                    </div>
                  </Card>
                </Link>
              </motion.div>
            ))}
          </div>
        )}
      </motion.div>

      <AddProspectModal isOpen={isAddModalOpen} onClose={() => setIsAddModalOpen(false)} />
      <BulkImportModal isOpen={isBulkImportOpen} onClose={() => setIsBulkImportOpen(false)} />
    </Layout>
  );
}
