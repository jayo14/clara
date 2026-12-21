"use client";

import { signInEnding } from "eve/events";
import type { EveInteractionPart, EveMessagePart, Interaction } from "eve/react";
import { ExternalLinkIcon, FileIcon, ImageIcon } from "lucide-react";
import type { FormEvent } from "react";
import { Button } from "@/components/ui/button";
import {
  Questionnaire,
  QuestionnaireActions,
  QuestionnaireChoice,
  QuestionnaireChoiceDescription,
  QuestionnaireChoices,
  QuestionnaireError,
  QuestionnaireInput,
  QuestionnaireItem,
  QuestionnaireSubmit,
  QuestionnaireTitle,
} from "@/components/ui/questionnaire";
import { cn } from "@/lib/utils";

export type AgentAnswer = {
  readonly optionId?: string;
  readonly interactionId: string;
  readonly text?: string;
};

type EveFilePart = Extract<EveMessagePart, { type: "file" }>;

export function QuestionRequest({
  canRespond,
  interaction,
  answer,
  onAnswers,
}: {
  readonly canRespond: boolean;
  readonly interaction: Interaction;
  readonly answer?: AgentAnswer;
  readonly onAnswers: (responses: readonly AgentAnswer[]) => void | Promise<void>;
}) {
  const options = interaction.request.options ?? [];
  const acceptsFreeform = interaction.request.allowFreeform === true || options.length === 0;
  const disabled = !canRespond || answer !== undefined;

  const submitResponse = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const value = new FormData(event.currentTarget).get(interaction.interactionId);
    if (typeof value !== "string") {
      return;
    }

    const option = options.find(({ id }) => id === value);
    void onAnswers([
      option === undefined
        ? { interactionId: interaction.interactionId, text: value.trim() }
        : { optionId: option.id, interactionId: interaction.interactionId },
    ]);
  };

  return (
    <Questionnaire
      className="gap-4 rounded-[20px] border bg-card p-4"
      // Validation reads disabled answers as missing, so locking a submitted form in place would
      // flag it invalid. Remounting restores the answer from the response instead.
      key={disabled ? "locked" : "open"}
      onSubmit={submitResponse}
      shortcuts="numbers"
    >
      <QuestionnaireItem name={interaction.interactionId} required>
        <QuestionnaireTitle className="text-sm font-medium">
          {interaction.request.prompt}
        </QuestionnaireTitle>
        <QuestionnaireChoices>
          {options.map((option) => (
            <QuestionnaireChoice
              className={cn(answer?.optionId === option.id && "data-disabled:opacity-100")}
              defaultChecked={answer?.optionId === option.id}
              disabled={disabled}
              key={option.id}
              value={option.id}
            >
              {option.label}
              {option.description ? (
                <QuestionnaireChoiceDescription>
                  {option.description}
                </QuestionnaireChoiceDescription>
              ) : null}
            </QuestionnaireChoice>
          ))}
          {acceptsFreeform ? (
            <QuestionnaireInput
              aria-label="Answer"
              className={cn(answer?.text !== undefined && "disabled:opacity-100")}
              defaultValue={answer?.text}
              disabled={disabled}
              placeholder="Type your answer…"
            />
          ) : null}
        </QuestionnaireChoices>
        <QuestionnaireError />
      </QuestionnaireItem>
      {disabled ? null : (
        <QuestionnaireActions>
          <QuestionnaireSubmit size="sm">Answer</QuestionnaireSubmit>
        </QuestionnaireActions>
      )}
    </Questionnaire>
  );
}

