import { useState, useCallback } from "react";
import { API_BASE } from "@/lib/api";

export interface AIFollowup {
  prospectId:      number;
  name:            string;
  company:         string | null;
  priority:        string;
  reason:          string;
  suggestedAction: "CALL" | "EMAIL" | "LINKEDIN" | "MEETING" | string;
  urgencyLevel:    "HIGH" | "MEDIUM" | "LOW";
}

export function useAIFollowups() {
  const [data, setData]           = useState<AIFollowup[] | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError]         = useState<string | null>(null);

  const load = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const res = await fetch(`${API_BASE}/ai/followups`);
      if (!res.ok) throw new Error("Server error — try again");
      const json = await res.json();
      setData(Array.isArray(json) ? json : []);
    } catch (err: any) {
      setError(err?.message ?? "Failed to load recommendations");
    } finally {
      setIsLoading(false);
    }
  }, []);

  return { data, isLoading, error, load };
}
