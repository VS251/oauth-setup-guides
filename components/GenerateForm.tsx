"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";

// What the agent is doing, by elapsed time. Approximate: the run is one API call, so there are no real events.
const STAGES: [number, string][] = [
  [0, "Checking Composio's catalog for this app…"],
  [8, "Searching the provider's developer docs…"],
  [40, "Reading review, verification and scope pages…"],
  [90, "Writing the guide and checking it against the quality bar…"],
];

export function GenerateForm() {
  const router = useRouter();
  const [app, setApp] = useState("");
  const [passcode, setPasscode] = useState("");
  const [startedAt, setStartedAt] = useState<number | null>(null);
  const [elapsed, setElapsed] = useState(0);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (startedAt === null) return;
    const t = setInterval(() => setElapsed(Math.floor((Date.now() - startedAt) / 1000)), 1000);
    return () => clearInterval(t);
  }, [startedAt]);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    setElapsed(0);
    setStartedAt(Date.now());
    try {
      const res = await fetch("/api/guides", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ app, passcode }),
      });
      const data = (await res.json().catch(() => null)) as { path?: string; error?: string } | null;
      if (res.ok && data?.path) {
        router.push(data.path);
        return;
      }
      setError(data?.error ?? `Request failed (HTTP ${res.status}).`);
    } catch {
      setError("Network error. The run may still finish; try the same app again in a minute.");
    }
    setStartedAt(null);
  }

  const busy = startedAt !== null;
  const stage = [...STAGES].reverse().find(([s]) => elapsed >= s)?.[1];

  return (
    <form onSubmit={onSubmit} className="space-y-3 rounded-lg border border-zinc-200 p-4">
      <div className="grid gap-3 sm:grid-cols-[1fr_12rem_auto]">
        <input
          value={app}
          onChange={(e) => setApp(e.target.value)}
          placeholder="App name or website, e.g. Notion or hubspot.com"
          maxLength={100}
          autoComplete="off"
          data-1p-ignore
          data-lpignore="true"
          required
          disabled={busy}
          className="rounded-md border border-zinc-300 px-3 py-2 text-sm focus:border-brand focus:outline-none"
        />
        <input
          value={passcode}
          onChange={(e) => setPasscode(e.target.value)}
          placeholder="Passcode"
          type="password"
          required
          disabled={busy}
          className="rounded-md border border-zinc-300 px-3 py-2 text-sm focus:border-brand focus:outline-none"
        />
        <button
          type="submit"
          disabled={busy}
          className="rounded-md bg-brand px-4 py-2 text-sm font-medium text-white hover:bg-ink disabled:opacity-60"
        >
          {busy ? "Researching…" : "Generate guide"}
        </button>
      </div>
      {busy && (
        <p className="text-sm text-zinc-600" aria-live="polite">
          {stage} <span className="tabular-nums text-zinc-400">{elapsed}s · usually about 2 minutes</span>
        </p>
      )}
      {error && (
        <p role="alert" className="text-sm text-rose-700">
          {error}
        </p>
      )}
    </form>
  );
}
