"use client";

import { useMemo, useState } from "react";
import { machines } from "@/lib/machines-seed";
import type { Machine, MuscleGroup, WarmupSubgroup } from "@/lib/types";
import { MUSCLE_GROUPS, WARMUP_SUBGROUPS, WARMUP_SUBGROUP_LABEL_KEY, machineDisplayName } from "@/lib/types";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { VideoThumbnail } from "@/components/video-thumbnail";
import { VideoModal } from "@/components/video-modal";
import { useLanguage } from "@/components/language-provider";

type MachinePickerProps = {
  onSelect: (machine: Machine) => void;
  // "default": every category except Warmup (picked via the mode below
  // instead), filterable by muscle group / Cardio — used for a day's
  // exercises. "warmup": only category "Warmup", filterable by its three
  // subgroups instead of muscle group — used by the Warmup card.
  mode?: "default" | "warmup";
  defaultCategory?: MuscleGroup | "Cardio" | WarmupSubgroup;
  triggerLabel?: string;
};

export function MachinePicker({ onSelect, mode = "default", defaultCategory, triggerLabel }: MachinePickerProps) {
  const { t, locale } = useLanguage();
  const [open, setOpen] = useState(false);
  const [category, setCategory] = useState<string>(defaultCategory ?? "All");
  const [query, setQuery] = useState("");
  const [previewMachine, setPreviewMachine] = useState<Machine | null>(null);

  const filtered = useMemo(() => {
    const q = query.toLowerCase();
    return machines.filter((m) => {
      if (mode === "warmup") {
        if (m.category !== "Warmup") return false;
        const matchesCategory = category === "All" || m.subgroup === category;
        const matchesQuery = m.name.toLowerCase().includes(q) || (m.nameAr?.includes(query) ?? false);
        return matchesCategory && matchesQuery;
      }
      if (m.category === "Warmup") return false; // picked via the Warmup card's picker, not here
      const matchesCategory = category === "All" || m.category === category;
      const matchesQuery = m.name.toLowerCase().includes(q) || (m.nameAr?.includes(query) ?? false);
      return matchesCategory && matchesQuery;
    });
  }, [category, query, mode]);

  if (!open) {
    return (
      <Button variant="outline" size="sm" onClick={() => setOpen(true)}>
        {triggerLabel ?? t("picker.addExercise")}
      </Button>
    );
  }

  return (
    <Card className="border-primary/40">
      <CardContent className="space-y-3 p-4">
        <div className="flex flex-wrap items-center gap-2">
          <Input
            placeholder={t("picker.search")}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            className="max-w-xs"
            autoFocus
          />
          <Select value={category} onValueChange={setCategory}>
            <SelectTrigger className="w-44">
              <SelectValue placeholder={t("picker.category")} />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="All">{t("picker.allCategories")}</SelectItem>
              {mode === "warmup"
                ? WARMUP_SUBGROUPS.map((sg) => (
                    <SelectItem key={sg} value={sg}>
                      {t(WARMUP_SUBGROUP_LABEL_KEY[sg])}
                    </SelectItem>
                  ))
                : [
                    ...MUSCLE_GROUPS.map((g) => (
                      <SelectItem key={g} value={g}>
                        {g}
                      </SelectItem>
                    )),
                    <SelectItem key="Cardio" value="Cardio">
                      {t("picker.cardio")}
                    </SelectItem>,
                  ]}
            </SelectContent>
          </Select>
          <Button variant="ghost" size="sm" className="ms-auto" onClick={() => setOpen(false)}>
            {t("picker.close")}
          </Button>
        </div>

        <div className="grid max-h-80 grid-cols-2 gap-3 overflow-y-auto pe-1 sm:grid-cols-3 md:grid-cols-4">
          {filtered.map((m) => (
            <button
              key={m.id}
              type="button"
              onClick={() => {
                onSelect(m);
                setOpen(false);
                setQuery("");
              }}
              className="overflow-hidden rounded-lg border border-border bg-background text-start transition-all hover:border-primary hover:shadow-sm"
            >
              <VideoThumbnail
                thumbnailUrl={m.thumbnailUrl}
                videoUrl={m.videoUrl}
                alt={machineDisplayName(m, locale)}
                fallbackLetter={m.name.charAt(0)}
                className="aspect-square"
                onOpenVideo={() => setPreviewMachine(m)}
              />
              <div className="p-2">
                <p className="line-clamp-2 text-xs font-semibold leading-tight">{machineDisplayName(m, locale)}</p>
                <Badge variant="muted" className="mt-1 text-[10px]">
                  {m.equipment}
                </Badge>
              </div>
            </button>
          ))}
          {filtered.length === 0 && (
            <p className="col-span-full py-6 text-center text-sm text-muted-foreground">
              {t("picker.empty")}
            </p>
          )}
        </div>
      </CardContent>

      {previewMachine?.videoUrl && (
        <VideoModal
          open
          onClose={() => setPreviewMachine(null)}
          videoUrl={previewMachine.videoUrl}
          title={machineDisplayName(previewMachine, locale)}
        />
      )}
    </Card>
  );
}
