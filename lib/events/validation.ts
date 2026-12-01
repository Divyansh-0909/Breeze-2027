import { z } from "zod";

export const MAX_EVENT_PRICE = 32767;
export const MAX_EVENT_NAME_LENGTH = 120;

export function normalizeEventName(name: string): string {
  return name.trim();
}

export function eventNameKey(name: string): string {
  return normalizeEventName(name).toLowerCase();
}

export type EventNameEntry = string | { id: string; event_name: string };

export function hasDuplicateEventName(
  candidateName: string,
  existingEntries: readonly EventNameEntry[],
  currentOriginalName?: string | null,
  currentEventId?: string | null
): boolean {
  const key = eventNameKey(candidateName);
  if (!key) return false;

  const hasIdEntries = existingEntries.some((entry) => typeof entry !== "string");
  if (currentEventId && hasIdEntries) {
    return existingEntries.some((entry) => {
      if (typeof entry === "string") return eventNameKey(entry) === key;
      return entry.id !== currentEventId && eventNameKey(entry.event_name) === key;
    });
  }

  if (currentOriginalName && key === eventNameKey(currentOriginalName)) {
    return false;
  }
  return existingEntries.some((entry) => {
    const name = typeof entry === "string" ? entry : entry.event_name;
    return eventNameKey(name) === key;
  });
}

export function duplicateEventErrorMessage(name: string): string {
  const clean = normalizeEventName(name);
  return clean
    ? `An event named "${clean}" already exists. Choose a different name.`
    : "An event with this name already exists. Choose a different name.";
}

const priceSchema = z
  .number({ invalid_type_error: "Price must be a whole number." })
  .int("Price must be a whole number.")
  .min(0, "Price cannot be negative.")
  .max(MAX_EVENT_PRICE, `Price cannot exceed ₹${MAX_EVENT_PRICE.toLocaleString("en-IN")}.`);

export const eventInputSchema = z.object({
  event_name: z
    .string()
    .transform((v) => v.trim())
    .pipe(
      z
        .string()
        .min(1, "Event name is required.")
        .max(MAX_EVENT_NAME_LENGTH, `Event name cannot exceed ${MAX_EVENT_NAME_LENGTH} characters.`)
    ),
  event_description: z
    .string()
    .transform((v) => v.trim())
    .pipe(z.string().min(1, "Description is required.")),
  event_org: z
    .string()
    .transform((v) => v.trim())
    .pipe(z.string().min(1, "Organizing club is required.")),
  event_venue: z
    .string()
    .transform((v) => v.trim())
    .pipe(z.string().min(1, "Venue is required.")),
  event_date: z
    .string()
    .transform((v) => v.trim())
    .pipe(z.string().min(1, "Start date is required.")),
  event_type: z.enum(["Cultural", "Technical"], {
    errorMap: () => ({ message: "Select Cultural or Technical." }),
  }),
  event_price: priceSchema,
  event_end_date: z
    .string()
    .nullable()
    .optional()
    .transform((v) => {
      if (v === null || v === undefined) return null;
      const trimmed = v.trim();
      return trimmed.length > 0 ? trimmed : null;
    }),
  event_pair_price: priceSchema.nullable().optional().default(null),
});

export type ValidatedEventInput = z.infer<typeof eventInputSchema>;
export type EventValidationResult = {
  success: boolean;
  data?: ValidatedEventInput;
  error?: string;
  field?: string;
};

export function validateEventInput(raw: {
  event_name: string;
  event_description: string;
  event_org: string;
  event_venue: string;
  event_date: string;
  event_type: string;
  event_price: number;
  event_end_date?: string | null;
  event_pair_price?: number | null;
}): EventValidationResult {
  const parsed = eventInputSchema.safeParse(raw);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    return {
      success: false,
      error: issue?.message || "Please check all required event fields.",
      field: typeof issue?.path?.[0] === "string" ? issue.path[0] : undefined,
    };
  }
  return { success: true, data: parsed.data };
}

export function validateEventSubmission(
  formData: FormData,
  options?: {
    existingEventNames?: readonly EventNameEntry[];
    currentOriginalName?: string | null;
    currentEventId?: string | null;
  }
): EventValidationResult {
  const rawName = String(formData.get("event_name") ?? "");
  if (
    options?.existingEventNames &&
    hasDuplicateEventName(
      rawName,
      options.existingEventNames,
      options.currentOriginalName,
      options.currentEventId
    )
  ) {
    return {
      success: false,
      field: "event_name",
      error: duplicateEventErrorMessage(rawName),
    };
  }

  const hasEndDateField = formData.has("event_end_date");
  const rawEndDate = formData.get("event_end_date");
  const endDateStr = typeof rawEndDate === "string" ? rawEndDate.trim() : "";
  if (hasEndDateField && !endDateStr) {
    return { success: false, field: "event_end_date", error: "End date is required for a multi-day event." };
  }

  const hasPairPriceField = formData.has("event_pair_price");
  const rawPairPrice = formData.get("event_pair_price");
  const pairPriceVal = hasPairPriceField
    ? parseRawPrice(typeof rawPairPrice === "string" ? rawPairPrice : "")
    : null;
  if (hasPairPriceField && Number.isNaN(pairPriceVal)) {
    return { success: false, field: "event_pair_price", error: "Pair price must be a valid whole number." };
  }

  return validateEventInput({
    event_name: rawName,
    event_description: String(formData.get("event_description") ?? ""),
    event_org: String(formData.get("event_org") ?? ""),
    event_venue: String(formData.get("event_venue") ?? ""),
    event_date: String(formData.get("event_date") ?? ""),
    event_type: String(formData.get("event_type") ?? ""),
    event_price: parseRawPrice(formData.get("event_price")),
    event_end_date: hasEndDateField ? endDateStr : null,
    event_pair_price: pairPriceVal,
  });
}

export function parseRawPrice(value: FormDataEntryValue | string | null | undefined): number {
  const raw = typeof value === "string" ? value.trim() : "";
  if (!raw) return Number.NaN;
  const num = Number(raw);
  return num;
}
