import { redirect } from "next/navigation";

/** A new task starts on the home screen. */
export default async function NewSessionPage({ searchParams }: { readonly searchParams: Promise<{ readonly project?: string | string[] }> }) {
  const { project } = await searchParams;
  redirect(typeof project === "string" ? `/?project=${encodeURIComponent(project)}` : "/");
}
