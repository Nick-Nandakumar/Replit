import { Layout } from "@/components/layout";
import { Card } from "@/components/ui";
import { Globe, CheckCircle2 } from "lucide-react";
import { useTimezone, TIMEZONE_OPTIONS } from "@/hooks/use-timezone";
import { motion } from "framer-motion";

export default function Settings() {
  const { tz, setTz, abbr } = useTimezone();

  return (
    <Layout>
      <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="max-w-2xl mx-auto space-y-8">
        <div>
          <h1 className="text-3xl font-bold text-slate-900">Settings</h1>
          <p className="text-muted-foreground mt-1">Manage your preferences.</p>
        </div>

        <Card className="divide-y divide-border/50">
          {/* Section header */}
          <div className="px-6 py-5 flex items-center gap-3">
            <div className="p-2 rounded-xl bg-blue-50">
              <Globe className="w-5 h-5 text-blue-600" />
            </div>
            <div>
              <h2 className="text-base font-semibold text-slate-900">Timezone</h2>
              <p className="text-xs text-muted-foreground mt-0.5">
                All activity times are stored in UTC and displayed in your selected timezone.
              </p>
            </div>
          </div>

          {/* Timezone picker */}
          <div className="px-6 py-5 space-y-4">
            <div className="grid grid-cols-1 gap-3">
              {TIMEZONE_OPTIONS.map((opt) => {
                const active = tz === opt.value;
                return (
                  <button
                    key={opt.value}
                    onClick={() => setTz(opt.value)}
                    className={`flex items-center justify-between px-4 py-3 rounded-xl border transition-all text-left ${
                      active
                        ? "border-primary bg-primary/5 shadow-sm"
                        : "border-border hover:border-slate-300 hover:bg-slate-50"
                    }`}
                  >
                    <div className="flex items-center gap-3">
                      <span className={`text-sm font-mono font-bold w-8 ${active ? "text-primary" : "text-slate-400"}`}>
                        {opt.abbr}
                      </span>
                      <span className={`text-sm ${active ? "font-semibold text-slate-900" : "text-slate-600"}`}>
                        {opt.label}
                      </span>
                    </div>
                    {active && <CheckCircle2 className="w-4 h-4 text-primary shrink-0" />}
                  </button>
                );
              })}
            </div>

            <div className="bg-slate-50 border border-slate-200 rounded-xl px-4 py-3">
              <p className="text-xs text-slate-500">
                <span className="font-semibold text-slate-700">Current timezone:</span>{" "}
                {TIMEZONE_OPTIONS.find((o) => o.value === tz)?.label ?? tz}{" "}
                <span className="font-mono text-primary">({abbr})</span>
              </p>
              <p className="text-xs text-slate-400 mt-1">
                This preference is saved in your browser. New activities will have their times converted to UTC
                and displayed in <strong>{abbr}</strong>.
              </p>
            </div>
          </div>
        </Card>
      </motion.div>
    </Layout>
  );
}
