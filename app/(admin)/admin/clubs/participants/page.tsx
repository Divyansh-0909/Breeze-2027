import { prisma } from "@/lib/prisma";
import { createClient } from "@/utils/supabase/server";
import { ClubAccessDeniedAlert, DatabaseConnectingAlert } from "@/components/breeze-admin/AdminStatusStates";

export const dynamic = "force-dynamic";

export default async function Page() {
  try {
    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();
    const curr_club = await prisma.roles.findFirst({
      where: { email: user?.email || "" },
    });

  if (!curr_club) {
    return <ClubAccessDeniedAlert />;
  }

  const events = await prisma.eventItem.findMany({
    where: { event_org: curr_club.club_name },
  });

  // Fetch ALL confirmed events for this club in a single query (approved transactions only)
  const allConfirmedEvents = await prisma.confirmedEvent.findMany({
    where: {
      EventItem: {
        event_org: curr_club.club_name,
      },
      SubmittedTransaction: {
        approved: true,
      },
    },
    include: { SubmittedTransaction: true },
  });

  // Group confirmed events by eventItemId
  const confirmedByEvent = new Map<string, typeof allConfirmedEvents>();
  for (const ce of allConfirmedEvents) {
    const key = ce.id;
    if (!confirmedByEvent.has(key)) {
      confirmedByEvent.set(key, []);
    }
    confirmedByEvent.get(key)!.push(ce);
  }

  let grandTotal = 0;

  const eventData = events.map((event) => {
    const users = confirmedByEvent.get(event.id) || [];
    const eventTotal = users.reduce(
      (acc, user) =>
        acc + Number(user.quantity) * Number(event.event_price),
      0
    );
    grandTotal += eventTotal;
    return { event, users, eventTotal };
  });

  return (
    <div className="px-3 py-4 sm:px-8 sm:py-6 max-w-[1200px]">
      {/* Header */}
      <div className="mb-4 sm:mb-6">
        <h1 className="text-[18px] font-semibold tracking-[-0.02em]" style={{ color: '#e5e5e5' }}>
          Participants
        </h1>
        <p className="text-[13px] mt-0.5" style={{ color: '#666' }}>
          Registered participants and revenue per event
        </p>
      </div>

      {/* Summary card */}
      <div className="admin-squircle-card flex flex-wrap items-center gap-4 sm:gap-6 mb-4 sm:mb-6 px-3 py-2.5 sm:px-4 sm:py-3" style={{ background: '#141414', border: '1px solid #1e1e1e' }}>
        <div>
          <p className="text-[11px] font-medium uppercase tracking-wider" style={{ color: '#555' }}>Total Events</p>
          <p className="text-[20px] font-semibold" style={{ color: '#e5e5e5' }}>{eventData.length}</p>
        </div>
        <div className="w-px h-8" style={{ background: '#1e1e1e' }} />
        <div>
          <p className="text-[11px] font-medium uppercase tracking-wider" style={{ color: '#555' }}>Total Revenue</p>
          <p className="text-[20px] font-semibold" style={{ color: '#34d399' }}>₹{grandTotal.toLocaleString()}</p>
        </div>
        <div className="w-px h-8" style={{ background: '#1e1e1e' }} />
        <div>
          <p className="text-[11px] font-medium uppercase tracking-wider" style={{ color: '#555' }}>Total Registrations</p>
          <p className="text-[20px] font-semibold" style={{ color: '#e5e5e5' }}>
            {eventData.reduce((sum, d) => sum + d.users.length, 0)}
          </p>
        </div>
      </div>

      {/* Events list */}
      <div className="space-y-4">
        {eventData.map(({ event, users, eventTotal }) => (
          <div key={event.id} className="rounded-lg overflow-hidden" style={{ border: '1px solid #1e1e1e' }}>
            {/* Event header */}
            <div className="flex items-center justify-between px-4 py-3" style={{ background: '#141414', borderBottom: '1px solid #1e1e1e' }}>
              <div className="flex items-center gap-3">
                <h3 className="text-[14px] font-medium" style={{ color: '#e5e5e5' }}>
                  {event.event_name}
                </h3>
                <span className="text-[11px] px-2 py-0.5 rounded-full font-medium" style={{ background: '#1a1a1a', color: '#888', border: '1px solid #262626' }}>
                  {users.length} participant{users.length !== 1 ? 's' : ''}
                </span>
              </div>
              <span className="text-[13px] font-medium" style={{ color: '#34d399' }}>
                ₹{eventTotal.toLocaleString()}
              </span>
            </div>

            {/* Participant table */}
            {users.length > 0 ? (
              <div>
                {/* Table header */}
                <div className="grid grid-cols-[1.5fr_1.5fr_1fr_1fr_1fr_0.8fr_0.8fr] gap-3 px-4 py-2 text-[11px] font-medium uppercase tracking-wider" style={{ color: '#555', borderBottom: '1px solid #1a1a1a' }}>
                  <div>Name</div>
                  <div>Email</div>
                  <div>Phone</div>
                  <div>Roll No.</div>
                  <div>College</div>
                  <div>Passes</div>
                  <div className="text-right">Value</div>
                </div>
                {/* Table rows */}
                {users.map((user) => (
                  <div
                    key={user.token}
                    className="grid grid-cols-[1.5fr_1.5fr_1fr_1fr_1fr_0.8fr_0.8fr] gap-3 px-4 py-2.5 text-[13px] transition-colors duration-75 hover:bg-[#111]"
                    style={{ borderBottom: '1px solid #141414' }}
                  >
                    <div className="font-medium truncate" style={{ color: '#e5e5e5' }}>{user.SubmittedTransaction.name}</div>
                    <div className="truncate" style={{ color: '#888' }}>{user.SubmittedTransaction.email}</div>
                    <div style={{ color: '#888' }}>{user.SubmittedTransaction.phone}</div>
                    <div style={{ color: '#888' }}>{user.SubmittedTransaction.address}</div>
                    <div className="truncate" style={{ color: '#666' }}>{user.SubmittedTransaction.student_details || "-"}</div>
                    <div style={{ color: '#e5e5e5' }}>{Number(user.quantity)}</div>
                    <div className="text-right font-medium" style={{ color: '#e5e5e5' }}>₹{Number(user.quantity) * Number(event.event_price)}</div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="px-4 py-8 text-center">
                <p className="text-[13px]" style={{ color: '#555' }}>No participants yet</p>
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  );
  } catch (error) {
    console.error("Error loading club participants:", error);
    return <DatabaseConnectingAlert retryHref="/admin/clubs/participants" />;
  }
}
