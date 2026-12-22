"use client";

import { useState, useTransition, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { createProjectAction, deleteProjectAction, type ProjectActionResult, updateProjectAction } from "./actions";

export function ProjectForm({ project }: { readonly project?: { id: string; name: string; instructions: string } }) {
  const [notice, setNotice] = useState<ProjectActionResult>();
  const [pending, startTransition] = useTransition();

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const name = String(data.get("name") ?? "");
    const instructions = String(data.get("instructions") ?? "");
    startTransition(async () => {
      setNotice(project ? await updateProjectAction(project.id, name, instructions) : await createProjectAction(name, instructions));
    });
  }

  return (
    <form className="space-y-3" onSubmit={onSubmit}>
      <Input defaultValue={project?.name} maxLength={80} name="name" placeholder="Project name" required />
      <Textarea
        className="min-h-28"
        defaultValue={project?.instructions}
        maxLength={4000}
        name="instructions"
        placeholder="Instructions for every chat in this project: the goal, audience, tone, sources to use, what to avoid."
      />
      {notice ? (
        <p className={notice.ok ? "text-sm" : "text-destructive text-sm"} role="status">
          {notice.message}
        </p>
      ) : null}
      <div className="flex gap-2">
        <Button disabled={pending} type="submit">
          {project ? "Save" : "Create project"}
        </Button>
        {project ? (
          <Button
            disabled={pending}
            onClick={() => {
              if (window.confirm("Delete this project and its project memory? Its chats stay in your chat list.")) {
                startTransition(async () => setNotice(await deleteProjectAction(project.id)));
              }
            }}
            type="button"
            variant="outline"
          >
            Delete project
          </Button>
        ) : null}
      </div>
    </form>
  );
}
