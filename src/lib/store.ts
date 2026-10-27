import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";
import type { ExerciseType, Level } from "@/lib/exercises";
import { normalizeTheme, type ThemeName } from "@/lib/themes";
import type { TargetNote } from "@/lib/music";
import type { NoteScore } from "@/lib/score";
import type { Meter } from "@/lib/notation";
import type { VoiceProfile } from "@/lib/voice";

export type { ThemeName } from "@/lib/themes";

export type Settings = {
  confidence: number;
  reference: boolean;
  theme: ThemeName;
  a4: number;
  volume: number;
};

export type Session = {
  id: string;
  exerciseId: string;
  exerciseName: string;
  exerciseType: ExerciseType;
  level: Level;
  date: string;
  day: string;
  score: number;
  maeCents: number;
  passRate: number;
  notesAttempted: number;
  noteCount: number;
  perNote: NoteScore[];
  series: { t: number; cents: number }[];
  lowestHz: number | null;
  highestHz: number | null;
  empty: boolean;
  sample: boolean;
};

export type RangeLog = {
  id: string;
  date: string;
  day: string;
  lowestHz: number;
  highestHz: number;
  tessituraHz: number;
};

export type Dictation = {
  id: string;
  title: string;
  created: string;
  notes: TargetNote[];
  meter?: Meter;
  bpm?: number;
};

type State = {
  hydrated: boolean;
  settings: Settings;
  sessions: Session[];
  rangeLogs: RangeLog[];
  dictations: Dictation[];
  voice: VoiceProfile | null;
  setSettings: (patch: Partial<Settings>) => void;
  setVoice: (voice: VoiceProfile | null) => void;
  addSession: (session: Session) => void;
  addRange: (entry: RangeLog) => void;
  addDictation: (entry: Dictation) => void;
  updateDictation: (id: string, patch: Partial<Pick<Dictation, "title" | "notes" | "meter" | "bpm">>) => void;
  removeDictation: (id: string) => void;
  reset: () => void;
};

const defaultSettings: Settings = {
  confidence: 0.5,
  reference: true,
  theme: "sunny",
  a4: 440,
  volume: 0.35,
};

const memory = {
  getItem: (name: string) => {
    if (typeof window === "undefined") return null;
    return window.localStorage.getItem(name);
  },
  setItem: (name: string, value: string) => {
    if (typeof window === "undefined") return;
    window.localStorage.setItem(name, value);
  },
  removeItem: (name: string) => {
    if (typeof window === "undefined") return;
    window.localStorage.removeItem(name);
  },
};

export const useStore = create<State>()(
  persist(
    (set) => ({
      hydrated: false,
      settings: defaultSettings,
      sessions: [],
      rangeLogs: [],
      dictations: [],
      voice: null,
      setSettings: (patch) => set((s) => ({ settings: { ...s.settings, ...patch } })),
      setVoice: (voice) => set({ voice }),
      addSession: (session) =>
        set((s) => ({ sessions: [session, ...s.sessions].slice(0, 200) })),
      addRange: (entry) => set((s) => ({ rangeLogs: [entry, ...s.rangeLogs].slice(0, 400) })),
      addDictation: (entry) =>
        set((s) => ({ dictations: [entry, ...s.dictations].slice(0, 40) })),
      updateDictation: (id, patch) =>
        set((s) => ({
          dictations: s.dictations.map((d) => (d.id === id ? { ...d, ...patch } : d)),
        })),
      removeDictation: (id) =>
        set((s) => ({ dictations: s.dictations.filter((d) => d.id !== id) })),
      reset: () =>
        set({
          settings: defaultSettings,
          sessions: [],
          rangeLogs: [],
          dictations: [],
          voice: null,
        }),
    }),
    {
      name: "cantara-v1",
      skipHydration: true,
      storage: createJSONStorage(() => memory),
      partialize: (s) => ({
        settings: s.settings,
        sessions: s.sessions,
        rangeLogs: s.rangeLogs,
        dictations: s.dictations,
        voice: s.voice,
      }),
      merge: (persistedState, currentState) => {
        const saved = (persistedState ?? {}) as Partial<State>;
        return {
          ...currentState,
          ...saved,
          settings: {
            ...defaultSettings,
            ...saved.settings,
            theme: normalizeTheme(saved.settings?.theme),
          },
        };
      },
    },
  ),
);

export function streakCount(days: string[]) {
  const set = new Set(days);
  const cursor = new Date();
  const key = (d: Date) => {
    const m = String(d.getMonth() + 1).padStart(2, "0");
    const day = String(d.getDate()).padStart(2, "0");
    return `${d.getFullYear()}-${m}-${day}`;
  };
  if (!set.has(key(cursor))) cursor.setDate(cursor.getDate() - 1);
  let n = 0;
  while (set.has(key(cursor))) {
    n++;
    cursor.setDate(cursor.getDate() - 1);
  }
  return n;
}
