"use client";
import { EventItem, Roles } from "@prisma/client";
import { toggleEventRegistration } from "./actions";
import { useTransition, useState } from "react";
import { useRouter } from "next/navigation";
import { Switch } from "@/components/ui/switch";
import { PanelRightOpen } from "lucide-react";
import { FloatingAlertStack, FloatingStatusAlert } from "@/components/breeze-admin/AdminStatusStates";
import { EditEventDialog } from "./edit-event-dialog";

export default function EventTable({
  curr_club,
  events,
}: {
  curr_club: Roles;
  events: EventItem[];
}) {
  const [isPending, startTransition] = useTransition();
  const router = useRouter();
  const [selectedEvent, setSelectedEvent] = useState<EventItem | null>(null);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [statusAlert, setStatusAlert] = useState<{ variant: "success" | "destructive"; title: string; message: string } | null>(null);

  if (events.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center py-16">
        <div className="w-10 h-10 rounded-lg flex items-center justify-center mb-3" style={{ background: '#1a1a1a', border: '1px solid #262626' }}>
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#555" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
            <rect x="3" y="4" width="18" height="18" rx="2" ry="2" />
            <line x1="16" y1="2" x2="16" y2="6" />
            <line x1="8" y1="2" x2="8" y2="6" />
            <line x1="3" y1="10" x2="21" y2="10" />
          </svg>
        </div>
        <p className="text-[13px] font-medium" style={{ color: '#888' }}>No events yet</p>
        <p className="text-[12px] mt-1" style={{ color: '#555' }}>Create your first event to get started</p>
      </div>
    );
  }

  return (
    <>
      {statusAlert && (
        <FloatingAlertStack>
          <FloatingStatusAlert
            variant={statusAlert.variant}
            title={statusAlert.title}
            message={statusAlert.message}
            dismissLabel="Dismiss update"
            onDismiss={() => setStatusAlert(null)}
          />
        </FloatingAlertStack>
      )}
      <div className="admin-squircle-panel overflow-x-auto" style={{ border: '1px solid #1e1e1e' }}>
        <div className="min-w-[640px]">
          {/* Table header */}
          <div className="grid grid-cols-[2fr_1.2fr_1fr_1fr_100px_68px] gap-4 px-3 py-2.5 text-[11px] font-medium uppercase tracking-wider sm:px-4" style={{ background: '#141414', color: '#555', borderBottom: '1px solid #1e1e1e' }}>
            <div>Event</div>
            <div>Venue</div>
            <div>Price</div>
            <div>Date</div>
            <div>Status</div>
            <div className="text-right">Details</div>
          </div>

          {/* Table body */}
          {events.map((event) => (
            <div
              key={event.id}
              className="grid grid-cols-[2fr_1.2fr_1fr_1fr_100px_68px] gap-4 px-3 py-3 items-center transition-colors duration-75 hover:bg-[#141414] sm:px-4"
              style={{ borderBottom: '1px solid #1a1a1a' }}
            >
              {/* Event name + description */}
              <div className="min-w-0">
                <p className="text-[13px] font-medium truncate" style={{ color: '#e5e5e5' }}>
                  {event.event_name}
                </p>
                <p className="text-[12px] truncate mt-0.5" style={{ color: '#555' }}>
                  {event.event_description}
                </p>
              </div>

              {/* Venue */}
              <div className="text-[13px]" style={{ color: '#888' }}>
                {event.event_venue || "-"}
              </div>

              {/* Price */}
              <div>
                <span className="text-[13px] font-medium" style={{ color: '#e5e5e5' }}>
                  ₹{event.event_price}
                </span>
                {event.event_pair_price && (
                  <span className="text-[11px] ml-1.5" style={{ color: '#555' }}>
                    / ₹{event.event_pair_price} pair
                  </span>
                )}
              </div>

              {/* Date */}
              <div>
                <span className="text-[13px]" style={{ color: '#888' }}>{event.event_date}</span>
                {event.event_end_date && (
                  <span className="text-[11px] block" style={{ color: '#555' }}>
                    → {event.event_end_date}
                  </span>
                )}
              </div>

              {/* Registration toggle */}
              <div className="flex items-center gap-2">
                <Switch
                  checked={event.registration_open}
                  disabled={isPending}
                  className="data-[state=checked]:bg-emerald-600 data-[state=unchecked]:bg-[#333] [&>span]:bg-white h-[18px] w-[32px] [&>span]:h-[14px] [&>span]:w-[14px]"
                  onCheckedChange={(checked) => {
                    startTransition(async () => {
                      const result = await toggleEventRegistration(event.id, checked);
                      if (result.success) {
                        setStatusAlert({
                          variant: "success",
                          title: "Registration updated",
                          message: `${event.event_name} is now ${checked ? "open" : "closed"}.`,
                        });
                        router.refresh();
                      } else {
                        setStatusAlert({
                          variant: "destructive",
                          title: "Update failed",
                          message: result.error || "Only Breeze Admin can modify event registration.",
                        });
                      }
                    });
                  }}
                />
                <span className="text-[11px] font-medium" style={{ color: event.registration_open ? '#34d399' : '#666' }}>
                  {event.registration_open ? "Open" : "Closed"}
                </span>
              </div>

              {/* Details button */}
              <div className="flex justify-end">
                <button
                  type="button"
                  aria-label={`Open details for ${event.event_name}`}
                  title="Open event details"
                  onClick={() => { setSelectedEvent(event); setDialogOpen(true); }}
                  className="admin-squircle-sm inline-flex h-8 w-8 cursor-pointer items-center justify-center border border-[#262626] bg-[#1a1a1a] text-[#ccc] transition-colors hover:border-[#333] hover:bg-[#222] hover:text-white"
                >
                  <PanelRightOpen className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>

      <EditEventDialog
        event={selectedEvent}
        existingEvents={events.map((e) => ({ id: e.id, event_name: e.event_name }))}
        open={dialogOpen}
        onOpenChange={setDialogOpen}
        curr_club={curr_club}
      />
    </>
  );
}
