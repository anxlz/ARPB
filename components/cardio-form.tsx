"use client";

import type { CardioBlock, ExerciseEntry, Machine, WarmupSubgroup } from "@/lib/types";
import { WARMUP_SUBGROUPS, WARMUP_SUBGROUP_LABEL_KEY, emptyWeight } from "@/lib/types";
import { machines } from "@/lib/machines-seed";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { MachinePicker } from "@/components/machine-picker";
import { ExerciseRow } from "@/components/exercise-row";
import { useLanguage } from "@/components/language-provider";

type CardioFormProps = {
  value: CardioBlock;
  onChange: (updated: CardioBlock) => void;
};

function subgroupOf(machineId: string): WarmupSubgroup | undefined {
  return machines.find((m) => m.id === machineId)?.subgroup;
}

export function CardioForm({ value, onChange }: CardioFormProps) {
  const { t } = useLanguage();

  const grouped = WARMUP_SUBGROUPS.map((sg) => ({
    subgroup: sg,
    exercises: value.warmupExercises.filter((e) => subgroupOf(e.machineId) === sg),
  })).filter((g) => g.exercises.length > 0);

  function addWarmupExercise(machine: Machine) {
    const sg = machine.subgroup;
    const existingCount = value.warmupExercises.filter((e) => subgroupOf(e.machineId) === sg).length;
    const entry: ExerciseEntry = {
      id: `${machine.id}-${Date.now()}`,
      machineId: machine.id,
      seq: existingCount + 1,
      sets: 2,
      reps: 15,
      weight: emptyWeight(),
      technique: "-",
      restSeconds: 30,
    };
    onChange({ ...value, warmupExercises: [...value.warmupExercises, entry] });
  }

  function updateWarmupExercise(updated: ExerciseEntry) {
    onChange({
      ...value,
      warmupExercises: value.warmupExercises.map((e) => (e.id === updated.id ? updated : e)),
    });
  }

  function removeWarmupExercise(id: string) {
    const removed = value.warmupExercises.find((e) => e.id === id);
    const sg = removed ? subgroupOf(removed.machineId) : undefined;
    let seq = 0;
    const next = value.warmupExercises
      .filter((e) => e.id !== id)
      .map((e) => {
        if (subgroupOf(e.machineId) !== sg) return e;
        seq += 1;
        return { ...e, seq };
      });
    onChange({ ...value, warmupExercises: next });
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("cardio.title")}</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div>
            <Label className="text-xs text-muted-foreground">{t("cardio.type")}</Label>
            <Input
              value={value.type}
              placeholder={t("cardio.typePlaceholder")}
              onChange={(e) => onChange({ ...value, type: e.target.value })}
            />
          </div>
          <div>
            <Label className="text-xs text-muted-foreground">{t("cardio.warmup")}</Label>
            <Input
              type="number"
              min={0}
              value={value.warmupMinutes}
              onChange={(e) => onChange({ ...value, warmupMinutes: Number(e.target.value) })}
            />
          </div>
          <div>
            <Label className="text-xs text-muted-foreground">{t("cardio.postWorkout")}</Label>
            <Input
              type="number"
              min={0}
              value={value.postWorkoutMinutes}
              onChange={(e) => onChange({ ...value, postWorkoutMinutes: Number(e.target.value) })}
            />
          </div>
          <div>
            <Label className="text-xs text-muted-foreground">{t("cardio.restBetweenSets")}</Label>
            <Input
              type="number"
              min={0}
              value={value.restBetweenSetsMinutes}
              onChange={(e) => onChange({ ...value, restBetweenSetsMinutes: Number(e.target.value) })}
            />
          </div>
        </div>

        <div className="space-y-4">
          {grouped.map((g) => (
            <div key={g.subgroup} className="space-y-2">
              <h3 className="text-sm font-bold uppercase tracking-wide text-primary">
                {t(WARMUP_SUBGROUP_LABEL_KEY[g.subgroup])}
              </h3>
              <div className="space-y-2">
                {g.exercises.map((entry) => (
                  <ExerciseRow
                    key={entry.id}
                    entry={entry}
                    onChange={updateWarmupExercise}
                    onRemove={() => removeWarmupExercise(entry.id)}
                  />
                ))}
              </div>
            </div>
          ))}
          <MachinePicker mode="warmup" onSelect={addWarmupExercise} triggerLabel={t("warmup.addButton")} />
        </div>
      </CardContent>
    </Card>
  );
}
