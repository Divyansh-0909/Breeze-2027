"use client";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogTitle,
} from "@/components/ui/dialog";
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
import { EventItem } from "@prisma/client";
import { useEffect, useMemo, useRef, useState } from "react";
import { updateEvent } from "./actions";
import { useRouter } from "next/navigation";
import Image from "next/image";
import { AlertCircle, Loader2, Eye, Trash2, X } from "lucide-react";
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
  onDelete,
}: {
  event: EventItem | null;
  existingEvents?: EventNameEntry[];
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onDelete?: (event: EventItem) => void;
}) {
  const [eventData, setEventData] = useState<EventItem | null>(null);
  const [eventName, setEventName] = useState("");
  const [isMultiDay, setIsMultiDay] = useState(false);
  const [hasPairPricing, setHasPairPricing] = useState(false);
  const [error, setError] = useState("");
  const [errorField, setErrorField] = useState<string | null>(null);
  const [imagePreview, setImagePreview] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [showPosterPreview, setShowPosterPreview] = useState(false);
  const [posterPreviewUrl, setPosterPreviewUrl] = useState<string | null>(null);
  const [formSession, setFormSession] = useState(0);
  const scrollBodyRef = useRef<HTMLDivElement>(null);
  const router = useRouter();

  const MAX_FILE_SIZE = 4 * 1024 * 1024;
  const validateFileSize = (file: File) => file.size <= MAX_FILE_SIZE;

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
      setImagePreview(null);
      setError("");
      setErrorField(null);
      setIsSubmitting(false);
      setShowPosterPreview(false);
      setPosterPreviewUrl(null);
      setFormSession((n) => n + 1);
    }
  }, [event, open]);

  useEffect(() => {
    return () => {
      if (imagePreview?.startsWith("blob:")) {
        URL.revokeObjectURL(imagePreview);
      }
    };
  }, [imagePreview]);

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

  const inputStyle = { background: "#0a0a0a", border: "1px solid #262626", color: "#e5e5e5" };
  const fieldStyle = (fieldName: string) => ({
    ...inputStyle,
    ...(errorField === fieldName ? { border: "1px solid #f87171" } : {}),
  });
  const currentPosterUrl = imagePreview || eventData?.image_url || null;

  return (
    <>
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
                  {eventData.event_name} · Update event details (Admin)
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

                  const file = formData.get("event_poster") as File;
                  if (file && file.size > 0 && !validateFileSize(file)) {
                    showFormError("Image size must be less than 4MB");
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
                      Description <span style={{ color: "#f87171" }}>*</span>
                    </Label>
                    <Textarea
                      id="event_description"
                      name="event_description"
                      defaultValue={eventData.event_description}
                      rows={3}
                      disabled={isSubmitting}
                      className="admin-squircle-sm min-h-[80px] resize-none text-[13px]"
                      style={fieldStyle("event_description")}
                    />
                  </div>

                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div className="space-y-1.5">
                      <Label className="text-[12px] font-medium" style={{ color: "#888" }} htmlFor="event_org">
                        Club <span style={{ color: "#f87171" }}>*</span>
                      </Label>
                      <Input
                        id="event_org"
                        name="event_org"
                        defaultValue={eventData.event_org || ""}
                        disabled={isSubmitting}
                        className="admin-squircle-sm h-8 text-[13px]"
                        style={fieldStyle("event_org")}
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label className="text-[12px] font-medium" style={{ color: "#888" }} htmlFor="event_type">
                        Type <span style={{ color: "#f87171" }}>*</span>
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

                  <div className="grid grid-cols-2 gap-3">
                    <div className="space-y-1.5">
                      <Label className="text-[12px] font-medium" style={{ color: "#888" }} htmlFor="event_price">
                        Price (₹) <span style={{ color: "#f87171" }}>*</span>
                      </Label>
                      <Input
                        id="event_price"
                        name="event_price"
                        type="number"
                        min={0}
                        max={MAX_EVENT_PRICE}
                        required
                        defaultValue={eventData.event_price}
                        disabled={isSubmitting}
                        className="admin-squircle-sm h-8 text-[13px]"
                        style={fieldStyle("event_price")}
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label className="text-[12px] font-medium" style={{ color: "#888" }} htmlFor="event_venue">
                        Venue <span style={{ color: "#f87171" }}>*</span>
                      </Label>
                      <Input
                        id="event_venue"
                        name="event_venue"
                        defaultValue={eventData.event_venue || ""}
                        disabled={isSubmitting}
                        className="admin-squircle-sm h-8 text-[13px]"
                        style={fieldStyle("event_venue")}
                      />
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <Label className="text-[12px] font-medium" style={{ color: "#888" }} htmlFor="event_date">
                      Start Date <span style={{ color: "#f87171" }}>*</span>
                    </Label>
                    <Input
                      id="event_date"
                      name="event_date"
                      defaultValue={eventData.event_date || ""}
                      disabled={isSubmitting}
                      className="admin-squircle-sm h-8 text-[13px]"
                      style={fieldStyle("event_date")}
                    />
                  </div>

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
                          End Date <span style={{ color: "#f87171" }}>*</span>
                        </Label>
                        <Input
                          name="event_end_date"
                          defaultValue={eventData.event_end_date || ""}
                          disabled={isSubmitting}
                          className="admin-squircle-sm h-8 text-[13px]"
                          style={fieldStyle("event_end_date")}
                        />
                      </div>
                    )}
                  </div>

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
                          Pair Price (₹) <span style={{ color: "#f87171" }}>*</span>
                        </Label>
                        <Input
                          name="event_pair_price"
                          type="number"
                          min={0}
                          max={MAX_EVENT_PRICE}
                          defaultValue={eventData.event_pair_price || ""}
                          disabled={isSubmitting}
                          className="admin-squircle-sm h-8 text-[13px]"
                          style={fieldStyle("event_pair_price")}
                        />
                      </div>
                    )}
                  </div>

                  {/* Image */}
                  <div className="admin-squircle-card space-y-3 p-3" style={{ background: "#0f0f0f", border: "1px solid #1e1e1e" }}>
                    <Label className="text-[12px] font-medium" style={{ color: "#888" }}>
                      Event Poster
                    </Label>
                    {(imagePreview || eventData.image_url) && (
                      <div className="space-y-2">
                        <div className="admin-squircle-sm relative h-32 w-full overflow-hidden" style={{ border: "1px solid #262626" }}>
                          <Image src={imagePreview || eventData.image_url || ""} alt="Preview" fill className="object-cover" />
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            setPosterPreviewUrl(currentPosterUrl);
                            setShowPosterPreview(true);
                          }}
                          className="admin-squircle-xs flex cursor-pointer items-center gap-1.5 px-2.5 py-1 text-[11px] font-medium transition-colors"
                          style={{
                            background: "rgba(129,140,248,0.1)",
                            color: "#818cf8",
                            border: "1px solid rgba(129,140,248,0.2)",
                          }}
                        >
                          <Eye size={12} />
                          Preview Poster
                        </button>
                      </div>
                    )}
                    <Input
                      type="file"
                      name="event_poster"
                      accept="image/*"
                      disabled={isSubmitting}
                      className="admin-squircle-sm admin-squircle-file h-auto py-1.5 text-[12px] file:mr-3 file:cursor-pointer file:border-0 file:px-3 file:py-1 file:text-[12px] file:font-medium"
                      style={{ ...inputStyle, color: "#888" }}
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        if (file) {
                          if (!validateFileSize(file)) setError("Image size must be less than 4MB");
                          else {
                            setError("");
                            setImagePreview(URL.createObjectURL(file));
                          }
                        }
                      }}
                    />
                    <p className="text-[11px]" style={{ color: "#555" }}>
                      Leave empty to keep current · Max 4MB
                    </p>
                  </div>
                </div>

                <SheetFooter
                  className="flex-row flex-wrap items-center justify-between gap-2 px-3.5 py-3 sm:px-5 sm:py-3.5"
                  style={{
                    background: "rgba(15, 15, 15, 0.7)",
                    borderTop: "1px solid #1e1e1e",
                  }}
                >
                  {onDelete ? (
                    <Button
                      type="button"
                      disabled={isSubmitting}
                      onClick={() => {
                        onOpenChange(false);
                        onDelete(eventData);
                      }}
                      className="admin-squircle-sm h-8 cursor-pointer gap-1.5 px-3 text-[12px] font-medium"
                      style={{
                        background: "rgba(248,113,113,0.12)",
                        color: "#f87171",
                        border: "1px solid rgba(248,113,113,0.28)",
                      }}
                    >
                      <Trash2 size={13} />
                      Delete
                    </Button>
                  ) : (
                    <span />
                  )}
                  <div className="flex flex-1 items-center justify-end gap-2 sm:flex-none">
                    <Button
                      type="button"
                      onClick={() => onOpenChange(false)}
                      disabled={isSubmitting}
                      className="admin-squircle-sm h-8 flex-1 cursor-pointer text-[13px] font-medium sm:flex-none sm:px-4"
                      style={{ background: "transparent", border: "1px solid #262626", color: "#888" }}
                    >
                      Cancel
                    </Button>
                    <Button
                      type="submit"
                      disabled={isSubmitting || isDuplicateName}
                      className="admin-squircle-sm h-8 flex-1 text-[13px] font-medium transition-all duration-150 sm:flex-none sm:px-4"
                      style={{
                        background: isSubmitting || isDuplicateName ? "#555" : "#e5e5e5",
                        color: isSubmitting || isDuplicateName ? "#888" : "#0a0a0a",
                        cursor: isSubmitting || isDuplicateName ? "not-allowed" : "pointer",
                        opacity: isSubmitting ? 0.7 : 1,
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
                  </div>
                </SheetFooter>
              </form>
            </>
          )}
        </SheetContent>
      </Sheet>

      {/* Full-size Poster Preview Modal */}
      {showPosterPreview && posterPreviewUrl && (
        <Dialog open={showPosterPreview} onOpenChange={setShowPosterPreview}>
          <DialogContent
            showCloseButton={false}
            className="sm:max-w-[600px] max-h-[90vh] p-0 gap-0 overflow-hidden"
            style={{ background: "#141414", border: "1px solid #1e1e1e" }}
          >
            <div className="flex items-center justify-between px-4 py-3" style={{ borderBottom: "1px solid #1e1e1e" }}>
              <DialogTitle className="text-[13px] font-medium" style={{ color: "#e5e5e5" }}>
                Poster Preview
              </DialogTitle>
              <button
                type="button"
                onClick={() => setShowPosterPreview(false)}
                className="admin-squircle-xs p-1 transition-colors cursor-pointer"
                style={{ color: "#888" }}
              >
                <X size={16} />
              </button>
            </div>
            <div className="flex items-center justify-center p-4" style={{ maxHeight: "calc(90vh - 60px)", overflow: "auto" }}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={posterPreviewUrl}
                alt="Event poster preview"
                style={{ maxWidth: "100%", maxHeight: "70vh", objectFit: "contain", borderRadius: "8px" }}
              />
            </div>
          </DialogContent>
        </Dialog>
      )}
    </>
  );
}
