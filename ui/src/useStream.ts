import { useEffect, useRef } from "react";
import type { FounderEvent } from "@founder/shared";

// Subscribe to the server's SSE activity stream for a given mission. Calls `onEvent`
// for every event, including high-frequency `task.delta` token chunks.
export function useStream(missionId: string | null, onEvent: (e: FounderEvent) => void) {
  const cb = useRef(onEvent);
  cb.current = onEvent;

  useEffect(() => {
    if (!missionId) return;
    const es = new EventSource(`/api/stream?missionId=${encodeURIComponent(missionId)}`);
    const handler = (ev: MessageEvent) => {
      try {
        cb.current(JSON.parse(ev.data));
      } catch {
        /* ignore */
      }
    };
    const types = [
      "mission.created",
      "mission.planning",
      "mission.crew",
      "mission.status",
      "mission.strategy",
      "task.created",
      "task.status",
      "task.delta",
      "task.cost",
      "approval.requested",
      "approval.resolved",
      "task.review",
      "artifact.created",
      "log",
    ];
    types.forEach((t) => es.addEventListener(t, handler));
    return () => es.close();
  }, [missionId]);
}
