export type Theme = "dark" | "light" | "system";

// ── CSS variable types ────────────────────────────────────────────────────────

export type ThemeVarKey =
  | "--ink-900" | "--ink-850" | "--ink-800" | "--ink-700" | "--ink-600"
  | "--line" | "--line-soft"
  | "--paper" | "--paper-dim" | "--paper-faint"
  | "--gold" | "--gold-deep"
  | "--phosphor" | "--phosphor-dim"
  | "--rose" | "--violet";

export type CustomThemeVars = Record<ThemeVarKey, string>;

export interface PresetTheme {
  id: string;
  name: string;
  emoji: string;
  vars: CustomThemeVars;
}

// ── Variable metadata for the color editor ────────────────────────────────────

export const THEME_VARS_META: Array<{ key: ThemeVarKey; label: string; group: string }> = [
  { key: "--ink-900",    label: "Background",     group: "Surfaces" },
  { key: "--ink-800",    label: "Panel",          group: "Surfaces" },
  { key: "--ink-700",    label: "Raised",         group: "Surfaces" },
  { key: "--line-soft",  label: "Border Subtle",  group: "Borders"  },
  { key: "--line",       label: "Border Strong",  group: "Borders"  },
  { key: "--paper",      label: "Text Primary",   group: "Text"     },
  { key: "--paper-dim",  label: "Text Secondary", group: "Text"     },
  { key: "--paper-faint",label: "Text Muted",     group: "Text"     },
  { key: "--gold",       label: "Accent",         group: "Accent"   },
  { key: "--gold-deep",  label: "Accent Dark",    group: "Accent"   },
  { key: "--phosphor",   label: "Live / Running", group: "Status"   },
  { key: "--rose",       label: "Alert / Error",  group: "Status"   },
];

export const ALL_VAR_KEYS: ThemeVarKey[] = [
  "--ink-900", "--ink-850", "--ink-800", "--ink-700", "--ink-600",
  "--line", "--line-soft",
  "--paper", "--paper-dim", "--paper-faint",
  "--gold", "--gold-deep",
  "--phosphor", "--phosphor-dim",
  "--rose", "--violet",
];

// ── Preset themes ─────────────────────────────────────────────────────────────

