import { useState, useEffect } from "react";
import { getStoredTz, setStoredTz, getTzAbbr, TIMEZONE_OPTIONS } from "@/lib/tz";

export { TIMEZONE_OPTIONS };

export function useTimezone() {
  const [tz, setTzState] = useState<string>(getStoredTz);

  useEffect(() => {
    const handler = () => setTzState(getStoredTz());
    window.addEventListener("tz-changed", handler);
    return () => window.removeEventListener("tz-changed", handler);
  }, []);

  const setTz = (newTz: string) => {
    setStoredTz(newTz);
    setTzState(newTz);
  };

  const abbr = getTzAbbr(tz);

  return { tz, setTz, abbr };
}
