import Link from "next/link";
import { listChats } from "../../../../shared/chats";
import { getDb } from "../../../../shared/db/client";
import { AppNav } from "@/app/_components/app-nav";
import { requireUser } from "@/lib/server";

export const metadata = { title: "Chats · Clara" };

export default async function ChatsPage() {
  const user = await requireUser();
  const chats = await listChats(await getDb(), user.userId);
  return (
    <main className="mx-auto w-full max-w-2xl space-y-6 px-4 pt-20 pb-10">
      <AppNav />
      <div className="flex items-center justify-between">
        <h1 className="font-semibold text-2xl">Chats</h1>
        <Link className="text-sm underline underline-offset-4" href="/s">
          New chat
        </Link>
      </div>
      {chats.length === 0 ? (
        <p className="text-muted-foreground text-sm">No chats yet. Give Clara an objective to start one.</p>
      ) : (
        <ul className="divide-y rounded-lg border">
          {chats.map((c) => (
            <li key={c.sessionId}>
              <Link className="flex items-center justify-between gap-4 px-4 py-3 hover:bg-accent" href={`/s/${encodeURIComponent(c.sessionId)}`}>
                <span className="truncate">{c.title}</span>
                <time className="shrink-0 text-muted-foreground text-xs" dateTime={c.updatedAt}>
                  {new Date(c.updatedAt).toLocaleDateString()}
                </time>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </main>
  );
}
