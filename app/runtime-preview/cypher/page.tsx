import { notFound } from "next/navigation";
import CypherGatePreview from "@/components/gullyverse-runtime/CypherGatePreview";
import { hasIsolatedPreviewBackend } from "@/lib/preview-backend";
import { readCypherEvents } from "@/lib/events/cypher-catalog";
import { isCypherStart } from "@/components/gullyverse-runtime/cypher-map";
import "@/components/gullyverse-runtime/journey.css";

export const dynamic = "force-dynamic";

export default async function CypherPreviewPage({ searchParams }: { searchParams: Promise<{ start?: string; team?: string; event?: string }> }) {
  if (process.env.GULLYVERSE_RUNTIME_PREVIEW !== "1") notFound();
  const { start, team, event } = await searchParams;
  const isolated = hasIsolatedPreviewBackend();
  const events = isolated ? await readCypherEvents() : null;
  return <CypherGatePreview
    start={start === "quarry" || isCypherStart(start) ? start : "market"}
    team={team} initialEvent={start === "events" ? event : undefined}
    canSendContact={isolated}
    catalog={events}
  />;
}