export function AttachmentPart({ part }: { readonly part: EveFilePart }) {
  const label = part.filename ?? "Attachment";
  const detail = [part.mediaType, formatBytes(part.size)].filter(Boolean).join(" - ");
  const isImage = part.mediaType.startsWith("image/") && part.url !== undefined;
  const Icon = isImage ? ImageIcon : FileIcon;
  const body = (
    <span className="flex max-w-sm items-center gap-3 rounded-xl border bg-card p-3 text-sm">
      {isImage ? (
        <img alt={label} className="size-12 shrink-0 rounded-sm object-cover" src={part.url} />
      ) : (
        <span className="flex size-10 shrink-0 items-center justify-center rounded-sm bg-muted text-muted-foreground">
          <Icon className="size-4" />
        </span>
      )}
      <span className="min-w-0 flex-1">
        <span className="block truncate font-medium">{label}</span>
        {detail ? <span className="block truncate text-muted-foreground">{detail}</span> : null}
      </span>
      {part.url ? <ExternalLinkIcon className="size-4 shrink-0 text-muted-foreground" /> : null}
    </span>
  );

  return part.url ? (
    <a href={part.url} rel="noreferrer" target="_blank">
      {body}
    </a>
  ) : (
    body
  );
}

export function SignInPrompt({ part }: { readonly part: EveInteractionPart }) {
  const signIn = part.request.signIn;
  const name = signIn?.displayName ?? signIn?.name ?? "the service";
  const isCompleted = part.status === "settled";
  const isAuthorized = part.outcome === "accepted";
  const instructions = signIn?.instructions;
  const description = isCompleted ? part.reason : part.request.prompt;
  const shouldShowInstructions =
    !isCompleted && instructions !== undefined && instructions !== description;
  const activeSignIn = isCompleted ? undefined : signIn;

  return (
    <div className="min-w-0 space-y-3 rounded-[20px] border bg-card p-4 [overflow-wrap:anywhere]">
      <div className="space-y-1.5">
        <p className="flex items-center gap-2 font-medium text-sm leading-snug">
          {isCompleted ? (
            <span
              aria-hidden="true"
              className={
                isAuthorized
                  ? "size-1.5 shrink-0 rounded-full bg-emerald-600 dark:bg-emerald-400"
                  : part.outcome === "failed"
                    ? "size-1.5 shrink-0 rounded-full bg-destructive"
                    : "size-1.5 shrink-0 rounded-full bg-muted-foreground"
              }
            />
          ) : null}
          <span className="min-w-0">
            {isCompleted
              ? isAuthorized
                ? `${name} connected`
                : `${name} authorization ${signInEnding(part.outcome ?? "withdrawn")}`
              : `Connect ${name}`}
          </span>
        </p>
        {description ? (
          <p className="text-muted-foreground text-sm leading-relaxed">{description}</p>
        ) : null}
        {shouldShowInstructions ? (
          <p className="text-muted-foreground text-sm leading-relaxed">{instructions}</p>
        ) : null}
      </div>
      {activeSignIn?.userCode || activeSignIn?.url ? (
        <div className="flex flex-wrap items-center gap-2">
          {activeSignIn.url ? (
            <Button
              asChild
              className="h-auto min-h-8 max-w-full whitespace-normal py-1.5 text-sm! shadow-none"
              size="sm"
            >
              <a href={activeSignIn.url} rel="noreferrer" target="_blank">
                <span className="min-w-0">Connect {name}</span>
              </a>
            </Button>
          ) : null}
          {activeSignIn.userCode ? (
            <div className="flex min-h-8 min-w-0 max-w-full flex-wrap items-center gap-x-2 gap-y-1 px-1 py-1.5 text-sm leading-5">
              <span className="text-muted-foreground">Code</span>
              <code className="min-w-0 select-all font-mono text-sm leading-5">
                {activeSignIn.userCode}
              </code>
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

function formatBytes(size: number | undefined): string | undefined {
  if (size === undefined) {
    return undefined;
  }
  if (size < 1024) {
    return `${size} B`;
  }
  if (size < 1024 * 1024) {
    return `${(size / 1024).toFixed(1)} KB`;
  }
  return `${(size / (1024 * 1024)).toFixed(1)} MB`;
}