export const PRESET_THEMES: PresetTheme[] = [
  {
    id: "founder-dark",
    name: "Founder Dark",
    emoji: "🖤",
    vars: {
      "--ink-900": "#0a0b0e", "--ink-850": "#0e1014", "--ink-800": "#13161c",
      "--ink-700": "#1b1f27", "--ink-600": "#262b36",
      "--line": "#2c3240",   "--line-soft": "#1e232c",
      "--paper": "#ece4d4",  "--paper-dim": "#9aa0ab", "--paper-faint": "#5d636e",
      "--gold": "#e8b04b",   "--gold-deep": "#c4892b",
      "--phosphor": "#5fe3a1", "--phosphor-dim": "#2f8d63",
      "--rose": "#ff7a6b",   "--violet": "#b69cff",
    },
  },
  {
    id: "midnight",
    name: "Midnight",
    emoji: "🌙",
    vars: {
      "--ink-900": "#050508", "--ink-850": "#08080d", "--ink-800": "#0d0d14",
      "--ink-700": "#14142a", "--ink-600": "#1c1c38",
      "--line": "#252548",   "--line-soft": "#1a1a35",
      "--paper": "#e8e0f8",  "--paper-dim": "#8a82aa", "--paper-faint": "#4e4868",
      "--gold": "#b69cff",   "--gold-deep": "#7c5ce8",
      "--phosphor": "#5fe3a1", "--phosphor-dim": "#2f8d63",
      "--rose": "#ff7a6b",   "--violet": "#e0b0ff",
    },
  },
  {
    id: "ocean",
    name: "Ocean",
    emoji: "🌊",
    vars: {
      "--ink-900": "#020d18", "--ink-850": "#041525", "--ink-800": "#071e32",
      "--ink-700": "#0c2840", "--ink-600": "#133350",
      "--line": "#1c4060",   "--line-soft": "#143050",
      "--paper": "#d8eaf8",  "--paper-dim": "#78a8c8", "--paper-faint": "#3c6882",
      "--gold": "#4dc8ff",   "--gold-deep": "#1a96cc",
      "--phosphor": "#5fe3a1", "--phosphor-dim": "#2f8d63",
      "--rose": "#ff7a6b",   "--violet": "#b69cff",
    },
  },
  {
    id: "forest",
    name: "Forest",
    emoji: "🌲",
    vars: {
      "--ink-900": "#040d08", "--ink-850": "#071510", "--ink-800": "#0a1e14",
      "--ink-700": "#0f2a1c", "--ink-600": "#163527",
      "--line": "#1e4232",   "--line-soft": "#163228",
      "--paper": "#d8f0e4",  "--paper-dim": "#78a88c", "--paper-faint": "#3d6850",
      "--gold": "#5fe3a1",   "--gold-deep": "#2f8d63",
      "--phosphor": "#a8e86c", "--phosphor-dim": "#5a9e32",
      "--rose": "#ff7a6b",   "--violet": "#b69cff",
    },
  },
  {
    id: "crimson",
    name: "Crimson",
    emoji: "🔴",
    vars: {
      "--ink-900": "#0e0505", "--ink-850": "#140808", "--ink-800": "#1c0c0c",
      "--ink-700": "#281212", "--ink-600": "#341818",
      "--line": "#422020",   "--line-soft": "#331818",
      "--paper": "#f8e8e8",  "--paper-dim": "#b87a7a", "--paper-faint": "#7a4a4a",
      "--gold": "#ff6b6b",   "--gold-deep": "#cc3333",
      "--phosphor": "#5fe3a1", "--phosphor-dim": "#2f8d63",
      "--rose": "#ffaa44",   "--violet": "#b69cff",
    },
  },
  {
    id: "slate",
    name: "Slate",
    emoji: "🩶",
    vars: {
      "--ink-900": "#0a0c10", "--ink-850": "#10131a", "--ink-800": "#171b24",
      "--ink-700": "#1f2433", "--ink-600": "#282e40",
      "--line": "#32394e",   "--line-soft": "#262d40",
      "--paper": "#dde4f0",  "--paper-dim": "#8891a8", "--paper-faint": "#505870",
      "--gold": "#7eb8f8",   "--gold-deep": "#4a88cc",
      "--phosphor": "#5fe3a1", "--phosphor-dim": "#2f8d63",
      "--rose": "#ff7a6b",   "--violet": "#b69cff",
    },
  },
  {
    id: "warm-light",
    name: "Warm Light",
    emoji: "☀️",
    vars: {
      "--ink-900": "#faf7f0", "--ink-850": "#f2ece0", "--ink-800": "#e9e0d0",
      "--ink-700": "#ddd3bf", "--ink-600": "#cfc3a8",
      "--line": "#c8b896",   "--line-soft": "#ddd0bb",
      "--paper": "#1c1710",  "--paper-dim": "#4a4030", "--paper-faint": "#847262",
      "--gold": "#c4892b",   "--gold-deep": "#a06820",
      "--phosphor": "#2f8d63", "--phosphor-dim": "#1a5a40",
      "--rose": "#cc3333",   "--violet": "#7c5ce8",
    },
  },
  {
    id: "retro-neo-brutalist",
    name: "Retro-Neo Brutalist",
    emoji: "📼",
    vars: {
      "--ink-900": "#f4efdc", "--ink-850": "#ebe2c5", "--ink-800": "#fffaf0",
      "--ink-700": "#f6d84a", "--ink-600": "#e7c72f",
      "--line": "#171717",   "--line-soft": "#4a453c",
      "--paper": "#171717",  "--paper-dim": "#403b32", "--paper-faint": "#716858",
      "--gold": "#1557ff",   "--gold-deep": "#0036b8",
      "--phosphor": "#00a86b", "--phosphor-dim": "#006a45",
      "--rose": "#f0442f",   "--violet": "#8b3dff",
    },
  },
  {
    id: "coffee",
    name: "Coffee",
    emoji: "☕",
    vars: {
      "--ink-900": "#0e0905", "--ink-850": "#150e07", "--ink-800": "#1e140a",
      "--ink-700": "#281c10", "--ink-600": "#332415",
      "--line": "#402e1c",   "--line-soft": "#332415",
      "--paper": "#f0e8d8",  "--paper-dim": "#a89070", "--paper-faint": "#6a5040",
      "--gold": "#d4952a",   "--gold-deep": "#a86c18",
      "--phosphor": "#5fe3a1", "--phosphor-dim": "#2f8d63",
      "--rose": "#ff7a6b",   "--violet": "#b69cff",
    },
  },
];

// ── Storage ───────────────────────────────────────────────────────────────────

const THEME_KEY    = "founder.theme";
const CUSTOM_KEY   = "founder.custom-theme";

export function getStoredTheme(): Theme {
  return (localStorage.getItem(THEME_KEY) as Theme) ?? "dark";
}

export function applyTheme(theme: Theme) {
  const html = document.documentElement;
  html.classList.remove("theme-light", "theme-dark");
  if (theme === "light") html.classList.add("theme-light");
  else if (theme === "dark") html.classList.add("theme-dark");
}

export function saveTheme(theme: Theme) {
  localStorage.setItem(THEME_KEY, theme);
  applyTheme(theme);
}

// ── Custom theme (CSS variable overrides) ─────────────────────────────────────

export function getCustomTheme(): (PresetTheme & { isCustom?: boolean }) | null {
  try {
    const raw = localStorage.getItem(CUSTOM_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export function applyCustomTheme(vars: Partial<CustomThemeVars>) {
  const root = document.documentElement;
  Object.entries(vars).forEach(([k, v]) => {
    if (v) root.style.setProperty(k, v as string);
  });
}

export function clearCustomTheme() {
  const root = document.documentElement;
  ALL_VAR_KEYS.forEach(k => root.style.removeProperty(k));
  localStorage.removeItem(CUSTOM_KEY);
}

export function saveCustomTheme(theme: PresetTheme & { isCustom?: boolean }) {
  localStorage.setItem(CUSTOM_KEY, JSON.stringify(theme));
  applyCustomTheme(theme.vars);
}

/** Read the current live value of a CSS var (considers inline styles + classes + :root) */
export function readVar(key: ThemeVarKey): string {
  return getComputedStyle(document.documentElement).getPropertyValue(key).trim();
}
