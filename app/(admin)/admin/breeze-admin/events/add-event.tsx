"use client";
import {
  Dialog,
  DialogContent,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useState, useMemo, useRef } from "react";
import { useRouter } from "next/navigation";
import { format } from "date-fns";
import { createEvent } from "./actions";
import { AlertCircle, Plus, Loader2, Eye, X } from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import {
  duplicateEventErrorMessage,
  hasDuplicateEventName,
  MAX_EVENT_PRICE,
  validateEventSubmission,
} from "@/lib/events/validation";

interface Club {
  id: string;
  club_name: string;
  label?: string;
}

export default function AddEvent({
  clubs,
  existingEventNames = [],
}: {
  clubs: Club[];
  existingEventNames?: string[];
}) {
  const [open, setOpen] = useState(false);
  const [error, setError] = useState("");
  const [errorField, setErrorField] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isMultiDay, setIsMultiDay] = useState(false);
  const [hasPairPricing, setHasPairPricing] = useState(false);
  const [selectedClub, setSelectedClub] = useState("");
  const [eventType, setEventType] = useState("Cultural");
  const [eventName, setEventName] = useState("");
  const [eventDescription, setEventDescription] = useState("");
  const [eventPrice, setEventPrice] = useState("");
  const [eventVenue, setEventVenue] = useState("");
  const [eventDate, setEventDate] = useState("");
  const [eventEndDate, setEventEndDate] = useState("");
  const [eventPairPrice, setEventPairPrice] = useState("");
  const [posterFile, setPosterFile] = useState<File | null>(null);
  const [posterPreviewUrl, setPosterPreviewUrl] = useState<string | null>(null);
  const [showPosterPreview, setShowPosterPreview] = useState(false);
  const scrollBodyRef = useRef<HTMLDivElement>(null);
  const router = useRouter();

  const MAX_FILE_SIZE = 4 * 1024 * 1024;
  const validateFileSize = (file: File) => file.size <= MAX_FILE_SIZE;
  const formatDate = (dateString: string) => {
    const parsed = new Date(dateString);
    return Number.isNaN(parsed.getTime()) ? "" : format(parsed, "MMM do yyyy");
  };

  const isDuplicateName = useMemo(
    () => hasDuplicateEventName(eventName, existingEventNames),
    [eventName, existingEventNames]
  );

  const duplicateNameHint = isDuplicateName ? duplicateEventErrorMessage(eventName) : "";
  const isPriceInvalid =
    eventPrice.trim() !== "" &&
    (!Number.isInteger(Number(eventPrice)) ||
      Number(eventPrice) < 0 ||
      Number(eventPrice) > MAX_EVENT_PRICE);
  const isPairPriceInvalid =
    hasPairPricing &&
    eventPairPrice.trim() !== "" &&
    (!Number.isInteger(Number(eventPairPrice)) ||
      Number(eventPairPrice) < 0 ||
      Number(eventPairPrice) > MAX_EVENT_PRICE);

  // Form validation - all required fields must be filled and unique
  const isFormValid = useMemo(() => {
    const baseValid =
      selectedClub.trim() !== "" &&
      eventName.trim() !== "" &&
      !isDuplicateName &&
      eventDescription.trim() !== "" &&
      eventPrice.trim() !== "" &&
      !isPriceInvalid &&
      eventVenue.trim() !== "" &&
      eventDate.trim() !== "" &&
      posterFile !== null;

    if (isMultiDay && eventEndDate.trim() === "") return false;
    if (hasPairPricing && (eventPairPrice.trim() === "" || isPairPriceInvalid)) return false;

    return baseValid;
  }, [
    selectedClub,
    eventName,
    isDuplicateName,
    eventDescription,
    eventPrice,
    isPriceInvalid,
    eventVenue,
    eventDate,
    posterFile,
    isMultiDay,
    eventEndDate,
    hasPairPricing,
    eventPairPrice,
    isPairPriceInvalid,
  ]);

  function showFormError(message: string, field: string | null = null) {
    setError(message);
    setErrorField(field);
    scrollBodyRef.current?.scrollTo({ top: 0, behavior: "smooth" });
  }

  function resetForm() {
    setSelectedClub("");
    setEventType("Cultural");
    setEventName("");
    setEventDescription("");
    setEventPrice("");
    setEventVenue("");
    setEventDate("");
    setEventEndDate("");
    setEventPairPrice("");
    setPosterFile(null);
    setPosterPreviewUrl(null);
    setShowPosterPreview(false);
    setIsMultiDay(false);
    setHasPairPricing(false);
    setError("");
    setErrorField(null);
  }

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (isSubmitting) return;
    setError("");
    setErrorField(null);

    if (!posterFile || posterFile.size === 0) {
      showFormError("Please upload an event poster.");
      return;
    }
    if (!validateFileSize(posterFile)) {
      showFormError("Image size must be less than 4MB.");
      return;
    }
    if (!selectedClub.trim()) {
      showFormError("Please select an organizing club.");
      return;
    }

    const rawForm = new FormData(event.currentTarget);
    const formattedDate = formatDate(eventDate);
    const formattedEndDate = isMultiDay && eventEndDate ? formatDate(eventEndDate) : null;

    const modifiedFormData = new FormData();
    rawForm.forEach((value, key) => {
      if (key === "event_date") modifiedFormData.append(key, formattedDate);
      else if (key === "event_end_date" && formattedEndDate) modifiedFormData.append(key, formattedEndDate);
      else modifiedFormData.append(key, value);
    });
    modifiedFormData.set("event_org", selectedClub);
    modifiedFormData.set("event_type", eventType);

    const clientCheck = validateEventSubmission(modifiedFormData, { existingEventNames });
    if (!clientCheck.success) {
      showFormError(clientCheck.error, clientCheck.field ?? null);
      return;
    }

    setIsSubmitting(true);
    try {
      const result = await createEvent(modifiedFormData);
      if (result.success) {
        setOpen(false);
        resetForm();
        router.refresh();
      } else {
        showFormError(result.error || "An error occurred", result.field ?? null);
      }
    } catch {
      showFormError("An unexpected error occurred");
    } finally {
      setIsSubmitting(false);
    }
  }

  const inputStyle = { background: '#0a0a0a', border: '1px solid #262626', color: '#e5e5e5' };

  return (
    <>
      <Sheet open={open} onOpenChange={(v) => { setOpen(v); if (!v) resetForm(); }}>
        <SheetTrigger asChild>
          <button
            className="admin-squircle-sm flex items-center gap-1.5 px-3 py-[6px] text-[13px] font-medium transition-colors duration-100 cursor-pointer"
            style={{ background: '#e5e5e5', color: '#0a0a0a' }}
            onMouseEnter={(e) => { e.currentTarget.style.background = '#d4d4d4'; }}
            onMouseLeave={(e) => { e.currentTarget.style.background = '#e5e5e5'; }}
          >
            <Plus size={14} strokeWidth={2} />
            Create Event
          </button>
        </SheetTrigger>
        <SheetContent
          side="right"
          className="admin-squircle-sheet-right flex w-full flex-col gap-0 border-l border-[#1e1e1e] bg-[#141414] p-0 text-[#e5e5e5] sm:max-w-[540px]"
        >
          <SheetHeader
            className="px-5 py-4 pr-12"
            style={{ borderBottom: '1px solid #1e1e1e' }}
          >
            <SheetTitle className="text-[15px] font-semibold tracking-[-0.01em]" style={{ color: '#e5e5e5' }}>
              Create Event
            </SheetTitle>
            <SheetDescription className="text-[12px]" style={{ color: '#666' }}>
              Create an event for any club (Admin)
            </SheetDescription>
          </SheetHeader>

          <form onSubmit={handleSubmit} className="flex min-h-0 flex-1 flex-col">
            <div ref={scrollBodyRef} className="flex-1 space-y-4 overflow-y-auto overflow-x-hidden p-3.5 sm:p-5">
              {error && (
                <Alert variant="destructive">
                  <AlertCircle />
                  <AlertTitle>Could not create event</AlertTitle>
                  <AlertDescription>{error}</AlertDescription>
                </Alert>
              )}
            <div className="space-y-1.5">
              <label className="text-[12px] font-medium" style={{ color: '#aaa' }}>Organizing Club <span style={{ color: '#f87171' }}>*</span></label>
              <Select value={selectedClub} onValueChange={setSelectedClub} disabled={isSubmitting}>
                <SelectTrigger className="h-9 text-[13px]">
                  <SelectValue placeholder="Select a club" />
                </SelectTrigger>
                <SelectContent className="max-h-[280px]">
                  {clubs.map((club) => (
                    <SelectItem key={club.id} value={club.club_name}>
                      {club.label || club.club_name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5">
              <label className="text-[12px] font-medium" style={{ color: '#aaa' }}>Event Name <span style={{ color: '#f87171' }}>*</span></label>
              <Input
                name="event_name"
                placeholder="Enter event name"
                required
                aria-invalid={isDuplicateName || errorField === "event_name"}
                disabled={isSubmitting}
                value={eventName}
                onChange={(e) => {
                  setEventName(e.target.value);
                  if (errorField === "event_name") {
                    setError("");
                    setErrorField(null);
                  }
                }}
                className="admin-squircle-sm h-8 text-[13px]"
                style={{
                  ...inputStyle,
                  ...(isDuplicateName || errorField === "event_name"
                    ? { border: '1px solid #f87171' }
                    : {}),
                }}
              />
              {duplicateNameHint && (
                <p role="alert" className="text-[11px] font-medium" style={{ color: '#f87171' }}>
                  {duplicateNameHint}
                </p>
              )}
            </div>

            <div className="space-y-1.5">
              <label className="text-[12px] font-medium" style={{ color: '#aaa' }}>Description <span style={{ color: '#f87171' }}>*</span></label>
              <Textarea
                name="event_description"
                placeholder="Enter event description"
                required
                disabled={isSubmitting}
                value={eventDescription}
                onChange={(e) => setEventDescription(e.target.value)}
                className="admin-squircle-sm min-h-[80px] text-[13px] resize-none"
                style={inputStyle}
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-[12px] font-medium" style={{ color: '#aaa' }}>Event Type <span style={{ color: '#f87171' }}>*</span></label>
              <Select value={eventType} onValueChange={setEventType} disabled={isSubmitting}>
                <SelectTrigger className="h-9 text-[13px]">
                  <SelectValue placeholder="Select type" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="Cultural">Cultural</SelectItem>
                  <SelectItem value="Technical">Technical</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <label className="text-[12px] font-medium" style={{ color: '#888' }}>Price (₹) <span style={{ color: '#f87171' }}>*</span></label>
                <Input
                  type="number"
                  name="event_price"
                  placeholder="Enter price"
                  min="0"
                  max={MAX_EVENT_PRICE}
                  required
                  disabled={isSubmitting}
                  value={eventPrice}
                  onChange={(e) => setEventPrice(e.target.value)}
                  className="admin-squircle-sm h-8 text-[13px]"
                  style={{
                    ...inputStyle,
                    ...(isPriceInvalid ? { border: '1px solid #f87171' } : {}),
                  }}
                />
                {isPriceInvalid && (
                  <p role="alert" className="text-[11px]" style={{ color: '#f87171' }}>
                    Enter a whole number between 0 and ₹{MAX_EVENT_PRICE.toLocaleString("en-IN")}.
                  </p>
                )}
              </div>
              <div className="space-y-1.5">
                <label className="text-[12px] font-medium" style={{ color: '#888' }}>Venue <span style={{ color: '#f87171' }}>*</span></label>
                <Input
                  name="event_venue"
                  placeholder="Enter venue"
                  required
                  disabled={isSubmitting}
                  value={eventVenue}
                  onChange={(e) => setEventVenue(e.target.value)}
                  className="admin-squircle-sm h-8 text-[13px]"
                  style={inputStyle}
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="text-[12px] font-medium" style={{ color: '#888' }}>Start Date <span style={{ color: '#f87171' }}>*</span></label>
              <Input
                type="date"
                name="event_date"
                required
                disabled={isSubmitting}
                value={eventDate}
                onChange={(e) => setEventDate(e.target.value)}
                className="admin-squircle-sm h-8 text-[13px]"
                style={inputStyle}
              />
            </div>

            <div className="admin-squircle-card p-3" style={{ background: '#0f0f0f', border: '1px solid #1e1e1e' }}>
              <label className="flex items-center gap-2 cursor-pointer">
                <input type="checkbox" checked={isMultiDay} onChange={(e) => setIsMultiDay(e.target.checked)} disabled={isSubmitting} className="admin-squircle-xs w-3.5 h-3.5" style={{ accentColor: '#e5e5e5' }} />
                <span className="text-[12px] font-medium" style={{ color: '#aaa' }}>Multi-day event</span>
              </label>
              {isMultiDay && (
                <div className="mt-3 space-y-1.5">
                  <label className="text-[12px] font-medium" style={{ color: '#888' }}>End Date <span style={{ color: '#f87171' }}>*</span></label>
                  <Input
                    type="date"
                    name="event_end_date"
                    required={isMultiDay}
                    disabled={isSubmitting}
                    value={eventEndDate}
                    onChange={(e) => setEventEndDate(e.target.value)}
                    className="admin-squircle-sm h-8 text-[13px]"
                    style={inputStyle}
                  />
                </div>
              )}
            </div>

            <div className="admin-squircle-card p-3" style={{ background: '#0f0f0f', border: '1px solid #1e1e1e' }}>
              <label className="flex items-center gap-2 cursor-pointer">
                <input type="checkbox" checked={hasPairPricing} onChange={(e) => setHasPairPricing(e.target.checked)} disabled={isSubmitting} className="admin-squircle-xs w-3.5 h-3.5" style={{ accentColor: '#e5e5e5' }} />
                <span className="text-[12px] font-medium" style={{ color: '#aaa' }}>Pair ticket pricing</span>
              </label>
              {hasPairPricing && (
                <div className="mt-3 space-y-1.5">
                  <label className="text-[12px] font-medium" style={{ color: '#888' }}>Pair Price (₹) <span style={{ color: '#f87171' }}>*</span></label>
                  <Input
                    type="number"
                    name="event_pair_price"
                    placeholder="Enter pair price"
                    min="0"
                    max={MAX_EVENT_PRICE}
                    required={hasPairPricing}
                    disabled={isSubmitting}
                    value={eventPairPrice}
                    onChange={(e) => setEventPairPrice(e.target.value)}
                    className="admin-squircle-sm h-8 text-[13px]"
                    style={{
                      ...inputStyle,
                      ...(isPairPriceInvalid ? { border: '1px solid #f87171' } : {}),
                    }}
                  />
                  {isPairPriceInvalid && (
                    <p role="alert" className="text-[11px]" style={{ color: '#f87171' }}>
                      Enter a whole number between 0 and ₹{MAX_EVENT_PRICE.toLocaleString("en-IN")}.
                    </p>
                  )}
                </div>
              )}
            </div>

            <div className="space-y-1.5">
              <label className="text-[12px] font-medium" style={{ color: '#888' }}>Event Poster <span style={{ color: '#f87171' }}>*</span></label>
              <Input
                type="file" name="event_poster" accept="image/*" required
                disabled={isSubmitting}
                className="admin-squircle-sm admin-squircle-file h-auto py-1.5 text-[12px] file:mr-3 file:py-1 file:px-3 file:border-0 file:text-[12px] file:font-medium file:cursor-pointer"
                style={{ ...inputStyle, color: '#888' }}
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) {
                    if (!validateFileSize(file)) {
                      setError("Image size must be less than 4MB");
                      setPosterFile(null);
                      setPosterPreviewUrl(null);
                    } else {
                      setError("");
                      setPosterFile(file);
                      setPosterPreviewUrl(URL.createObjectURL(file));
                    }
                  } else {
                    setPosterFile(null);
                    setPosterPreviewUrl(null);
                  }
                }}
              />
              <p className="text-[11px]" style={{ color: '#555' }}>Max 4MB · JPG, PNG, WEBP</p>
              {posterPreviewUrl && (
                <button
                  type="button"
                  onClick={() => setShowPosterPreview(true)}
                  className="admin-squircle-xs flex items-center gap-1.5 mt-1 px-2.5 py-1 text-[11px] font-medium transition-colors cursor-pointer"
                  style={{ background: 'rgba(129,140,248,0.1)', color: '#818cf8', border: '1px solid rgba(129,140,248,0.2)' }}
                >
                  <Eye size={12} />
                  Preview Poster
                </button>
              )}
            </div>
            </div>

            <SheetFooter
              className="flex-row gap-2 px-5 py-3.5"
              style={{
                background: 'rgba(15, 15, 15, 0.7)',
                borderTop: '1px solid #1e1e1e',
              }}
            >
              <Button
                type="button"
                onClick={() => setOpen(false)}
                disabled={isSubmitting}
                className="admin-squircle-sm flex-1 h-8 text-[13px] font-medium cursor-pointer"
                style={{ background: 'transparent', border: '1px solid #262626', color: '#888' }}
              >
                Cancel
              </Button>
              <Button
                type="submit"
                disabled={isSubmitting || !isFormValid}
                className="admin-squircle-sm flex-1 h-8 text-[13px] font-medium transition-all duration-150"
                style={{
                  background: isFormValid && !isSubmitting ? '#e5e5e5' : '#555',
                  color: isFormValid && !isSubmitting ? '#0a0a0a' : '#888',
                  cursor: isFormValid && !isSubmitting ? 'pointer' : 'not-allowed',
                  opacity: isSubmitting ? 0.7 : 1,
                }}
              >
                {isSubmitting ? (
                  <span className="flex items-center gap-2">
                    <Loader2 size={14} className="animate-spin" />
                    Creating…
                  </span>
                ) : (
                  "Create Event"
                )}
              </Button>
            </SheetFooter>
          </form>
        </SheetContent>
      </Sheet>

      {/* Poster Preview Modal */}
      {showPosterPreview && posterPreviewUrl && (
        <Dialog open={showPosterPreview} onOpenChange={setShowPosterPreview}>
          <DialogContent className="sm:max-w-[600px] max-h-[90vh] p-0 gap-0 overflow-hidden" style={{ background: '#141414', border: '1px solid #1e1e1e' }}>
            <div className="flex items-center justify-between px-4 py-3" style={{ borderBottom: '1px solid #1e1e1e' }}>
              <DialogTitle className="text-[13px] font-medium" style={{ color: '#e5e5e5' }}>Poster Preview</DialogTitle>
              <button
                onClick={() => setShowPosterPreview(false)}
                className="admin-squircle-xs p-1 transition-colors cursor-pointer"
                style={{ color: '#888' }}
              >
                <X size={16} />
              </button>
            </div>
            <div className="p-4 flex items-center justify-center" style={{ maxHeight: 'calc(90vh - 60px)', overflow: 'auto' }}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={posterPreviewUrl}
                alt="Event poster preview"
                style={{ maxWidth: '100%', maxHeight: '70vh', objectFit: 'contain', borderRadius: '8px' }}
              />
            </div>
          </DialogContent>
        </Dialog>
      )}
    </>
  );
}
