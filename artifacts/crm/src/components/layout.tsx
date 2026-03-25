import { Link, useLocation } from "wouter";
import { LayoutDashboard, Users, Zap, Settings } from "lucide-react";
import { cn } from "@/lib/utils";
import { useTimezone } from "@/hooks/use-timezone";

const NAV_ITEMS = [
  { href: "/",           label: "Dashboard", icon: LayoutDashboard },
  { href: "/prospects",  label: "Prospects",  icon: Users },
  { href: "/settings",   label: "Settings",   icon: Settings },
];

export function Layout({ children }: { children: React.ReactNode }) {
  const [location] = useLocation();
  const { abbr } = useTimezone();

  return (
    <div className="flex min-h-screen bg-background text-foreground selection:bg-primary/20">
      {/* Sidebar */}
      <aside className="w-64 border-r border-border/50 bg-card/50 backdrop-blur-xl flex flex-col hidden md:flex sticky top-0 h-screen">
        <div className="h-16 flex items-center px-6 border-b border-border/50">
          <div className="flex items-center gap-2 text-primary">
            <div className="bg-gradient-to-tr from-primary to-blue-400 p-1.5 rounded-xl shadow-sm">
              <Zap className="w-5 h-5 text-white fill-white" />
            </div>
            <span className="font-display font-bold text-xl tracking-tight text-slate-900">TraceCRM</span>
          </div>
        </div>

        <nav className="flex-1 p-4 space-y-1.5">
          <div className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-4 px-2 mt-4">Menu</div>
          {NAV_ITEMS.map((item) => {
            const isActive = location === item.href || (item.href !== "/" && location.startsWith(item.href));
            return (
              <Link key={item.href} href={item.href} className={cn(
                "flex items-center gap-3 px-3 py-2.5 rounded-xl font-medium transition-all duration-200 group",
                isActive
                  ? "bg-primary text-primary-foreground shadow-sm shadow-primary/20"
                  : "text-slate-600 hover:bg-secondary hover:text-slate-900"
              )}>
                <item.icon className={cn("w-5 h-5", isActive ? "text-primary-foreground" : "text-slate-400 group-hover:text-primary")} />
                {item.label}
              </Link>
            );
          })}
        </nav>

        <div className="p-4 border-t border-border/50 space-y-2">
          <div className="flex items-center gap-3 px-3 py-2 text-sm font-medium text-slate-600">
            <div className="w-8 h-8 rounded-full bg-gradient-to-tr from-indigo-500 to-purple-500 flex items-center justify-center text-white shadow-sm font-bold">
              JS
            </div>
            <div className="min-w-0">
              <p className="truncate">John Sales</p>
              <p className="text-xs text-muted-foreground font-mono">{abbr}</p>
            </div>
          </div>
        </div>
      </aside>

      {/* Main Content */}
      <main className="flex-1 flex flex-col min-w-0">
        {/* Mobile Header */}
        <header className="h-16 md:hidden flex items-center justify-between px-4 border-b border-border bg-card sticky top-0 z-30">
          <div className="flex items-center gap-2 text-primary">
            <Zap className="w-5 h-5 fill-current" />
            <span className="font-display font-bold text-lg text-slate-900">TraceCRM</span>
          </div>
          <nav className="flex gap-4">
            {NAV_ITEMS.map((item) => (
              <Link key={item.href} href={item.href} className={cn(
                "text-sm font-medium",
                location === item.href ? "text-primary" : "text-slate-500"
              )}>
                {item.label}
              </Link>
            ))}
          </nav>
        </header>

        <div className="flex-1 p-4 md:p-8 max-w-7xl mx-auto w-full">
          {children}
        </div>
      </main>
    </div>
  );
}
