import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function formatDate(dateString: string | null | undefined): string {
  if (!dateString) return "";
  const date = new Date(dateString);
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  }).format(date);
}

export function formatDateTime(dateString: string | null | undefined): string {
  if (!dateString) return "";
  const date = new Date(dateString);
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  }).format(date);
}

export function formatResponseDuration(
  sentDate: string,
  sentTime: string | null | undefined,
  responseTime: string,
): string | null {
  try {
    const sentStr = sentTime ? `${sentDate}T${sentTime}` : `${sentDate}T00:00`;
    const sent = new Date(sentStr);
    const responded = new Date(responseTime);
    if (isNaN(sent.getTime()) || isNaN(responded.getTime())) return null;
    const diffMs = responded.getTime() - sent.getTime();
    if (diffMs < 0) return null;
    const totalMins = Math.round(diffMs / 60000);
    if (totalMins < 60) return `${totalMins}m`;
    const hours = Math.floor(totalMins / 60);
    const mins = totalMins % 60;
    if (hours < 24) return mins > 0 ? `${hours}h ${mins}m` : `${hours}h`;
    const days = Math.floor(hours / 24);
    const remH = hours % 24;
    return remH > 0 ? `${days}d ${remH}h` : `${days}d`;
  } catch {
    return null;
  }
}

export function formatResponseTimestamp(responseTime: string): string {
  try {
    const d = new Date(responseTime);
    if (isNaN(d.getTime())) return responseTime;
    return d.toLocaleString("en-US", {
      month: "short",
      day: "numeric",
      year: "numeric",
      hour: "numeric",
      minute: "2-digit",
      hour12: true,
    });
  } catch {
    return responseTime;
  }
}
