"use server"

import { prisma } from "@/lib/prisma";
import { revalidatePath } from "next/cache";
import { createClient } from "@/utils/supabase/server";
import { verifyAuth } from "@/lib/auth";
import { findConflictingEvent, isDuplicateEventDbError, parseAndValidateEventFormData } from "@/lib/events/server";
import { duplicateEventErrorMessage } from "@/lib/events/validation";

/**
 * Clubs cannot create events. Only BREEZE admin can create events.
 * This action is kept for backward compatibility but will reject non-admin requests.
 */
export async function createEvent(formData: FormData) {
  const auth = await verifyAuth();
  if (auth.authenticated === false) {
    return { success: false, error: "Unauthorized" };
  }

  // Only BREEZE admin can create events
  if (!auth.isBreezeAdmin) {
    return { success: false, error: "Only Breeze Admin can create events. Please contact the admin team." };
  }

  const validated = parseAndValidateEventFormData(formData);
  if (!validated.success) {
    return { success: false, error: validated.error };
  }

  const eventData = validated.data;
  const conflict = await findConflictingEvent(eventData.event_name);
  if (conflict) {
    return { success: false, error: duplicateEventErrorMessage(eventData.event_name), field: "event_name" as const };
  }

  const eventPoster = formData.get("event_poster") as File;
  if (!eventPoster || eventPoster.size === 0) {
    return { success: false, error: "Event poster is required" };
  }

  const supabase = await createClient();
  let uploadedPath: string | null = null;

  try {
    const { data, error } = await supabase.storage.from("assets").upload(`${Date.now()}_${eventPoster.name}`, eventPoster);
    if (error) {
      return { success: false, error: "Failed to upload image" };
    }

    uploadedPath = data.path;
    const { data: publicUrlData } = supabase.storage.from("assets").getPublicUrl(data.path);

    await prisma.eventItem.create({
      data: {
        event_name: eventData.event_name,
        event_description: eventData.event_description,
        event_price: eventData.event_price,
        event_org: eventData.event_org,
        event_date: eventData.event_date,
        event_venue: eventData.event_venue,
        event_type: eventData.event_type,
        image_url: publicUrlData.publicUrl,
        registration_open: true,
        event_end_date: eventData.event_end_date,
        event_pair_price: eventData.event_pair_price,
      },
    });
    revalidatePath("/admin/clubs");
    revalidatePath("/admin/breeze-admin/events");
    return { success: true };
  } catch (error) {
    if (uploadedPath) {
      await supabase.storage.from("assets").remove([uploadedPath]).catch(() => {});
    }
    if (isDuplicateEventDbError(error)) {
      return { success: false, error: duplicateEventErrorMessage(eventData.event_name), field: "event_name" as const };
    }
    return { success: false, error: "Failed to create event" };
  }
}

/**
 * Clubs cannot delete events. Only BREEZE admin can delete events.
 */
export async function deleteEvent(eventId: string) {
  const auth = await verifyAuth();
  if (auth.authenticated === false) {
    return { success: false, error: "Unauthorized" };
  }

  // Only BREEZE admin can delete events
  if (!auth.isBreezeAdmin) {
    return { success: false, error: "Only Breeze Admin can delete events. Please contact the admin team." };
  }

  const event = await prisma.eventItem.findUnique({
    where: { id: eventId },
    select: { event_org: true },
  });

  if (!event) {
    return { success: false, error: "Event not found" };
  }

  try {
    await prisma.eventItem.delete({
      where: {
        id: eventId
      }
    });
    revalidatePath("/admin/clubs");
    return { success: true };
  } catch (error) {
    return { success: false, error: 'Failed to delete event' };
  }
}

/**
 * Clubs cannot update events. Only BREEZE admin can update events.
 */
export async function updateEvent(eventId: string, formData: FormData) {
  const auth = await verifyAuth();
  if (auth.authenticated === false) {
    return { success: false, error: "Unauthorized" };
  }

  // Only BREEZE admin can update events
  if (!auth.isBreezeAdmin) {
    return { success: false, error: "Only Breeze Admin can update events. Please contact the admin team." };
  }

  const event = await prisma.eventItem.findUnique({
    where: { id: eventId },
    select: { event_org: true },
  });

  if (!event) {
    return { success: false, error: "Event not found" };
  }

  const validated = parseAndValidateEventFormData(formData);
  if (!validated.success) {
    return { success: false, error: validated.error };
  }

  const eventData = validated.data;
  const conflict = await findConflictingEvent(eventData.event_name, eventId);
  if (conflict) {
    return { success: false, error: duplicateEventErrorMessage(eventData.event_name), field: "event_name" as const };
  }

  try {
    await prisma.eventItem.update({
      where: { id: eventId },
      data: {
        event_name: eventData.event_name,
        event_description: eventData.event_description,
        event_price: eventData.event_price,
        event_org: eventData.event_org,
        event_venue: eventData.event_venue,
        event_date: eventData.event_date,
        event_type: eventData.event_type,
        event_end_date: eventData.event_end_date,
        event_pair_price: eventData.event_pair_price,
      },
    });

    revalidatePath("/admin/clubs");
    revalidatePath("/admin/breeze-admin/events");
    revalidatePath("/events");
    return { success: true };
  } catch (error) {
    if (isDuplicateEventDbError(error)) {
      return { success: false, error: duplicateEventErrorMessage(eventData.event_name), field: "event_name" as const };
    }
    return { success: false, error: "Failed to update event" };
  }
}

/**
 * Clubs cannot toggle event registration. Only BREEZE admin can do this.
 */
export async function toggleEventRegistration(eventId: string, registrationOpen: boolean) {
  const auth = await verifyAuth();
  if (auth.authenticated === false) {
    return { success: false, error: "Unauthorized" };
  }

  // Only BREEZE admin can toggle registration
  if (!auth.isBreezeAdmin) {
    return { success: false, error: "Only Breeze Admin can modify event registration. Please contact the admin team." };
  }

  const event = await prisma.eventItem.findUnique({
    where: { id: eventId },
    select: { event_org: true },
  });

  if (!event) {
    return { success: false, error: "Event not found" };
  }

  try {
    await prisma.eventItem.update({
      where: { id: eventId },
      data: { registration_open: registrationOpen },
    });
    revalidatePath("/admin/clubs");
    revalidatePath("/admin/breeze-admin/events");
    revalidatePath("/events");
    return { success: true };
  } catch (error) {
    return { success: false, error: "Failed to toggle registration" };
  }
}
