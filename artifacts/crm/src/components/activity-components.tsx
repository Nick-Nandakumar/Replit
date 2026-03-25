import { Phone, Mail, Linkedin, Calendar, Circle, ArrowUpRight, ArrowDownLeft } from "lucide-react";
import { Badge } from "@/components/ui";

export function ActivityTypeIcon({ type }: { type: string }) {
  switch (type) {
    case "CALL":     return <Phone    className="w-4 h-4" />;
    case "EMAIL":    return <Mail     className="w-4 h-4" />;
    case "LINKEDIN": return <Linkedin className="w-4 h-4" />;
    case "MEETING":  return <Calendar className="w-4 h-4" />;
    default:         return <Circle   className="w-4 h-4" />;
  }
}

const ICON_BG: Record<string, string> = {
  CALL:     "bg-blue-100 text-blue-600",
  EMAIL:    "bg-purple-100 text-purple-600",
  MEETING:  "bg-amber-100 text-amber-600",
  LINKEDIN: "bg-sky-100 text-sky-600",
};

export function ActivityIcon({
  type,
  direction,
  size = "md",
}: {
  type: string;
  direction: string;
  size?: "sm" | "md";
}) {
  const isSm = size === "sm";
  const containerClass = isSm ? "w-6 h-6 rounded-lg" : "w-9 h-9 rounded-xl";
  const bg = ICON_BG[type] ?? "bg-slate-100 text-slate-500";

  return (
    <div className={`relative flex items-center justify-center ${containerClass} ${bg}`}>
      <ActivityTypeIcon type={type} />
      {direction === "OUTBOUND" ? (
        <ArrowUpRight
          className={`absolute -top-1 -right-1 text-emerald-500 ${isSm ? "w-2.5 h-2.5" : "w-3.5 h-3.5"}`}
        />
      ) : (
        <ArrowDownLeft
          className={`absolute -bottom-1 -left-1 text-blue-500 ${isSm ? "w-2.5 h-2.5" : "w-3.5 h-3.5"}`}
        />
      )}
    </div>
  );
}

export function OutcomeBadge({ outcome }: { outcome: string }) {
  switch (outcome) {
    case "CONNECTED":     return <Badge variant="success">Connected</Badge>;
    case "RESPONDED":     return <Badge variant="default">Responded</Badge>;
    case "NOT_INTERESTED": return <Badge variant="destructive">Not Interested</Badge>;
    case "NO_RESPONSE":   return <Badge variant="secondary">No Response</Badge>;
    default:              return null;
  }
}
