import { useState } from "react";
import { useGetDashboardStats } from "@workspace/api-client-react";
import { Layout } from "@/components/layout";
import { Card, Button, Badge } from "@/components/ui";
import { motion } from "framer-motion";
import {
  Users, AlertCircle, CalendarClock, Clock,
  ArrowRight, ArrowUpRight, Download, Loader2, Zap,
} from "lucide-react";
import { Link } from "wouter";
import { formatDateTimeInTz, formatDateInTz } from "@/lib/tz";
import { useTimezone } from "@/hooks/use-timezone";
import { API_BASE } from "@/lib/api";
import { useGlobalAnalytics } from "@/hooks/use-analytics";
import { ActivityTypeIcon, ActivityIcon, OutcomeBadge } from "@/components/activity-components";
import { InsightsCard } from "@/components/insights-card";
import { AIFollowupsCard } from "@/components/ai-followups-card";

export default function Dashboard() {
  const { data: stats, isLoading, isError } = useGetDashboardStats();
  const { data: analytics } = useGlobalAnalytics();
  const [isExporting, setIsExporting] = useState(false);
  const { tz } = useTimezone();

  const handleExport = async () => {
    setIsExporting(true);
    try {
      const res = await fetch(`${API_BASE}/export`);
      if (!res.ok) throw new Error("Export failed");
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `TraceCRM-Export-${new Date().toISOString().split("T")[0]}.xlsx`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      console.error("Export error:", err);
      alert("Export failed. Please try again.");
    } finally {
      setIsExporting(false);
    }
  };

  if (isLoading) {
    return (
      <Layout>
        <div className="flex items-center justify-center h-[60vh]">
          <div className="animate-spin rounded-full h-8 w-8 border-2 border-primary border-t-transparent" />
        </div>
      </Layout>
    );
  }

  if (isError || !stats) {
    return (
      <Layout>
        <div className="text-center mt-20">
          <p className="text-destructive font-medium">Failed to load dashboard statistics.</p>
        </div>
      </Layout>
    );
  }

  const statCards = [
    {
      title: "Total Prospects",
      value: stats.totalProspects,
      icon: Users,
      color: "text-blue-600",
      bg: "bg-blue-500/10",
      border: "border-blue-200/60",
      href: "/prospects",
      description: "in pipeline",
    },
    {
      title: "Pursuit Priority",
      value: stats.pursuitCount,
      icon: Zap,
      color: "text-amber-600",
      bg: "bg-amber-500/10",
      border: "border-amber-200/60",
      href: "/prospects?priority=PURSUIT",
      description: "high priority",
    },
    {
      title: "Due Today",
      value: stats.dueTodayFollowUps.length,
      icon: CalendarClock,
      color: "text-emerald-600",
      bg: "bg-emerald-500/10",
      border: "border-emerald-200/60",
      href: "/prospects?followUp=today",
      description: "follow-ups",
    },
    {
      title: "Overdue",
      value: stats.overdueFollowUps.length,
      icon: AlertCircle,
      color: "text-red-600",
      bg: "bg-red-500/10",
      border: "border-red-200/60",
      href: "/prospects?followUp=overdue",
      description: "need attention",
    },
  ];

  return (
    <Layout>
      <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="space-y-8">

        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h1 className="text-3xl font-bold text-slate-900">Dashboard</h1>
            <p className="text-muted-foreground mt-1">Your sales overview for today.</p>
          </div>
          <Button
            variant="outline"
            onClick={handleExport}
            disabled={isExporting}
            className="gap-2 w-full sm:w-auto shrink-0"
          >
            {isExporting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Download className="w-4 h-4" />}
            {isExporting ? "Exporting..." : "Export Data"}
          </Button>
        </div>

        {/* Stat Cards */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          {statCards.map((stat, i) => (
            <motion.div
              key={stat.title}
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: i * 0.08 }}
            >
              <Link href={stat.href}>
                <Card className={`p-5 border ${stat.border} hover:shadow-lg transition-all cursor-pointer group hover:scale-[1.02] active:scale-[0.99]`}>
                  <div className="flex items-start justify-between mb-3">
                    <div className={`p-2.5 rounded-xl ${stat.bg}`}>
                      <stat.icon className={`w-5 h-5 ${stat.color}`} />
                    </div>
                    <ArrowUpRight className="w-4 h-4 text-slate-300 group-hover:text-slate-500 transition-colors" />
                  </div>
                  <p className="text-3xl font-bold text-slate-900 leading-none mb-1.5">{stat.value}</p>
                  <p className="text-sm font-medium text-slate-600">{stat.title}</p>
                  <p className="text-xs text-muted-foreground mt-0.5">{stat.description}</p>
                </Card>
              </Link>
            </motion.div>
          ))}
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">

          {/* Main column — Follow-ups */}
          <div className="lg:col-span-2 space-y-5">

            {/* AI Suggestions */}
            <AIFollowupsCard />

            {/* Overdue */}
            {stats.overdueFollowUps.length > 0 && (
              <Card className="border-red-200 bg-red-50/40">
                <div className="flex items-center gap-2 px-5 py-4 border-b border-red-200/60">
                  <div className="p-1.5 bg-red-100 rounded-lg">
                    <AlertCircle className="w-4 h-4 text-red-600" />
                  </div>
                  <h2 className="text-base font-bold text-red-900">Overdue Follow-ups</h2>
                  <Badge variant="destructive" className="ml-auto">{stats.overdueFollowUps.length}</Badge>
                </div>
                <div className="p-4 space-y-2">
                  {stats.overdueFollowUps.map((item) => (
                    <FollowUpRow key={item.activityId} item={item} variant="destructive" />
                  ))}
                </div>
              </Card>
            )}

            {/* Due Today */}
            <Card>
              <div className="flex items-center gap-2 px-5 py-4 border-b">
                <div className="p-1.5 bg-amber-100 rounded-lg">
                  <CalendarClock className="w-4 h-4 text-amber-600" />
                </div>
                <h2 className="text-base font-bold">Due Today</h2>
                <Badge variant="warning" className="ml-auto">{stats.dueTodayFollowUps.length}</Badge>
              </div>
              <div className="p-4">
                {stats.dueTodayFollowUps.length === 0 ? (
                  <div className="text-center py-6 text-sm text-muted-foreground bg-slate-50 rounded-xl">
                    No follow-ups due today — great work!
                  </div>
                ) : (
                  <div className="space-y-2">
                    {stats.dueTodayFollowUps.map((item) => (
                      <FollowUpRow key={item.activityId} item={item} variant="warning" />
                    ))}
                  </div>
                )}
              </div>
            </Card>

            {/* Upcoming */}
            <Card>
              <div className="flex items-center gap-2 px-5 py-4 border-b">
                <div className="p-1.5 bg-blue-100 rounded-lg">
                  <Clock className="w-4 h-4 text-blue-600" />
                </div>
                <h2 className="text-base font-bold">Upcoming Follow-ups</h2>
                {stats.upcomingFollowUps.length > 0 && (
                  <span className="ml-auto text-sm text-muted-foreground">
                    {stats.upcomingFollowUps.length} scheduled
                  </span>
                )}
              </div>
              <div className="p-4">
                {stats.upcomingFollowUps.length === 0 ? (
                  <div className="text-center py-6 text-sm text-muted-foreground bg-slate-50 rounded-xl">
                    No upcoming follow-ups scheduled.
                  </div>
                ) : (
                  <div className="space-y-2">
                    {stats.upcomingFollowUps.slice(0, 6).map((item) => (
                      <FollowUpRow key={item.activityId} item={item} variant="default" />
                    ))}
                    {stats.upcomingFollowUps.length > 6 && (
                      <Link href="/prospects">
                        <p className="text-center text-sm text-primary font-medium pt-2 hover:underline cursor-pointer">
                          View all {stats.upcomingFollowUps.length} upcoming →
                        </p>
                      </Link>
                    )}
                  </div>
                )}
              </div>
            </Card>
          </div>

          {/* Sidebar */}
          <div className="space-y-5">
            <InsightsCard
              analytics={analytics}
              variant="violet"
              title="Engagement Insights"
              iconStrategy="index"
              emptyMessage="Log more activities to unlock insights."
            />

            {/* Recent Activity */}
            <Card>
              <div className="px-5 py-4 border-b">
                <h2 className="text-base font-bold">Recent Activity</h2>
              </div>
              <div className="p-5">
                {stats.recentActivities.length === 0 ? (
                  <p className="text-sm text-muted-foreground">No recent activity.</p>
                ) : (
                  <div className="space-y-5">
                    {stats.recentActivities.map((act, i) => (
                      <div key={act.id} className="relative pl-7">
                        {i !== stats.recentActivities.length - 1 && (
                          <div className="absolute left-3 top-6 bottom-[-20px] w-px bg-border" />
                        )}
                        <div className="absolute left-0 top-0.5">
                          <ActivityIcon type={act.type} direction={act.direction} size="sm" />
                        </div>
                        <div className="mb-0.5 flex flex-wrap items-baseline gap-1.5">
                          <span className="text-sm font-semibold text-slate-900">{act.type}</span>
                          <span className="text-xs text-muted-foreground">{formatDateTimeInTz(act.createdAt, tz)}</span>
                        </div>
                        {act.notes && (
                          <p className="text-sm text-slate-600 line-clamp-2 leading-snug">{act.notes}</p>
                        )}
                        {act.outcome && (
                          <div className="mt-1.5">
                            <OutcomeBadge outcome={act.outcome} />
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </Card>
          </div>
        </div>
      </motion.div>
    </Layout>
  );
}

/* ── Follow-up row ── */
function FollowUpRow({ item, variant }: { item: any; variant: "default" | "warning" | "destructive" }) {
  const { tz } = useTimezone();
  const dateStyle = {
    default:     "text-slate-500 text-sm",
    warning:     "text-amber-700 font-semibold text-sm",
    destructive: "text-red-700 font-bold text-sm",
  }[variant];

  return (
    <Link href={`/prospects/${item.prospectId}`}>
      <div className="flex items-center justify-between p-3 rounded-xl hover:bg-white border border-transparent hover:border-border hover:shadow-sm transition-all cursor-pointer group">
        <div className="flex items-center gap-3 min-w-0">
          <div className="bg-slate-100 group-hover:bg-white p-2 rounded-lg text-slate-400 group-hover:text-primary transition-colors shrink-0 border border-transparent group-hover:border-border">
            <ActivityTypeIcon type={item.activityType} />
          </div>
          <div className="min-w-0">
            <p className="font-semibold text-slate-900 group-hover:text-primary transition-colors truncate text-sm">
              {item.prospectName}
            </p>
            <p className="text-xs text-slate-500 truncate">
              {item.company || "No company"} · {item.activityType}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2 shrink-0 ml-2">
          <span className={dateStyle}>{formatDateInTz(item.nextFollowUpDate, tz)}</span>
          <ArrowRight className="w-3.5 h-3.5 text-slate-300 group-hover:text-primary group-hover:translate-x-0.5 transition-all" />
        </div>
      </div>
    </Link>
  );
}
