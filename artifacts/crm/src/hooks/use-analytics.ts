import { useQuery } from "@tanstack/react-query";
import { API_BASE } from "@/lib/api";

export interface AnalyticsResult {
  bestDayOfWeek: string | null;
  bestTimeToReach: string | null;
  responseWindow: string | null;
  responseRate: number | null;
  avgResponseMins: number | null;
  totalActivities: number;
  respondedCount: number;
  insights: string[];
}

async function fetchAnalytics(url: string): Promise<AnalyticsResult> {
  const res = await fetch(url);
  if (!res.ok) throw new Error("Failed to fetch analytics");
  return res.json();
}

export function useGlobalAnalytics() {
  return useQuery<AnalyticsResult>({
    queryKey: ["analytics", "global"],
    queryFn: () => fetchAnalytics(`${API_BASE}/analytics`),
    staleTime: 1000 * 60 * 5,
  });
}

export function useProspectAnalytics(prospectId: number) {
  return useQuery<AnalyticsResult>({
    queryKey: ["analytics", "prospect", prospectId],
    queryFn: () => fetchAnalytics(`${API_BASE}/analytics/prospect/${prospectId}`),
    staleTime: 1000 * 60 * 2,
    enabled: prospectId > 0,
  });
}
