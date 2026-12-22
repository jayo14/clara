"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { RunSignal } from "@agent/lib/run-control";
import type { ComputerSignal } from "@shared/computer";
import type { CanvasEdit } from "@shared/design";
import { type Canvas, type ComputerFrame, type FileDetail, NO_WORK, type Work } from "./work-types";

/* How the task screens keep up with the server: short polls that cost nothing when nothing changed. */

const at = (sessionId: string, rest: string) => `/api/sessions/${encodeURIComponent(sessionId)}/${rest}`;

/** Calls `load` now, every `every` ms while given, and again when the tab comes back. */
function usePoll(load: () => Promise<void>, every: number | null): void {
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    let stopped = false;
    const tick = async () => {
      if (!document.hidden) await load().catch(() => undefined);
      if (!stopped && every !== null) timer = setTimeout(tick, every);
    };
    const onShow = () => {
      if (!document.hidden) void load().catch(() => undefined);
    };
    void tick();
    document.addEventListener("visibilitychange", onShow);
    return () => {
      stopped = true;
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", onShow);
    };
  }, [load, every]);
}

/** Runs, files and changes: every three seconds while something works, and once when it stops. */
export function useWork(sessionId: string | undefined, busy: boolean, initial?: Work): { work: Work; refresh: () => void } {
  const [work, setWork] = useState(initial ?? NO_WORK);
  const version = useRef(work.version);
  const load = useCallback(async () => {
    if (!sessionId) return;
    const res = await fetch(at(sessionId, `work?since=${version.current}`), { cache: "no-store" });
    if (res.status !== 200) return;
    const next = (await res.json()) as Work;
    version.current = next.version;
    setWork(next);
  }, [sessionId]);
  usePoll(load, sessionId && busy ? 3000 : null);
  return { work, refresh: useCallback(() => void load().catch(() => undefined), [load]) };
}

const details = new Map<string, FileDetail>();

/** One delivered file. A file's row never changes, so it is read once. */
export function useFile(id: string | undefined): { detail: FileDetail | undefined; failed: boolean } {
  const [, redraw] = useState(0);
  const [failed, setFailed] = useState<string>();
  useEffect(() => {
    if (!id || details.has(id)) return;
    let live = true;
    void fetch(`/api/artifacts/${encodeURIComponent(id)}`, { cache: "no-store" })
      .then(async (res) => {
        if (!res.ok) throw new Error();
        details.set(id, (await res.json()) as FileDetail);
        if (live) redraw((n) => n + 1);
      })
      .catch(() => live && setFailed(id));
    return () => {
      live = false;
    };
  }, [id]);
  return { detail: id ? details.get(id) : undefined, failed: id !== undefined && failed === id };
}

export function useCanvas(sessionId: string | undefined, busy: boolean): { canvas: Canvas; edit: (edit: CanvasEdit) => Promise<string | null>; loaded: boolean; preview: (change: (c: Canvas) => Canvas) => void } {
  const [canvas, setCanvas] = useState<Canvas>({ items: [], version: "" });
  const [loaded, setLoaded] = useState(false);
  const version = useRef("");
  /** Edits on their way. A poll that started before one would undo it on screen. */
  const pending = useRef(0);
  const take = useCallback((next: Canvas) => {
    version.current = next.version;
    setCanvas(next);
    setLoaded(true);
  }, []);
  const load = useCallback(async () => {
    if (!sessionId || pending.current > 0) return;
    const res = await fetch(at(sessionId, `design?since=${version.current}`), { cache: "no-store" });
    if (res.status === 200 && pending.current === 0) take((await res.json()) as Canvas);
  }, [sessionId, take]);
  usePoll(load, busy ? 2000 : 8000);
  const edit = useCallback(
    async (change: CanvasEdit) => {
      if (!sessionId) return "Start the task first.";
      pending.current += 1;
      try {
        const res = await fetch(at(sessionId, "design"), { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(change) });
        const body = (await res.json()) as Canvas & { error?: string };
        if (!res.ok) return body.error ?? "The canvas didn't change.";
        if (pending.current === 1) take(body);
        return null;
      } catch {
        return "The canvas didn't change. Check your connection.";
      } finally {
        pending.current -= 1;
      }
    },
    [sessionId, take],
  );
  return { canvas, edit, loaded, preview: setCanvas };
}

/** Clara's browser, once a second while it is open. */
export function useComputer(sessionId: string | undefined, live: boolean): { computer: ComputerFrame | null; loaded: boolean; signal: (signal: ComputerSignal) => Promise<string | null> } {
  const [computer, setComputer] = useState<ComputerFrame | null>(null);
  const [loaded, setLoaded] = useState(false);
  const seen = useRef<string | null>(null);
  const load = useCallback(async () => {
    if (!sessionId) return;
    const res = await fetch(at(sessionId, `computer${seen.current ? `?since=${encodeURIComponent(seen.current)}` : ""}`), { cache: "no-store" });
    if (res.ok) {
      const next = (await res.json()) as ComputerFrame;
      if (next.frame) seen.current = next.frameAt;
      setComputer((last) => ({ ...next, frame: next.frame ?? last?.frame ?? null }));
    }
    setLoaded(true);
  }, [sessionId]);
  usePoll(load, live ? 1000 : 5000);
  const signal = useCallback(
    async (body: ComputerSignal) => {
      const error = await post(`/eve/v1/runs/${encodeURIComponent(sessionId ?? "")}/computer`, body);
      await load().catch(() => undefined);
      return error;
    },
    [sessionId, load],
  );
  return { computer, loaded, signal };
}



/** Reaches a batch of agents that is already running. */
export const signalRun = (sessionId: string, callId: string, signal: RunSignal) => post(`/eve/v1/runs/${encodeURIComponent(sessionId)}/calls/${encodeURIComponent(callId)}`, signal);

/** Null when it worked, else what to tell the person. */
async function post(url: string, body: unknown): Promise<string | null> {
  try {
    const res = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    if (res.ok) return null;
    return ((await res.json().catch(() => ({}))) as { error?: string }).error ?? "That didn't go through.";
  } catch {
    return "That didn't go through. Check your connection.";
  }
}

export interface Shared {
  readonly text: string;
  /** Turns off every link to it, when there is one. Returns what to tell the person. */
  readonly turnOff?: () => Promise<string>;
}

const shares = (method: "POST" | "DELETE", kind: "artifact" | "design", targetId: string) =>
  fetch("/api/shares", { method, headers: { "content-type": "application/json" }, body: JSON.stringify({ kind, targetId }) }).catch(() => null);

/** Makes a link to one file or canvas and copies it. */
export async function shareLink(kind: "artifact" | "design", targetId: string): Promise<Shared> {
  const res = await shares("POST", kind, targetId);
  if (!res?.ok) return { text: "The link wasn't made. Try again." };
  const { path, days } = (await res.json()) as { path: string; days: number };
  const url = `${window.location.origin}${path}`;
  const copied = await navigator.clipboard.writeText(url).then(
    () => true,
    () => false,
  );
  return {
    text: copied ? `Link copied. Anyone with it can view this for ${days} days.` : url,
    turnOff: async () => ((await shares("DELETE", kind, targetId))?.ok ? "Sharing is off. Links to this no longer open." : "Sharing is still on. Try again."),
  };
}
