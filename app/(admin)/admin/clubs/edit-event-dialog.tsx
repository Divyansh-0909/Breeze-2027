"use client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { Textarea } from "@/components/ui/textarea";
import { EventItem, Roles } from "@prisma/client";
import { useEffect, useMemo, useRef, useState } from "react";
import { updateEvent } from "./actions";
import { useRouter } from "next/navigation";
import { AlertCircle, Loader2 } from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import {
  duplicateEventErrorMessage,
  type EventNameEntry,
  hasDuplicateEventName,
  MAX_EVENT_PRICE,
  validateEventSubmission,
} from "@/lib/events/validation";

export function EditEventDialog({
  event,
  existingEvents = [],
  open,
  onOpenChange,
  curr_club,
}: {
  event: EventItem | null;
  existingEvents?: EventNameEntry[];
  open: boolean;
  curr_club: Roles;
  onOpenChange: (open: boolean) => void;
}) {
  const [eventData, setEventData] = useState<EventItem | null>(null);
  const [eventName, setEventName] = useState("");
  const [isMultiDay, setIsMultiDay] = useState(false);
  const [hasPairPricing, setHasPairPricing] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [errorField, setErrorField] = useState<string | null>(null);
  const [formSession, setFormSession] = useState(0);
  const scrollBodyRef = useRef<HTMLDivElement>(null);
  const router = useRouter();

  useEffect(() => {
    if (!event) {
      setEventData(null);
      return;
    }
    setEventData(event);
    if (open) {
      setEventName(event.event_name);
      setIsMultiDay(!!event.event_end_date);
      setHasPairPricing(!!event.event_pair_price);
      setError("");
      setErrorField(null);
      setIsSubmitting(false);
      setFormSession((n) => n + 1);
    }
  }, [event, open]);

  const isDuplicateName = useMemo(
    () =>
      Boolean(eventData) &&
      hasDuplicateEventName(eventName, existingEvents, eventData?.event_name, eventData?.id),
    [eventName, existingEvents, eventData]
  );

  const duplicateNameHint = isDuplicateName
    ? duplicateEventErrorMessage(eventName)
    : errorField === "event_name"
      ? error
      : "";

  function showFormError(message: string, field: string | null = null) {
    setError(message);
    setErrorField(field);
    scrollBodyRef.current?.scrollTo({ top: 0, behavior: "smooth" });
  }

  const inputStyle = {
    background: "#0a0a0a",
    border: "1px solid #262626",
    color: "#e5e5e5",
  };

  return (
    <Sheet open={open && Boolean(eventData)} onOpenChange={onOpenChange}>
      <SheetContent
        side="right"
        className="admin-squircle-sheet-right flex w-full flex-col gap-0 border-l border-[#1e1e1e] bg-[#141414] p-0 text-[#e5e5e5] sm:max-w-[540px]"
      >
        {eventData && (
          <>
            <SheetHeader
              className="px-3.5 py-3 pr-12 text-left sm:px-5 sm:py-4"
              style={{ borderBottom: "1px solid #1e1e1e" }}
            >
              <SheetTitle
                className="text-[15px] font-semibold tracking-[-0.01em]"
                style={{ color: "#e5e5e5" }}
              >
                Edit Event
              </SheetTitle>
              <SheetDescription className="text-[12px]" style={{ color: "#666" }}>
                {eventData.event_name} · Update event details
              </SheetDescription>
            </SheetHeader>

            <form
              key={`${eventData.id}-${formSession}`}
              onSubmit={async (e) => {
                e.preventDefault();
                if (isSubmitting) return;
                setError("");
                setErrorField(null);

                const formData = new FormData(e.currentTarget);
                formData.set("event_name", eventName);

                const clientCheck = validateEventSubmission(formData, {
                  existingEventNames: existingEvents,
                  currentOriginalName: eventData.event_name,
                  currentEventId: eventData.id,
                });
                if (!clientCheck.success) {
                  showFormError(clientCheck.error, clientCheck.field ?? null);
                  return;
                }

                setIsSubmitting(true);
                try {
                  const result = await updateEvent(eventData.id, formData);
                  if (result.success) {
                    router.refresh();
                    onOpenChange(false);
                  } else {
                    showFormError(result.error || "Failed to update event", result.field ?? null);
                  }
                } catch {
                  showFormError("An unexpected error occurred");
                } finally {
                  setIsSubmitting(false);
                }
              }}
              className="flex min-h-0 flex-1 flex-col"
            >
              <div ref={scrollBodyRef} className="flex-1 space-y-3 overflow-y-auto overflow-x-hidden p-3 sm:space-y-4 sm:p-5">
                {error && (
                  <Alert variant="destructive">
                    <AlertCircle />
                    <AlertTitle>Could not update event</AlertTitle>
                    <AlertDescription>{error}</AlertDescription>
                  </Alert>
                )}

                <input type="hidden" name="event_org" value={curr_club.club_name} />

                <div className="space-y-1.5">
                  <Label className="text-[12px] font-medium" style={{ color: "#888" }} htmlFor="event_name">
                    Event Name <span style={{ color: "#f87171" }}>*</span>
                  </Label>
                  <Input
                    id="event_name"
                    name="event_name"
                    value={eventName}
                    required
                    aria-invalid={isDuplicateName || errorField === "event_name"}
                    onChange={(e) => {
                      setEventName(e.target.value);
                      if (errorField === "event_name") {
                        setError("");
                        setErrorField(null);
                      }
                    }}
                    disabled={isSubmitting}
                    className="admin-squircle-sm h-8 text-[13px]"
                    style={{
                      ...inputStyle,
                      ...(isDuplicateName || errorField === "event_name"
                        ? { border: "1px solid #f87171" }
                        : {}),
                    }}
                  />
                  {duplicateNameHint && (
                    <p role="alert" className="text-[11px] font-medium" style={{ color: "#f87171" }}>
                      {duplicateNameHint}
                    </p>
                  )}
                </div>

                <div className="space-y-1.5">
                  <Label className="text-[12px] font-medium" style={{ color: "#888" }} htmlFor="event_description">
                    Description
                  </Label>
                  <Textarea
                    id="event_description"
                    name="event_description"
                    defaultValue={eventData.event_description}
                    rows={3}
                    disabled={isSubmitting}
                    className="admin-squircle-sm min-h-[80px] resize-none text-[13px]"
                    style={inputStyle}
                  />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <Label className="text-[12px] font-medium" style={{ color: "#888" }} htmlFor="event_price">
                      Price (₹)
                    </Label>
                    <Input
                      id="event_price"
                      name="event_price"
                      type="number"
                      min={0}
                      max={MAX_EVENT_PRICE}
                      defaultValue={eventData.event_price}
                      disabled={isSubmitting}
                      className="admin-squircle-sm h-8 text-[13px]"
                      style={inputStyle}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label className="text-[12px] font-medium" style={{ color: "#888" }} htmlFor="event_venue">
                      Venue
                    </Label>
                    <Input
                      id="event_venue"
                      name="event_venue"
                      defaultValue={eventData.event_venue || ""}
                      disabled={isSubmitting}
                      className="admin-squircle-sm h-8 text-[13px]"
                      style={inputStyle}
                    />
                  </div>
                </div>

                <div className="space-y-1.5">
                  <Label className="text-[12px] font-medium" style={{ color: "#888" }} htmlFor="event_date">
                    Start Date
                  </Label>
                  <Input
                    id="event_date"
                    name="event_date"
                    type="text"
                    defaultValue={eventData.event_date || ""}
                    disabled={isSubmitting}
                    className="admin-squircle-sm h-8 text-[13px]"
                    style={inputStyle}
                  />
                </div>

                {/* Multi-day */}
                <div className="admin-squircle-card p-3" style={{ background: "#0f0f0f", border: "1px solid #1e1e1e" }}>
                  <label className="flex cursor-pointer items-center gap-2">
                    <input
                      type="checkbox"
                      checked={isMultiDay}
                      onChange={(e) => setIsMultiDay(e.target.checked)}
                      disabled={isSubmitting}
                      className="admin-squircle-xs h-3.5 w-3.5"
                      style={{ accentColor: "#e5e5e5" }}
                    />
                    <span className="text-[12px] font-medium" style={{ color: "#aaa" }}>
                      Multi-day event
                    </span>
                  </label>
                  {isMultiDay && (
                    <div className="mt-3 space-y-1.5">
                      <Label className="text-[12px] font-medium" style={{ color: "#888" }}>
                        End Date
                      </Label>
                      <Input
                        name="event_end_date"
                        type="text"
                        defaultValue={eventData.event_end_date || ""}
                        disabled={isSubmitting}
                        className="admin-squircle-sm h-8 text-[13px]"
                        style={inputStyle}
                      />
                    </div>
                  )}
                </div>

                {/* Pair pricing */}
                <div className="admin-squircle-card p-3" style={{ background: "#0f0f0f", border: "1px solid #1e1e1e" }}>
                  <label className="flex cursor-pointer items-center gap-2">
                    <input
                      type="checkbox"
                      checked={hasPairPricing}
                      onChange={(e) => setHasPairPricing(e.target.checked)}
                      disabled={isSubmitting}
                      className="admin-squircle-xs h-3.5 w-3.5"
                      style={{ accentColor: "#e5e5e5" }}
                    />
                    <span className="text-[12px] font-medium" style={{ color: "#aaa" }}>
                      Pair ticket pricing
                    </span>
                  </label>
                  {hasPairPricing && (
                    <div className="mt-3 space-y-1.5">
                      <Label className="text-[12px] font-medium" style={{ color: "#888" }}>
                        Pair Price (₹)
                      </Label>
                      <Input
                        name="event_pair_price"
                        type="number"
                        min={0}
                        max={MAX_EVENT_PRICE}
                        defaultValue={eventData.event_pair_price || ""}
                        disabled={isSubmitting}
                        className="admin-squircle-sm h-8 text-[13px]"
                        style={inputStyle}
                      />
                    </div>
                  )}
                </div>

                <div className="space-y-1.5">
                  <Label className="text-[12px] font-medium" style={{ color: "#888" }} htmlFor="event_type">
                    Event Type
                  </Label>
                  <Select name="event_type" defaultValue={eventData.event_type || "Cultural"} disabled={isSubmitting}>
                    <SelectTrigger className="h-8 text-[13px]">
                      <SelectValue placeholder="Select type" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="Cultural">Cultural</SelectItem>
                      <SelectItem value="Technical">Technical</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>

              <SheetFooter
                className="flex-row gap-2 px-3.5 py-3 sm:px-5 sm:py-3.5"
                style={{
                  background: "rgba(15, 15, 15, 0.7)",
                  borderTop: "1px solid #1e1e1e",
                }}
              >
                <Button
                  type="button"
                  onClick={() => onOpenChange(false)}
                  disabled={isSubmitting}
                  className="admin-squircle-sm h-8 flex-1 cursor-pointer text-[13px] font-medium"
                  style={{ background: "transparent", border: "1px solid #262626", color: "#888" }}
                >
                  Cancel
                </Button>
                <Button
                  type="submit"
                  disabled={isSubmitting || isDuplicateName}
                  className="admin-squircle-sm h-8 flex-1 cursor-pointer text-[13px] font-medium"
                  style={{
                    background: isSubmitting || isDuplicateName ? "#555" : "#e5e5e5",
                    color: isSubmitting || isDuplicateName ? "#888" : "#0a0a0a",
                  }}
                >
                  {isSubmitting ? (
                    <span className="flex items-center gap-2">
                      <Loader2 size={14} className="animate-spin" />
                      Saving…
                    </span>
                  ) : (
                    "Save Changes"
                  )}
                </Button>
              </SheetFooter>
            </form>
          </>
        )}
      </SheetContent>
    </Sheet>
  );
}
