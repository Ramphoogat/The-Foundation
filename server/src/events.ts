import { EventEmitter } from "node:events";
import { nanoid } from "nanoid";
import type { FounderEvent, EventType } from "@founder/shared";
import { dbo } from "./db.js";

// Central event bus. Everything the agents do is emitted here, persisted, and fanned out
// to connected dashboards over Server-Sent Events.

class Bus extends EventEmitter {}
export const bus = new Bus();
bus.setMaxListeners(0);

export function emit(
  missionId: string,
  type: EventType,
  partial: Partial<FounderEvent> = {},
): FounderEvent {
  const event: FounderEvent = {
    id: nanoid(),
    type,
    missionId,
    ts: Date.now(),
    ...partial,
  };
  // Persist everything except high-frequency streaming deltas (kept ephemeral).
  if (type !== "task.delta") dbo.insertEvent(event);
  bus.emit("event", event);
  return event;
}
