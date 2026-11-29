"use client";

import { useState } from "react";
import { Bookmark, Plus, Trash2 } from "lucide-react";
import { Button } from "../ui/button";
import { Input } from "../ui/input";
import { cn } from "../../lib/utils";

export interface SavedViewItem {
  id: string;
  name: string;
  filters: Record<string, string>;
  createdAt?: number;
}

export interface SavedViewPreset {
  id: string;
  label: string;
  active?: boolean;
  onPick: () => void;
}

export function SavedViewsBar({
  views,
  currentFilters,
  onApply,
  onSave,
  onDelete,
  presets,
  className,
}: {
  views: SavedViewItem[];
  currentFilters: Record<string, string>;
  onApply: (view: SavedViewItem) => void;
  onSave: (name: string, filters: Record<string, string>) => void;
  onDelete: (id: string) => void;
  presets?: SavedViewPreset[];
  className?: string;
}) {
  const [saving, setSaving] = useState(false);
  const [name, setName] = useState("");

  const handleSave = () => {
    const trimmed = name.trim();
    if (!trimmed) return;
    onSave(trimmed, currentFilters);
    setName("");
    setSaving(false);
  };

  return (
    <div className={cn("flex flex-wrap items-center gap-2", className)}>
      <span className="inline-flex items-center gap-1 text-xs font-medium text-muted-foreground">
        <Bookmark className="h-3.5 w-3.5" />
        Views:
      </span>
      {presets?.map((p) => (
        <Button
          key={p.id}
          type="button"
          size="sm"
          variant={p.active ? "secondary" : "outline"}
          className="h-7 px-2.5 text-xs"
          onClick={p.onPick}
        >
          {p.label}
        </Button>
      ))}
      {views.map((v) => (
        <div
          key={v.id}
          className="inline-flex items-center rounded-md border bg-card text-xs"
        >
          <button
            type="button"
            className="px-2.5 py-1 font-medium text-foreground hover:bg-muted"
            onClick={() => onApply(v)}
          >
            {v.name}
          </button>
          <button
            type="button"
            className="border-l px-1.5 py-1 text-muted-foreground hover:text-destructive"
            onClick={() => onDelete(v.id)}
            aria-label={`Delete view ${v.name}`}
          >
            <Trash2 className="h-3 w-3" />
          </button>
        </div>
      ))}
      {saving ? (
        <div className="flex items-center gap-1.5">
          <Input
            value={name}
            onChange={(e) => setName(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") handleSave();
              if (e.key === "Escape") setSaving(false);
            }}
            placeholder="View name…"
            className="h-7 w-36 text-xs"
            autoFocus
          />
          <Button type="button" size="sm" className="h-7 px-2 text-xs" onClick={handleSave}>
            Save
          </Button>
          <Button type="button" size="sm" variant="ghost" className="h-7 px-2 text-xs" onClick={() => setSaving(false)}>
            Cancel
          </Button>
        </div>
      ) : (
        <Button
          type="button"
          size="sm"
          variant="outline"
          className="h-7 px-2.5 text-xs"
          onClick={() => setSaving(true)}
        >
          <Plus className="mr-1 h-3 w-3" />
          Save view
        </Button>
      )}
    </div>
  );
}
