import { useState } from "react";

export function useLocalStorage<T>(key: string, defaultValue: T) {
  const [value, setValue] = useState<T>(() => {
    try {
      const stored = localStorage.getItem(key);
      return stored ? (JSON.parse(stored) as T) : defaultValue;
    } catch {
      return defaultValue;
    }
  });

  const set = (next: T) => {
    localStorage.setItem(key, JSON.stringify(next));
    setValue(next);
  };

  return [value, set] as const;
}
