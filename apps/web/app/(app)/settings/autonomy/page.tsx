import { getAutonomy } from "../../../../../shared/autonomy";
import { getDb } from "../../../../../shared/db/client";
import { AppNav } from "@/app/_components/app-nav";
import { requireUser } from "@/lib/server";
import { AutonomyPicker } from "./autonomy-picker";

export const metadata = { title: "Autonomy · Clara" };

export default async function AutonomyPage() {
  const user = await requireUser();
  const level = await getAutonomy(await getDb(), user.userId);
  return (
    <main className="mx-auto w-full max-w-2xl space-y-8 px-4 pt-20 pb-10">
      <AppNav />
      <div className="space-y-2">
        <h1 className="font-semibold text-2xl">Autonomy</h1>
        <p className="text-muted-foreground text-sm">
          Choose how much Clara does before checking with you. Whatever you pick, she always asks before anything that
          leaves Clara (pushing code, sending email, posting, sharing) and never runs destructive commands. Her
          specialists follow the same setting.
        </p>
      </div>
      <AutonomyPicker current={level} />
    </main>
  );
}
