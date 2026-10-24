export const THEMES = [
  { id: "sunny", label: "Sunny morning", color: "#e8f6ff" },
  { id: "mountain", label: "Mountain", color: "#e7f6ef" },
  { id: "rainy", label: "Rainy", color: "#e7f0fa" },
  { id: "coffee", label: "Coffee shop", color: "#fff1e4" },
  { id: "wildflower", label: "Wildflower", color: "#f7f0ff" },
] as const;

export type ThemeName = (typeof THEMES)[number]["id"];

const THEME_IDS = new Set<string>(THEMES.map((theme) => theme.id));

export function normalizeTheme(value: unknown): ThemeName {
  if (typeof value === "string" && THEME_IDS.has(value)) return value as ThemeName;
  return "sunny";
}

export function themeColor(value: unknown) {
  const id = normalizeTheme(value);
  return THEMES.find((theme) => theme.id === id)?.color ?? THEMES[0].color;
}
