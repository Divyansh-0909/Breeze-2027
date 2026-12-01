"use server"

import { prisma } from "@/lib/prisma";
import { revalidatePath } from "next/cache";
import { createClient } from "@/utils/supabase/server";
import { requireBreezeAdmin } from "@/lib/auth";
import { findConflictingEvent, isDuplicateEventDbError, parseAndValidateEventFormData } from "@/lib/events/server";
import { duplicateEventErrorMessage } from "@/lib/events/validation";

export async function createEvent(formData: FormData) {
  // Verify BREEZE admin access
  const adminCheck = await requireBreezeAdmin();
  if (adminCheck.authorized === false) {
    return { success: false, error: "Unauthorized" };
  }

  const validated = parseAndValidateEventFormData(formData);
  if (!validated.success) {
    return { success: false, error: validated.error };
  }

  const eventData = validated.data;
  const eventPoster = formData.get("event_poster") as File;
  if (!eventPoster || eventPoster.size === 0) {
    return { success: false, error: "Event poster is required" };
  }
  if (eventPoster.size > 4 * 1024 * 1024) {
    return { success: false, error: "Image size must be less than 4MB" };
  }

  const conflict = await findConflictingEvent(eventData.event_name);
  if (conflict) {
    return { success: false, error: duplicateEventErrorMessage(eventData.event_name), field: "event_name" as const };
  }

  const supabase = await createClient();
  let uploadedPath: string | null = null;

  try {
    const { data, error } = await supabase.storage
      .from("assets")
      .upload(`${Date.now()}_${eventPoster.name}`, eventPoster);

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

    revalidatePath("/admin/breeze-admin/events");
    revalidatePath("/admin/clubs");
    revalidatePath("/events");
    return { success: true };
  } catch (error) {
    if (uploadedPath) {
      await supabase.storage.from("assets").remove([uploadedPath]).catch(() => {});
    }
    if (isDuplicateEventDbError(error)) {
      return { success: false, error: duplicateEventErrorMessage(eventData.event_name), field: "event_name" as const };
    }
    console.error("Failed to create event:", error);
    return { success: false, error: "Failed to create event" };
  }
}


export async function toggleEventRegistration(eventId: string, registrationOpen: boolean) {
  // Verify BREEZE admin access
  const adminCheck = await requireBreezeAdmin();
  if (adminCheck.authorized === false) {
    return { success: false, error: "Unauthorized" };
  }

  try {
    await prisma.eventItem.update({
      where: { id: eventId },
      data: { registration_open: registrationOpen },
    });
    revalidatePath("/admin/breeze-admin/events");
    revalidatePath("/admin/clubs");
    revalidatePath("/events");
    return { success: true };
  } catch (error) {
    return { success: false, error: "Failed to toggle registration" };
  }
}

export async function updateEvent(eventId: string, formData: FormData) {
  // Verify BREEZE admin access
  const adminCheck = await requireBreezeAdmin();
  if (adminCheck.authorized === false) {
    return { success: false, error: "Unauthorized" };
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

  const eventPoster = formData.get("event_poster") as File;
  if (eventPoster && eventPoster.size > 4 * 1024 * 1024) {
    return { success: false, error: "Image size must be less than 4MB" };
  }

  const supabase = await createClient();
  let uploadedPath: string | null = null;

  try {
    let imageUrl: string | undefined = undefined;

    if (eventPoster && eventPoster.size > 0) {
      const { data, error } = await supabase.storage
        .from("assets")
        .upload(`${Date.now()}_${eventPoster.name}`, eventPoster);

      if (error) {
        return { success: false, error: "Failed to upload image" };
      }

      uploadedPath = data.path;
      const { data: publicUrlData } = supabase.storage.from("assets").getPublicUrl(data.path);
      imageUrl = publicUrlData.publicUrl;
    }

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
        ...(imageUrl && { image_url: imageUrl }),
      },
    });

    revalidatePath("/admin/breeze-admin/events");
    revalidatePath("/admin/clubs");
    revalidatePath("/events");
    return { success: true };
  } catch (error) {
    if (uploadedPath) {
      await supabase.storage.from("assets").remove([uploadedPath]).catch(() => {});
    }
    if (isDuplicateEventDbError(error)) {
      return { success: false, error: duplicateEventErrorMessage(eventData.event_name), field: "event_name" as const };
    }
    console.error("Failed to update event:", error);
    return { success: false, error: "Failed to update event" };
  }
}

export async function deleteEvent(eventId: string) {
  // Verify BREEZE admin access
  const adminCheck = await requireBreezeAdmin();
  if (adminCheck.authorized === false) {
    return { success: false, error: "Unauthorized" };
  }

  try {
    await prisma.eventItem.delete({
      where: { id: eventId },
    });
    revalidatePath("/admin/breeze-admin/events");
    revalidatePath("/admin/clubs");
    revalidatePath("/events");
    return { success: true };
  } catch (error) {
    return { success: false, error: "Failed to delete event" };
  }
}
