import React, { createContext, useContext, useEffect, useState } from "react";

/** What the person picked. Dark is the default. */
export type ThemePreference = "light" | "dark";
type Theme = "light" | "dark";

interface ThemeContextType {
  /** The theme actually showing right now. */
  theme: Theme;
  preference: ThemePreference;
  setPreference: (p: ThemePreference) => void;
  toggleTheme: () => void;
  switchable: boolean;
}

const ThemeContext = createContext<ThemeContextType | undefined>(undefined);
const KEY = "tp-theme"; // new key: an older saved "light" or "auto" no longer overrides the dark default

function readPreference(): ThemePreference {
  try {
    const v = localStorage.getItem(KEY);
    if (v === "light") return "light";
  } catch { /* storage can be blocked */ }
  return "dark"; // default, and what anyone who had "Auto" saved now gets
}

export function ThemeProvider({ children }: { children: React.ReactNode; defaultTheme?: Theme; switchable?: boolean }) {
  const [preference, setPref] = useState<ThemePreference>(readPreference);
  const [theme, setTheme] = useState<Theme>(readPreference);

  useEffect(() => { setTheme(preference); }, [preference]);

  useEffect(() => {
    const root = document.documentElement;
    root.classList.toggle("dark", theme === "dark");
    root.style.colorScheme = theme;
    document.querySelector('meta[name="theme-color"]')?.setAttribute("content", theme === "dark" ? "#14160f" : "#1d2128");
  }, [theme]);

  const setPreference = (p: ThemePreference) => {
    setPref(p);
    try { localStorage.setItem(KEY, p); } catch { /* ignore */ }
  };

  return (
    <ThemeContext.Provider value={{ theme, preference, setPreference, toggleTheme: () => setPreference(theme === "dark" ? "light" : "dark"), switchable: true }}>
      {children}
    </ThemeContext.Provider>
  );
}

export function useTheme() {
  const context = useContext(ThemeContext);
  if (!context) throw new Error("useTheme must be used within ThemeProvider");
  return context;
}
