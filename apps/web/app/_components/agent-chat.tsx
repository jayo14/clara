"use client";

import { type MessagePart, SessionNotActiveError } from "eve/client";
import { activeTurn, activity, failure, interaction, interactions, turns } from "eve/events";
import { useEveAgent } from "eve/react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { recordChatAction, touchChatAction } from "@/app/chat-actions";
import { WEB_CHAT_AGENT } from "@/app/eve-agent";
import { tasksChanged } from "@/lib/tasks-changed";
import { signalRun, useWork } from "@/lib/use-work";
import { isView, type View, type Work } from "@/lib/work-types";
import { Home, type HomeData, type HomeOptions } from "./home";
import type { AgentAnswer } from "./questions";
import { type Attachment, type TaskSession, TaskSessionContext } from "./session";
import { TaskView } from "./task-view";
import { WorkView } from "./work-view";

/**
 * One conversation with Clara: the home screen until something is said, then the task and its work.
 * It owns the stream, so moving between views never detaches it.
 */
export function AgentChat({
  sessionId,
  person,
  needsKey = false,
  home,
  work: initialWork,
  view: initialView = "task",
  file: initialFile,
}: {
  readonly sessionId?: string;
  readonly person: { readonly name: string; readonly initials: string };
  /** The person has no API key saved and the platform key isn't available to them. */
  readonly needsKey?: boolean;
  /** What the home screen shows, for a new conversation. */
  readonly home?: HomeData;
  readonly work?: Work;
  readonly view?: View;
  readonly file?: string;
}) {
  const [problem, setProblem] = useState<string>();
  const [endedSessionId, setEndedSessionId] = useState<string>();
  const [typing, setTyping] = useState(false);
  const [place, setPlace] = useState<{ view: View; file?: string }>({ view: initialView, file: initialFile });
  const [notes, setNotes] = useState<readonly string[]>([]);
  const hasSubmittedMessage = useRef(false);
  const firstMessage = useRef("");
  const recordedSessionId = useRef<string | undefined>(sessionId);
  const projectId = home?.project?.id;

  const replaceSessionRoute = (nextSessionId: string) => {
    if (sessionId !== undefined) return;
    const pathname = `/s/${encodeURIComponent(nextSessionId)}`;
    if (window.location.pathname === pathname) return;
    // Framework routers (Next.js, TanStack Router) patch window.history; navigating
    // through them would remount this route and detach the active stream.
    History.prototype.replaceState.call(window.history, window.history.state, "", pathname);
  };
  const agent = useEveAgent({
    agent: WEB_CHAT_AGENT,
    followAgents: true,
    prewarm: typing,
    initialSession: sessionId === undefined ? undefined : { sessionId, streamIndex: 0 },
    resume: sessionId !== undefined,
    onSessionChange(session) {
      if (hasSubmittedMessage.current && session !== undefined) {
        replaceSessionRoute(session.sessionId);
        if (recordedSessionId.current !== session.sessionId) {
          recordedSessionId.current = session.sessionId;
          void recordChatAction(session.sessionId, firstMessage.current, projectId)
            .then(tasksChanged)
            .catch(() => undefined);
        }
      }
    },
  });

  const busy = agent.status === "busy";
  // A turn waiting on a person is open while the store is idle; it still takes steering and Stop.
  const open = activeTurn(agent.view) !== undefined;
  const resuming = agent.status === "resuming";
  const id = sessionId ?? (agent.messages.length > 0 ? agent.session?.sessionId : undefined);
  const { work, refresh } = useWork(id, busy || open, initialWork);

  const failed = busy || resuming ? undefined : failure(agent.view, turns(agent.view).at(-1)?.turnId);
  const turnFailure =
    failed?.code === "MODEL_AUTHORIZATION_FAILED" || failed?.code === "MODEL_CREDENTIAL_FAILED"
      ? "Clara couldn't use your API key. Add or check a key in Settings, under API keys, then try again."
      : failed?.code === "MODEL_CALL_FAILED"
        ? failed.hint !== undefined
          ? `${failed.message} ${failed.hint}`
          : "The model is temporarily unavailable. Please try again."
        : failed?.message;
  // A session that ended outside eve never settles its requests, so they stay open, yet it
  // accepts no answer. Once the server says so, stop offering them.
  const sessionEnded = (endedSessionId !== undefined && endedSessionId === (id ?? "")) || (SessionNotActiveError.is(agent.error) && agent.error.code === "session_not_active");

  // The sidebar's list and count follow the task as it starts, waits and ends.
  const status = work.task?.status;
  // biome-ignore lint/correctness/useExhaustiveDependencies: runs when the status or title changes
  useEffect(() => {
    if (id) tasksChanged();
  }, [status, work.task?.title]);

  const show = useCallback(
    (view: View, file?: string) => {
      const target = id ?? agent.session?.sessionId;
      setPlace({ view, file });
      if (!target) return;
      const query = new URLSearchParams({ ...(view === "task" ? {} : { view }), ...(file ? { file } : {}) }).toString();
      const url = `/s/${encodeURIComponent(target)}${query ? `?${query}` : ""}`;
      if (url !== `${window.location.pathname}${window.location.search}`) History.prototype.pushState.call(window.history, window.history.state, "", url);
    },
    [id, agent.session?.sessionId],
  );
  useEffect(() => {
    const onPop = () => {
      const query = new URLSearchParams(window.location.search);
      const view = query.get("view");
      setPlace({ view: isView(view) ? view : "task", file: query.get("file") ?? undefined });
    };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);

  const send = async (raw: string, files: readonly Attachment[] = [], context: Record<string, string> = {}) => {
    const text = raw.trim();
    if ((!text && files.length === 0) || resuming) return;
    setProblem(undefined);

    // "@Market size …" goes to that agent while it works, not to Clara.
    const agentRun = work.runs.find((r) => r.status === "running" && text.toLowerCase().startsWith(`@${r.title.toLowerCase()}`));
    if (agentRun && id && files.length === 0) {
      const note = text.slice(agentRun.title.length + 1).replace(/^[\s:,]+/, "");
      const error = note ? await signalRun(id, agentRun.callId, { type: "note", assignmentId: agentRun.assignmentId, text: note }) : `Say what ${agentRun.title} should know.`;
      if (error) setProblem(error);
      else setNotes((all) => [...all, text]);
      return;
    }

    setTyping(false);
    hasSubmittedMessage.current = true;
    if (firstMessage.current.length === 0) firstMessage.current = text;
    if (agent.session !== undefined) {
      replaceSessionRoute(agent.session.sessionId);
      void touchChatAction(agent.session.sessionId).catch(() => undefined);
    }
    const looking: Record<string, string> = place.view === "task" ? {} : { screen: `The user is looking at the ${place.view} view${place.file ? `, file ${work.files.find((f) => f.id === place.file)?.name ?? ""}` : ""}.` };
    const clientContext = { ...looking, ...context };
    const options = { ...(open ? { turnPolicy: "steer" as const } : {}), ...(Object.keys(clientContext).length > 0 ? { clientContext } : {}) };
    if (files.length === 0) {
      await agent.send(text, options);
      return;
    }
    const parts: MessagePart[] = text ? [{ text, type: "text" }] : [];
    for (const file of files) parts.push({ data: file.url, filename: file.filename, mediaType: file.mediaType, type: "file" });
    await agent.send(parts, options);
  };

  const answer = async (answers: readonly AgentAnswer[]) => {
    setProblem(undefined);
    await agent.respond(answers).catch((cause: unknown) => {
      if (SessionNotActiveError.is(cause) && cause.code === "session_not_active") setEndedSessionId(id ?? "");
      setProblem(cause instanceof Error ? cause.message : "Your answer didn't go through.");
    });
  };

  const words = agent.messages.find((m) => m.role === "user")?.parts.find((p) => p.type === "text");
  const task: TaskSession = {
    id,
    title: work.task?.title ?? ((words?.type === "text" ? words.text : firstMessage.current).replace(/\s+/g, " ").slice(0, 80) || "New task"),
    person,
    messages: agent.messages,
    agents: agent.agents,
    session: agent.view,
    work,
    refresh,
    notes,
    busy,
    open,
    resuming,
    now: activity(agent.view),
    asks: useMemo(() => interactions(agent.view).filter((i) => i.status === "open" && i.answer === undefined && !i.request.signIn), [agent.view]),
    questionsFor: (callId) => interactions(agent.view).filter((i) => i.request.kind === "question" && i.call?.callId === callId),
    canRespond: (interactionId) => !resuming && !sessionEnded && interaction(agent.view, interactionId)?.status === "open",
    answer,
    send,
    stop: () => {
      setProblem(undefined);
      void agent.cancel().catch((error: unknown) => setProblem(error instanceof Error ? error.message : "Clara didn't stop. Try again."));
    },
    error: problem ?? agent.error?.message ?? turnFailure,
    view: place.view,
    file: place.file,
    show,
  };

  if (home && agent.messages.length === 0 && !task.error) {
    return <Home data={home} needsKey={needsKey} onSend={(message: { text: string; files: readonly Attachment[] }, options: HomeOptions) => send(message.text, message.files, contextOf(options))} onTyping={setTyping} />;
  }
  return <TaskSessionContext.Provider value={task}>{place.view === "task" ? <TaskView needsKey={needsKey} /> : <WorkView view={place.view} />}</TaskSessionContext.Provider>;
}

/** What the person picked on the home screen, told to Clara beside their message. */
function contextOf({ repo, hat }: HomeOptions): Record<string, string> {
  return {
    ...(repo ? { repository: `The user picked the GitHub repository ${repo} for this task.` } : {}),
    ...(hat ? { hat: `The user asked for the ${hat} specialist to do this work.` } : {}),
  };
}
