import { getAutonomy } from "@shared/autonomy";
import { getDb } from "@shared/db/client";
import { requireUser } from "@/lib/server";
import { AutonomyPicker } from "./autonomy-picker";

export const metadata = { title: "Autonomy" };

export default async function AutonomyPage() {
  const user = await requireUser();
  const level = await getAutonomy(await getDb(), user.userId);
  return (
    <div className="flex flex-col gap-6">
      <div className="space-y-2">
        <h2 className="font-serif text-[26px]">Autonomy</h2>
        <p className="text-muted-foreground text-sm">
          Choose how much Clara does before checking with you. Whatever you pick, she always asks before anything that
          leaves Clara (pushing code, sending email, posting, sharing) and never runs destructive commands. Her
          specialists follow the same setting.
        </p>
      </div>
      <AutonomyPicker current={level} />
    </div>
  );
}
