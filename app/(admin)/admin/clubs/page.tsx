import { prisma } from "@/lib/prisma";
import { createClient } from "@/utils/supabase/server";
import ClubEventsReadOnly from "./club-events-readonly";
import { ClubAccessDeniedAlert, DatabaseConnectingAlert } from "@/components/breeze-admin/AdminStatusStates";

export const dynamic = "force-dynamic";

export default async function Page() {
  try {
    const supabase = await createClient();
    const user = await supabase.auth.getUser();
    const curr_club = await prisma.roles.findFirst({
      where: { email: user.data.user?.email || "" },
    });

    if (!curr_club) {
      return <ClubAccessDeniedAlert />;
    }

    // Fetch club events (read-only)
    const events = await prisma.eventItem.findMany({
      where: { event_org: curr_club.club_name },
      orderBy: { created_at: "desc" },
    });

    // Fetch approved transactions that contain this club's events
    const eventIds = events.map((e) => e.id);

    // Get confirmed event entries for this club's events
    const confirmedEntries = await prisma.confirmedEvent.findMany({
      where: { id: { in: eventIds } },
      include: {
        SubmittedTransaction: true,
        EventItem: true,
      },
    });

    // Filter only approved transactions
    const approvedTransactions = confirmedEntries.filter(
      (ce) => ce.SubmittedTransaction.approved === true
    );

    // Calculate stats
    const totalTicketsSold = approvedTransactions.reduce(
      (sum, ce) => sum + Number(ce.quantity),
      0
    );

    const totalRevenue = approvedTransactions.reduce((sum, ce) => {
      const price = ce.EventItem.event_price;
      return sum + Number(ce.quantity) * price;
    }, 0);

    // Build unique approved transaction list for display
    const uniqueTransactionMap = new Map<string, {
      token: string;
      name: string;
      email: string;
      amount: number;
      created_at: Date;
      events: { name: string; quantity: number; price: number }[];
    }>();

    for (const ce of approvedTransactions) {
      const tx = ce.SubmittedTransaction;
      if (!uniqueTransactionMap.has(tx.token)) {
        uniqueTransactionMap.set(tx.token, {
          token: tx.token,
          name: tx.name,
          email: tx.email,
          amount: 0,
          created_at: tx.created_at,
          events: [],
        });
      }
      const entry = uniqueTransactionMap.get(tx.token)!;
      const eventPrice = ce.EventItem.event_price;
      entry.events.push({
        name: ce.EventItem.event_name,
        quantity: Number(ce.quantity),
        price: eventPrice,
      });
      entry.amount += Number(ce.quantity) * eventPrice;
    }

    const transactionsForDisplay = Array.from(uniqueTransactionMap.values())
      .sort((a, b) => b.created_at.getTime() - a.created_at.getTime());

    return (
      <ClubEventsReadOnly
        clubName={curr_club.club_name}
        events={events}
        totalTicketsSold={totalTicketsSold}
        totalRevenue={totalRevenue}
        approvedTransactions={transactionsForDisplay}
      />
    );
  } catch (error) {
    console.error("Error loading club events:", error);
    return <DatabaseConnectingAlert retryHref="/admin/clubs" />;
  }
}
