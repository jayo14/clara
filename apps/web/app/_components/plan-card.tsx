import { CheckCircle2Icon, CircleDashedIcon, CircleIcon, LoaderCircleIcon, XCircleIcon } from "lucide-react";
import { cn } from "@/lib/utils";

type StepStatus = "pending" | "in_progress" | "done" | "failed" | "skipped";
interface PlanStep {
  id: string;
  title: string;
  status: StepStatus;
  note?: string;
}

/** Reads a plan from a plan_update call: its output once settled, its input while it runs. */
export function planFrom(output: unknown, input: unknown): { objective?: string; steps: PlanStep[] } | null {
  const source =
    output && typeof output === "object" && "plan" in output ? (output as { plan: unknown }).plan : input;
  if (!source || typeof source !== "object" || !("steps" in source)) return null;
  const steps = (source as { steps: unknown }).steps;
  if (!Array.isArray(steps)) return null;
  const objective = (source as { objective?: unknown }).objective;
  return {
    objective: typeof objective === "string" ? objective : undefined,
    steps: steps.filter(
      (s): s is PlanStep => Boolean(s && typeof s === "object" && typeof s.title === "string" && typeof s.status === "string"),
    ),
  };
}

const ICONS: Record<StepStatus, typeof CircleIcon> = {
  pending: CircleIcon,
  in_progress: LoaderCircleIcon,
  done: CheckCircle2Icon,
  failed: XCircleIcon,
  skipped: CircleDashedIcon,
};

export function PlanCard({ plan, error }: { readonly plan: NonNullable<ReturnType<typeof planFrom>>; readonly error?: string }) {
  const counted = plan.steps.filter((s) => s.status !== "skipped");
  const done = counted.filter((s) => s.status === "done").length;
  return (
    <div className="w-full rounded-lg border bg-card px-4 py-3 text-sm">
      <div className="flex items-baseline justify-between gap-4">
        <p className="font-medium">Plan</p>
        <p className="text-muted-foreground text-xs">
          {done}/{counted.length} done
        </p>
      </div>
      {plan.objective ? <p className="mt-0.5 text-muted-foreground">{plan.objective}</p> : null}
      <ol className="mt-3 space-y-1.5">
        {plan.steps.map((step) => {
          const Icon = ICONS[step.status] ?? CircleIcon;
          return (
            <li className="flex items-start gap-2" key={step.id}>
              <Icon
                className={cn(
                  "mt-0.5 size-4 shrink-0",
                  step.status === "done" && "text-emerald-600",
                  step.status === "failed" && "text-destructive",
                  step.status === "in_progress" && "animate-spin text-foreground",
                  (step.status === "pending" || step.status === "skipped") && "text-muted-foreground",
                )}
              />
              <div>
                <span className={cn(step.status === "skipped" && "text-muted-foreground line-through")}>{step.title}</span>
                {step.note ? <p className="text-muted-foreground text-xs">{step.note}</p> : null}
              </div>
            </li>
          );
        })}
      </ol>
      {error ? <p className="mt-2 text-destructive text-xs">{error}</p> : null}
    </div>
  );
}
