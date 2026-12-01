"use client";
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
import { Roles } from "@prisma/client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { format } from "date-fns";
import { createEvent } from "./actions";
import { AlertCircle, Plus } from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";

export default function AddEvent({ curr_club }: { curr_club: Roles }) {
  const [open, setOpen] = useState(false);
  const [error, setError] = useState("");
  const [isMultiDay, setIsMultiDay] = useState(false);
  const [hasPairPricing, setHasPairPricing] = useState(false);
  const [eventType, setEventType] = useState("Cultural");
  const router = useRouter();

  const MAX_FILE_SIZE = 4 * 1024 * 1024;

  const validateFileSize = (file: File) => file.size <= MAX_FILE_SIZE;

  const formatDate = (dateString: string) => {
    const date = new Date(dateString);
    return format(date, "MMM do yyyy");
  };

  async function handleSubmit(formData: FormData) {
    const posterFile = formData.get("event_poster") as File;
    if (!validateFileSize(posterFile)) {
      setError("Image size must be less than 4MB");
      return;
    }

    const rawDate = formData.get("event_date") as string;
    const formattedDate = formatDate(rawDate);
    const rawEndDate = formData.get("event_end_date") as string;
    const formattedEndDate = rawEndDate ? formatDate(rawEndDate) : null;

    const modifiedFormData = new FormData();
    formData.forEach((value, key) => {
      if (key === "event_date") {
        modifiedFormData.append(key, formattedDate);
      } else if (key === "event_end_date" && formattedEndDate) {
        modifiedFormData.append(key, formattedEndDate);
      } else {
        modifiedFormData.append(key, value);
      }
    });
    modifiedFormData.set("event_type", eventType);

    const result = await createEvent(modifiedFormData);
    if (result.success) {
      setOpen(false);
      setError("");
      setIsMultiDay(false);
      setHasPairPricing(false);
      setEventType("Cultural");
      router.refresh();
    } else {
      setError(result.error || "An error occurred");
    }
  }

  const inputStyle = {
    background: '#0a0a0a',
    border: '1px solid #262626',
    color: '#e5e5e5',
  };

  return (
    <Sheet open={open} onOpenChange={setOpen}>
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
            Add a new event for {curr_club.club_name}
          </SheetDescription>
        </SheetHeader>

        <form action={handleSubmit} className="flex min-h-0 flex-1 flex-col">
          <div className="flex-1 space-y-4 overflow-y-auto overflow-x-hidden p-3.5 sm:p-5">
            {error && (
              <Alert variant="destructive">
                <AlertCircle />
                <AlertTitle>Could not create event</AlertTitle>
                <AlertDescription>{error}</AlertDescription>
              </Alert>
            )}
            <input type="hidden" name="event_org" value={curr_club.club_name} />

          <div className="space-y-1.5">
            <label className="text-[12px] font-medium" style={{ color: '#aaa' }}>Event Name</label>
            <Input name="event_name" placeholder="e.g., Annual Music Concert" required className="admin-squircle-sm h-8 text-[13px]" style={inputStyle} />
          </div>

          <div className="space-y-1.5">
            <label className="text-[12px] font-medium" style={{ color: '#aaa' }}>Description</label>
            <Textarea name="event_description" placeholder="Describe the event..." required className="admin-squircle-sm min-h-[80px] text-[13px] resize-none" style={inputStyle} />
          </div>

          <div className="space-y-1.5">
            <label className="text-[12px] font-medium" style={{ color: '#aaa' }}>Event Type</label>
            <Select value={eventType} onValueChange={setEventType}>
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
              <label className="text-[12px] font-medium" style={{ color: '#888' }}>Price (₹)</label>
              <Input type="number" name="event_price" placeholder="500" min="0" required className="admin-squircle-sm h-8 text-[13px]" style={inputStyle} />
            </div>
            <div className="space-y-1.5">
              <label className="text-[12px] font-medium" style={{ color: '#888' }}>Venue</label>
              <Input name="event_venue" placeholder="Main Auditorium" required className="admin-squircle-sm h-8 text-[13px]" style={inputStyle} />
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="text-[12px] font-medium" style={{ color: '#888' }}>Start Date</label>
            <Input type="date" name="event_date" required className="admin-squircle-sm h-8 text-[13px]" style={inputStyle} />
          </div>

          {/* Multi-day toggle */}
          <div className="admin-squircle-card p-3" style={{ background: '#0f0f0f', border: '1px solid #1e1e1e' }}>
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={isMultiDay}
                onChange={(e) => setIsMultiDay(e.target.checked)}
                className="admin-squircle-xs w-3.5 h-3.5"
                style={{ accentColor: '#e5e5e5' }}
              />
              <span className="text-[12px] font-medium" style={{ color: '#aaa' }}>Multi-day event</span>
            </label>
            {isMultiDay && (
              <div className="mt-3 space-y-1.5">
                <label className="text-[12px] font-medium" style={{ color: '#888' }}>End Date</label>
                <Input type="date" name="event_end_date" required={isMultiDay} className="admin-squircle-sm h-8 text-[13px]" style={inputStyle} />
              </div>
            )}
          </div>

          {/* Pair pricing toggle */}
          <div className="admin-squircle-card p-3" style={{ background: '#0f0f0f', border: '1px solid #1e1e1e' }}>
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={hasPairPricing}
                onChange={(e) => setHasPairPricing(e.target.checked)}
                className="admin-squircle-xs w-3.5 h-3.5"
                style={{ accentColor: '#e5e5e5' }}
              />
              <span className="text-[12px] font-medium" style={{ color: '#aaa' }}>Pair ticket pricing</span>
            </label>
            {hasPairPricing && (
              <div className="mt-3 space-y-1.5">
                <label className="text-[12px] font-medium" style={{ color: '#888' }}>Pair Price (₹)</label>
                <Input type="number" name="event_pair_price" placeholder="800" min="0" required={hasPairPricing} className="admin-squircle-sm h-8 text-[13px]" style={inputStyle} />
              </div>
            )}
          </div>

          <div className="space-y-1.5">
            <label className="text-[12px] font-medium" style={{ color: '#888' }}>Event Poster</label>
            <Input
              type="file"
              name="event_poster"
              accept="image/*"
              required
              className="admin-squircle-sm admin-squircle-file h-auto py-1.5 text-[12px] file:mr-3 file:py-1 file:px-3 file:border-0 file:text-[12px] file:font-medium file:cursor-pointer"
              style={{ ...inputStyle, color: '#888' }}
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file && !validateFileSize(file)) setError("Image size must be less than 4MB");
                else setError("");
              }}
            />
            <p className="text-[11px]" style={{ color: '#555' }}>Max 4MB · JPG, PNG, WEBP</p>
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
              className="admin-squircle-sm flex-1 h-8 text-[13px] font-medium cursor-pointer"
              style={{ background: 'transparent', border: '1px solid #262626', color: '#888' }}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              className="admin-squircle-sm flex-1 h-8 text-[13px] font-medium cursor-pointer"
              style={{ background: '#e5e5e5', color: '#0a0a0a' }}
            >
              Create Event
            </Button>
          </SheetFooter>
        </form>
      </SheetContent>
    </Sheet>
  );
}
