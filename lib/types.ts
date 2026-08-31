// Data model — matches references/data-model.md in the h2o-gym-program-builder
// skill. Kept as plain types for this first slice (in-memory / local state);
// swap for Prisma/Drizzle-generated types once Postgres is wired up.

export type MuscleGroup =
  | "Chest"
  | "Back"
  | "Shoulders"
  | "Trapezius"
  | "Biceps"
  | "Triceps"
  | "Quadriceps"
  | "Hamstring"
  | "Calves"
  | "Legs"
  | "Abs"
  | "Forearms"
  | "Full Body"
  | "Other";

export const MUSCLE_GROUPS: MuscleGroup[] = [
  "Chest",
  "Back",
  "Shoulders",
  "Trapezius",
  "Biceps",
  "Triceps",
  "Quadriceps",
  "Hamstring",
  "Calves",
  "Legs",
  "Abs",
  "Forearms",
  "Full Body",
  "Other",
];

export type Equipment =
  | "Barbell"
  | "Dumbbell"
  | "Cable"
  | "Machine"
  | "Smith Machine"
  | "Bodyweight"
  | "Band"
  | "Kettlebell"
  | "Cardio Machine"
  | "Bench"
  | "EZ Bar"
  | "Landmine"
  | "Trap Bar"
  | "Safety Bar"
  | "Sled"
  | "Box"
  | "Plate"
  | "None";

export const EQUIPMENT_TYPES: Equipment[] = [
  "Barbell",
  "Dumbbell",
  "Cable",
  "Machine",
  "Smith Machine",
  "Bodyweight",
  "Band",
  "Kettlebell",
  "Cardio Machine",
  "Bench",
  "EZ Bar",
  "Landmine",
  "Trap Bar",
  "Safety Bar",
  "Sled",
  "Box",
  "Plate",
  "None",
];

export const WARMUP_SUBGROUPS = ["General Warm-up", "Lower Body", "Upper Body"] as const;
export type WarmupSubgroup = (typeof WARMUP_SUBGROUPS)[number];

// i18n key per subgroup — shared by the machine picker (category filter,
// when picking warm-up exercises) and the Warmup card (section headers over
// each group of exercises), so the two stay worded identically.
export const WARMUP_SUBGROUP_LABEL_KEY: Record<WarmupSubgroup, string> = {
  "General Warm-up": "warmup.general",
  "Lower Body": "warmup.lowerBody",
  "Upper Body": "warmup.upperBody",
};

export type Machine = {
  id: string;
  name: string;
  // Optional Arabic display name. Most of the library only has an English
  // name (translating all 382+ entries is a separate effort — see README);
  // this is populated where a trainer/gym actually supplied the Arabic term
  // (currently: the general warm-up drills). Falls back to `name` when unset.
  nameAr?: string;
  category: MuscleGroup | "Cardio" | "Warmup";
  // Only set (and only meaningful) for category "Warmup" — which of the
  // three warm-up checklist sections in the Warmup card this belongs to.
  subgroup?: WarmupSubgroup;
  equipment: Equipment;
  thumbnailUrl?: string;
  videoUrl?: string;
};

export type Weight =
  | { kind: "value"; amount: number; unit: "kg" | "lb" }
  | { kind: "freeWeight" };

export type ExerciseEntry = {
  id: string; // client-side id for list rendering / editing
  machineId: string;
  seq: number;
  sets: number;
  reps: number;
  weight: Weight;
  technique: string;
  restSeconds: number;
};

export type ProgramDay = {
  dayNumber: number;
  label: string;
  isRestDay: boolean;
  groups: { muscleGroup: MuscleGroup; exercises: ExerciseEntry[] }[];
};

export type CardioBlock = {
  type: string;
  warmupMinutes: number;
  postWorkoutMinutes: number;
  restBetweenSetsMinutes: number;
  // The warm-up exercises the trainer picked for this program (applies to
  // every training day, same as the rest of this block) — same shape and
  // same editable UI (picker + sets/reps/technique/rest rows) as a regular
  // day's exercises, grouped for display by each machine's `subgroup`. See
  // components/cardio-form.tsx.
  warmupExercises: ExerciseEntry[];
};

export type Program = {
  memberName: string;
  trainerName: string;
  days: ProgramDay[];
  cardio: CardioBlock;
};

export function emptyWeight(): Weight {
  return { kind: "value", amount: 150, unit: "lb" };
}

export function machineDisplayName(machine: Pick<Machine, "name" | "nameAr">, locale: "en" | "ar"): string {
  return locale === "ar" && machine.nameAr ? machine.nameAr : machine.name;
}

export function weightLabel(w: Weight): string {
  if (w.kind === "freeWeight") return "FREE WEIGHT";
  return `${w.amount} ${w.unit}`;
}
