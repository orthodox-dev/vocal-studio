import { useState } from "react";
import { SPICE_STATUS } from "@/lib/spice";
import { useStore } from "@/lib/store";
import { THEMES, type ThemeName } from "@/lib/themes";
import { Button } from "@/components/ui";

export function SettingsScreen() {
  const settings = useStore((s) => s.settings);
  const setSettings = useStore((s) => s.setSettings);
  const reset = useStore((s) => s.reset);
  const [armed, setArmed] = useState(false);
  const volume = settings.volume ?? 0.35;

  return (
    <div className="px-4 pt-6 md:px-10 md:pt-10">
      <h1 className="font-display text-4xl leading-tight md:text-5xl">Settings</h1>
      <p className="mt-2 max-w-prose text-sm text-muted">
        Everything stays in this browser. There is no account and no upload.
      </p>

      <section className="mt-8 border-t border-line">
        <div className="flex items-center justify-between gap-4 border-b border-line py-4">
          <div>
            <p className="font-medium">Reference tone</p>
            <p className="text-sm text-muted">Plays with the take. Use headphones so the mic doesn’t score the speaker.</p>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={settings.reference}
            onClick={() => setSettings({ reference: !settings.reference })}
            className={`min-h-11 min-w-16 rounded-full px-4 text-sm font-medium ${settings.reference ? "bg-primary text-ink" : "bg-surface-2 text-muted"}`}
          >
            {settings.reference ? "On" : "Off"}
          </button>
        </div>

        <label className="flex items-center justify-between gap-4 border-b border-line py-4">
          <span>
            <span className="block font-medium">Theme</span>
            <span className="block text-sm text-muted">Saved on this device.</span>
          </span>
          <select
            aria-label="Theme"
            className="min-h-11 rounded-full border border-line bg-surface px-4 text-sm font-medium"
            value={settings.theme}
            onChange={(event) => setSettings({ theme: event.target.value as ThemeName })}
          >
            {THEMES.map((theme) => (
              <option key={theme.id} value={theme.id}>
                {theme.label}
              </option>
            ))}
          </select>
        </label>

        <label className="block border-b border-line py-4">
          <span className="flex items-baseline justify-between gap-3">
            <span className="font-medium">Volume</span>
            <span className="tabular-nums text-sm text-muted">{Math.round(volume * 100)}%</span>
          </span>
          <p className="mt-1 text-sm text-muted">How loud a sampled line and the practice tone play.</p>
          <input
            className="mt-3 w-full"
            type="range"
            min={0}
            max={1}
            step={0.05}
            aria-valuetext={`${Math.round(volume * 100)} percent`}
            value={volume}
            onChange={(event) => setSettings({ volume: Number(event.target.value) })}
          />
        </label>

        <label className="block border-b border-line py-4">
          <span className="flex items-baseline justify-between gap-3">
            <span className="font-medium">Confidence gate</span>
            <span className="tabular-nums text-sm text-muted">{settings.confidence.toFixed(2)}</span>
          </span>
          <p className="mt-1 text-sm text-muted">Frames quieter than this, in clarity, are dropped from the score.</p>
          <input
            className="mt-3 w-full"
            type="range"
            min={0.35}
            max={0.85}
            step={0.05}
            value={settings.confidence}
            onChange={(event) => setSettings({ confidence: Number(event.target.value) })}
          />
        </label>

        <label className="block border-b border-line py-4">
          <span className="flex items-baseline justify-between gap-3">
            <span className="font-medium">Concert A</span>
            <span className="tabular-nums text-sm text-muted">{settings.a4} Hz</span>
          </span>
          <p className="mt-1 text-sm text-muted">Targets and note names follow this. 440 is the default.</p>
          <input
            className="mt-3 w-full"
            type="range"
            min={432}
            max={446}
            step={1}
            value={settings.a4}
            onChange={(event) => setSettings({ a4: Number(event.target.value) })}
          />
        </label>
      </section>

      <section className="mt-8">
        <h2 className="font-display text-2xl">Pitch engine</h2>
        <p className="mt-2 max-w-prose text-sm text-muted">{SPICE_STATUS.reason}</p>
      </section>

      <section className="mt-8">
        <h2 className="font-display text-2xl">History on this device</h2>
        <p className="mt-2 text-sm text-muted">Erases takes, range sweeps, captured lines, the voice label, and these settings.</p>
        <div className="mt-4 flex flex-wrap gap-2">
          {armed ? (
            <>
              <Button
                variant="clay"
                onClick={() => {
                  reset();
                  setArmed(false);
                }}
              >
                Erase everything
              </Button>
              <Button variant="quiet" onClick={() => setArmed(false)}>
                Keep it
              </Button>
            </>
          ) : (
            <Button variant="quiet" onClick={() => setArmed(true)}>
              Erase local history
            </Button>
          )}
        </div>
      </section>
    </div>
  );
}
