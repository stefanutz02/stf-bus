import { useSyncExternalStore } from 'react';

// Favorite salvate local pe telefon (fără cont).
const KEY = 'stfbus.favorites';
interface Favs {
  stops: number[];
  lines: number[];
}

let favs: Favs = load();
const listeners = new Set<() => void>();

function load(): Favs {
  try {
    const f = JSON.parse(localStorage.getItem(KEY) ?? '{}');
    return { stops: Array.isArray(f.stops) ? f.stops : [], lines: Array.isArray(f.lines) ? f.lines : [] };
  } catch {
    return { stops: [], lines: [] };
  }
}

function save(next: Favs) {
  favs = next;
  localStorage.setItem(KEY, JSON.stringify(next));
  listeners.forEach((l) => l());
}

export function useFavorites() {
  const f = useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => favs,
  );
  return {
    ...f,
    isStop: (id: number) => f.stops.includes(id),
    isLine: (id: number) => f.lines.includes(id),
    toggleStop: (id: number) => save({ ...favs, stops: favs.stops.includes(id) ? favs.stops.filter((x) => x !== id) : [...favs.stops, id] }),
    toggleLine: (id: number) => save({ ...favs, lines: favs.lines.includes(id) ? favs.lines.filter((x) => x !== id) : [...favs.lines, id] }),
  };
}
