"use client";

import { useState } from "react";

export interface SavedView {
  id: string;
  name: string;
  filters?: Record<string, string>;
}

export function useSavedViews(scope: string) {
  const [views, setViews] = useState<SavedView[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  return {
    scope,
    views,
    activeId,
    setActiveId,
    saveView: (name: string, filters?: Record<string, string>) => {
      const next: SavedView = { id: `${scope}-${Date.now()}`, name, filters };
      setViews((prev) => [...prev, next]);
      setActiveId(next.id);
    },
    deleteView: (id: string) => {
      setViews((prev) => prev.filter((v) => v.id !== id));
      if (activeId === id) setActiveId(null);
    },
  };
}
