import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import {
  normalizeEventName,
  validateEventSubmission,
  type EventValidationResult,
} from "./validation";

export function parseAndValidateEventFormData(formData: FormData): EventValidationResult {
  return validateEventSubmission(formData);
}

export async function findConflictingEvent(
  eventName: string,
  excludeEventId?: string
): Promise<{ id: string; event_name: string } | null> {
  const normalized = normalizeEventName(eventName);
  if (!normalized) return null;
  return prisma.eventItem.findFirst({
    where: {
      event_name: { equals: normalized, mode: "insensitive" },
      ...(excludeEventId ? { NOT: { id: excludeEventId } } : {}),
    },
    select: { id: true, event_name: true },
  });
}

export function isDuplicateEventDbError(error: unknown): boolean {
  if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
    return true;
  }
  const msg = error instanceof Error ? error.message : String(error ?? "");
  return msg.includes("23505") || msg.includes("EventItem_event_name");
}
