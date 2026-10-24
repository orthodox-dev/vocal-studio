import { Link, useRouterState } from "@tanstack/react-router";
import { AudioLines, Home, LineChart, Mic, Settings } from "lucide-react";
import { useEffect, type ReactNode } from "react";
import { cn } from "@/lib/cn";
import { useStore } from "@/lib/store";
import { normalizeTheme, themeColor } from "@/lib/themes";

const NAV = [
  { to: "/", label: "Home", icon: Home },
  { to: "/library", label: "Library", icon: AudioLines },
  { to: "/capture", label: "Capture", icon: Mic },
  { to: "/progress", label: "Progress", icon: LineChart },
  { to: "/settings", label: "Settings", icon: Settings },
] as const;

export function Shell({ children }: { children: ReactNode }) {
  const theme = useStore((s) => s.settings.theme);
  const path = useRouterState({ select: (s) => s.location.pathname });

  useEffect(() => {
    const pending = useStore.persist.rehydrate();
    void Promise.resolve(pending).finally(() => {
      useStore.setState({ hydrated: true });
    });
  }, []);

  useEffect(() => {
    const name = normalizeTheme(theme);
    if (name !== theme) {
      useStore.getState().setSettings({ theme: name });
      return;
    }
    document.documentElement.dataset.theme = name;
    document.querySelector('meta[name="theme-color"]')?.setAttribute("content", themeColor(name));
  }, [theme]);

  return (
    <div className="min-h-dvh bg-bg text-fg">
      <div className="mx-auto flex w-full max-w-6xl">
        <aside className="sticky top-0 hidden h-dvh w-56 shrink-0 flex-col border-r border-line px-4 py-8 md:flex">
          <Link to="/" className="px-3">
            <p className="font-display text-3xl italic leading-none">Cantara</p>
            <p className="mt-2 text-sm text-muted">Vocal studio</p>
          </Link>
          <nav className="mt-10 flex flex-col gap-1">
            {NAV.map((item) => {
              const active = item.to === "/" ? path === "/" : path.startsWith(item.to);
              const Icon = item.icon;
              return (
                <Link
                  key={item.to}
                  to={item.to}
                  className={cn(
                    "flex min-h-11 items-center gap-3 rounded-2xl px-3 text-sm font-medium",
                    active ? "bg-surface-2 text-fg" : "text-muted",
                  )}
                >
                  <Icon className="h-5 w-5" aria-hidden />
                  {item.label}
                </Link>
              );
            })}
          </nav>
          <p className="mt-auto px-3 text-sm text-muted">Audio never leaves this device.</p>
        </aside>
        <div className="min-w-0 flex-1 pb-28 md:pb-12">
          <main id="main">{children}</main>
        </div>
      </div>
      <nav className="tabbar fixed inset-x-0 bottom-0 z-20 border-t border-line bg-bg md:hidden">
        <ul className="mx-auto flex max-w-lg items-stretch justify-between px-1 pt-1">
          {NAV.map((item) => {
            const active = item.to === "/" ? path === "/" : path.startsWith(item.to);
            const Icon = item.icon;
            return (
              <li key={item.to} className="flex-1">
                <Link
                  to={item.to}
                  className={cn(
                    "flex min-h-11 flex-col items-center justify-center gap-0.5 text-xs",
                    active ? "text-primary" : "text-muted",
                  )}
                >
                  <Icon className="h-5 w-5" aria-hidden />
                  {item.label}
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>
    </div>
  );
}
