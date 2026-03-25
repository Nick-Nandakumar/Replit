import { Lightbulb, Timer, CalendarDays, Sun, TrendingUp, BarChart2 } from "lucide-react";
import { Card } from "@/components/ui";
import type { AnalyticsResult } from "@/hooks/use-analytics";
import { insightIconByIndex, insightIconByContent, type InsightIconName } from "@/lib/activity-config";

type IconVariant = "violet" | "emerald";

interface InsightIconProps {
  name: InsightIconName;
  variant: IconVariant;
}

const ICON_CLASS: Record<IconVariant, string> = {
  violet:  "text-violet-500",
  emerald: "text-emerald-500",
};

function InsightIcon({ name, variant }: InsightIconProps) {
  const cls = `w-3.5 h-3.5 ${ICON_CLASS[variant]} shrink-0 mt-0.5`;
  switch (name) {
    case "timer":    return <Timer       className={cls} />;
    case "calendar": return <CalendarDays className={cls} />;
    case "sun":      return <Sun         className={cls} />;
    case "trending": return <TrendingUp  className={cls} />;
    default:         return <BarChart2   className={cls} />;
  }
}

interface InsightsCardProps {
  analytics: AnalyticsResult | undefined;
  variant: IconVariant;
  title: string;
  iconStrategy: "index" | "content";
  emptyMessage?: string;
  noInsightsMessage?: string;
}

export function InsightsCard({
  analytics,
  variant,
  title,
  iconStrategy,
  emptyMessage = "Log more activities to unlock insights.",
  noInsightsMessage = "No patterns detected yet.",
}: InsightsCardProps) {
  const borderClass  = variant === "violet"  ? "border-violet-200/70"  : "border-emerald-200/70";
  const gradientFrom = variant === "violet"  ? "from-violet-50/60"     : "from-emerald-50/50";
  const headerBorder = variant === "violet"  ? "border-violet-200/50"  : "border-emerald-200/50";
  const iconBg       = variant === "violet"  ? "bg-violet-100"         : "bg-emerald-100";
  const iconColor    = variant === "violet"  ? "text-violet-600"       : "text-emerald-600";
  const titleColor   = variant === "violet"  ? "text-violet-900"       : "text-slate-900";
  const footerBorder = variant === "violet"  ? "border-violet-100"     : "border-emerald-100";

  const hasEnoughData = analytics && analytics.totalActivities >= 2;
  const hasInsights   = hasEnoughData && analytics.insights.length > 0;

  return (
    <Card className={`${borderClass} bg-gradient-to-b ${gradientFrom} to-transparent`}>
      <div className={`flex items-center gap-2 px-5 py-4 border-b ${headerBorder}`}>
        <div className={`p-1.5 ${iconBg} rounded-lg`}>
          <Lightbulb className={`w-4 h-4 ${iconColor}`} />
        </div>
        <h3 className={`text-sm font-bold ${titleColor}`}>{title}</h3>
      </div>
      <div className="p-5">
        {!hasEnoughData ? (
          <p className="text-sm text-muted-foreground text-center py-3 italic">{emptyMessage}</p>
        ) : !hasInsights ? (
          <p className="text-sm text-muted-foreground text-center py-3 italic">{noInsightsMessage}</p>
        ) : (
          <div className="space-y-2.5">
            {analytics.insights.map((insight, i) => {
              const iconName =
                iconStrategy === "index"
                  ? insightIconByIndex(i)
                  : insightIconByContent(insight);
              return (
                <div key={i} className="flex items-start gap-2 text-xs text-slate-700 leading-snug">
                  <InsightIcon name={iconName} variant={variant} />
                  <span>{insight}</span>
                </div>
              );
            })}
            {variant === "violet" && (
              <div className={`pt-2 border-t ${footerBorder} flex gap-4 text-xs text-muted-foreground`}>
                <span>{analytics.totalActivities} activities tracked</span>
                <span>{analytics.respondedCount} responses</span>
              </div>
            )}
          </div>
        )}
      </div>
    </Card>
  );
}
