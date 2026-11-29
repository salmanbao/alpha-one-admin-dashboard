"use client";

import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { X } from "lucide-react";
import { Button } from "../ui/button";
import { cn } from "../../lib/utils";

const PREFIX = "pfaas:selection:";

export function useRowSelection(scope: string, availableIds: string[]) {
  const storageKey = `${PREFIX}${scope}`;
  const [rawSelected, setRawSelected] = useState<Set<string>>(() => {
    if (typeof window === "undefined") return new Set();
    try {
      const saved = window.localStorage.getItem(storageKey);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) return new Set(parsed.map(String));
      }
    } catch {
      /* ignore */
    }
    return new Set();
  });

  const availableSet = useMemo(() => new Set(availableIds), [availableIds]);

  const selectedIds = useMemo(() => {
    const next = new Set<string>();
    rawSelected.forEach((id) => {
      if (availableSet.has(id)) next.add(id);
    });
    return next;
  }, [rawSelected, availableSet]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    try {
      window.localStorage.setItem(
        storageKey,
        JSON.stringify(Array.from(selectedIds)),
      );
    } catch {
      /* ignore */
    }
  }, [storageKey, selectedIds]);

  const isSelected = useCallback(
    (id: string) => selectedIds.has(id),
    [selectedIds],
  );

  const isAllSelected = useCallback(
    (ids: string[]) => ids.length > 0 && ids.every((id) => selectedIds.has(id)),
    [selectedIds],
  );

  const toggle = useCallback((id: string) => {
    setRawSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }, []);

  const toggleAll = useCallback((ids: string[]) => {
    setRawSelected((prev) => {
      const allIn = ids.length > 0 && ids.every((id) => prev.has(id));
      const next = new Set(prev);
      if (allIn) {
        ids.forEach((id) => next.delete(id));
      } else {
        ids.forEach((id) => next.add(id));
      }
      return next;
    });
  }, []);

  const clear = useCallback(() => {
    setRawSelected(new Set());
  }, []);

  return {
    selectedIds,
    count: selectedIds.size,
    isSelected,
    isAllSelected,
    toggle,
    toggleAll,
    clear,
  };
}

export function BulkActionsBar({
  count,
  total,
  onClear,
  children,
  className,
}: {
  count: number;
  total?: number;
  onClear: () => void;
  children?: ReactNode;
  className?: string;
}) {
  if (count <= 0) return null;
  return (
    <div
      role="status"
      aria-live="polite"
      className={cn(
        "flex flex-wrap items-center justify-between gap-3 rounded-lg border border-primary/30 bg-primary/5 px-4 py-2.5",
        className,
      )}
    >
      <div className="flex items-center gap-2 text-xs font-medium text-foreground">
        <span>
          {count} selected
          {typeof total === "number" ? ` of ${total}` : ""}
        </span>
        <Button
          type="button"
          size="sm"
          variant="ghost"
          className="h-6 px-2 text-xs"
          onClick={onClear}
        >
          <X className="mr-1 h-3 w-3" />
          Clear
        </Button>
      </div>
      <div className="flex flex-wrap items-center gap-2">{children}</div>
    </div>
  );
}
