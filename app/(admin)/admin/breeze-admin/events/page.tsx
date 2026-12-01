import { prisma } from "@/lib/prisma";
import EventsTable from "./events-table";
import AddEvent from "./add-event";
import { mergeClubs } from "@/lib/clubs";
import { DatabaseConnectingAlert } from "@/components/breeze-admin/AdminStatusStates";

export default async function Page() {
  try {
    const culturalEvents = await prisma.eventItem.findMany({
      where: { event_type: "Cultural" },
      orderBy: { created_at: "desc" },
    });

    const technicalEvents = await prisma.eventItem.findMany({
      where: { event_type: "Technical" },
      orderBy: { created_at: "desc" },
    });

    const allEvents = await prisma.eventItem.findMany({
      orderBy: { created_at: "desc" },
    });

    const dbClubs = await prisma.roles.findMany({
      select: { club_name: true },
    });

    const existingOrgs = allEvents
      .map((e) => e.event_org)
      .filter((org): org is string => Boolean(org));

    const uniqueClubs = mergeClubs([
      ...dbClubs.map((c) => c.club_name),
      ...existingOrgs,
    ]);
    const existingEventNames = allEvents.map((e) => e.event_name);

  return (
    <div className="px-3 py-4 sm:px-8 sm:py-6 max-w-[1200px]">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 mb-4 sm:mb-6">
        <div>
          <h1 className="text-[18px] font-semibold tracking-[-0.02em]" style={{ color: '#e5e5e5' }}>
            Events
          </h1>
          <p className="text-[13px] mt-0.5" style={{ color: '#666' }}>
            Manage all events across clubs
          </p>
        </div>
        <AddEvent clubs={uniqueClubs} existingEventNames={existingEventNames} />
      </div>

      {/* Stats */}
      <div className="admin-squircle-card flex flex-wrap items-center gap-4 sm:gap-6 mb-4 sm:mb-6 px-3 py-2.5 sm:px-4 sm:py-3" style={{ background: '#141414', border: '1px solid #1e1e1e' }}>
        <div>
          <p className="text-[11px] font-medium uppercase tracking-wider" style={{ color: '#555' }}>All</p>
          <p className="text-[20px] font-semibold" style={{ color: '#e5e5e5' }}>{allEvents.length}</p>
        </div>
        <div className="w-px h-8" style={{ background: '#1e1e1e' }} />
        <div>
          <p className="text-[11px] font-medium uppercase tracking-wider" style={{ color: '#555' }}>Cultural</p>
          <p className="text-[20px] font-semibold" style={{ color: '#818cf8' }}>{culturalEvents.length}</p>
        </div>
        <div className="w-px h-8" style={{ background: '#1e1e1e' }} />
        <div>
          <p className="text-[11px] font-medium uppercase tracking-wider" style={{ color: '#555' }}>Technical</p>
          <p className="text-[20px] font-semibold" style={{ color: '#38bdf8' }}>{technicalEvents.length}</p>
        </div>
      </div>

      <EventsTable
        allEvents={allEvents}
        culturalEvents={culturalEvents}
        technicalEvents={technicalEvents}
      />
    </div>
  );
  } catch (error) {
    console.error("Error loading events:", error);
    return <DatabaseConnectingAlert retryHref="/admin/breeze-admin/events" />;
  }
}

export const dynamic = "force-dynamic";
