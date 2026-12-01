import { test } from "node:test";
import assert from "node:assert/strict";
import {
  duplicateEventErrorMessage,
  hasDuplicateEventName,
  MAX_EVENT_PRICE,
  normalizeEventName,
  validateEventInput,
  validateEventSubmission,
} from "../../lib/events/validation";

test("normalizeEventName trims surrounding whitespace cleanly", () => {
  assert.equal(normalizeEventName("  Code Sprint 2027  "), "Code Sprint 2027");
});

test("hasDuplicateEventName detects exact, case-insensitive, and trimmed duplicates while allowing same-event edits", () => {
  const existing = ["3 day fest", "Code Sprint 2027"];

  assert.equal(hasDuplicateEventName("3 day fest", existing), true);
  assert.equal(hasDuplicateEventName("  3 DAY FEST ", existing), true);
  assert.equal(hasDuplicateEventName("code sprint 2027", existing), true);
  assert.equal(hasDuplicateEventName("Hackathon 2027", existing), false);

  // Editing an existing event: keeping same name or changing casing stays valid; colliding with another event is blocked
  assert.equal(hasDuplicateEventName("3 Day Fest", existing, "3 day fest"), false);
  assert.equal(hasDuplicateEventName("Code Sprint 2027", existing, "3 day fest"), true);

  // ID-aware check flags pre-existing duplicate rows while still letting a unique row keep/recase its own name
  const entries = [
    { id: "id-1", event_name: "3 day fest" },
    { id: "id-2", event_name: "3 day fest" },
    { id: "id-3", event_name: "Code Sprint 2027" },
  ];
  assert.equal(hasDuplicateEventName("3 day fest", entries, "3 day fest", "id-2"), true);
  assert.equal(hasDuplicateEventName("3 day fest (updated)", entries, "3 day fest", "id-2"), false);
  assert.equal(hasDuplicateEventName("code sprint 2027", entries, "Code Sprint 2027", "id-3"), false);
  assert.equal(hasDuplicateEventName("code sprint 2027", entries, "3 day fest", "id-1"), true);
});

test("validateEventInput enforces non-empty trimmed strings and SmallInt rupee bounds", () => {
  const valid = validateEventInput({
    event_name: "  Robo Wars  ",
    event_description: "  Bot battle ",
    event_org: "  IEEE ",
    event_venue: "  Audi ",
    event_date: "  Feb 10th 2027 ",
    event_type: "Technical",
    event_price: 250,
    event_end_date: "  Feb 11th 2027 ",
    event_pair_price: 400,
  });
  assert.equal(valid.success, true);
  if (valid.success) {
    assert.equal(valid.data.event_name, "Robo Wars");
    assert.equal(valid.data.event_end_date, "Feb 11th 2027");
  }

  const blankName = validateEventInput({
    event_name: "   ",
    event_description: "desc",
    event_org: "IEEE",
    event_venue: "Audi",
    event_date: "Feb 10th 2027",
    event_type: "Technical",
    event_price: 100,
  });
  assert.equal(blankName.success, false);
  assert.equal(blankName.field, "event_name");

  const hugePrice = validateEventInput({
    event_name: "Big Event",
    event_description: "desc",
    event_org: "IEEE",
    event_venue: "Audi",
    event_date: "Feb 10th 2027",
    event_type: "Technical",
    event_price: MAX_EVENT_PRICE + 1,
  });
  assert.equal(hugePrice.success, false);
  assert.equal(hugePrice.field, "event_price");
});

test("validateEventSubmission rejects duplicate names and missing conditional fields", () => {
  const form = new FormData();
  form.set("event_name", "  code sprint 2027 ");
  form.set("event_description", "Coding contest");
  form.set("event_org", "AURA");
  form.set("event_venue", "Lab");
  form.set("event_date", "Feb 10th 2027");
  form.set("event_type", "Technical");
  form.set("event_price", "100");

  const dup = validateEventSubmission(form, { existingEventNames: ["Code Sprint 2027"] });
  assert.equal(dup.success, false);
  if (!dup.success) {
    assert.equal(dup.field, "event_name");
    assert.equal(dup.error, duplicateEventErrorMessage("code sprint 2027"));
  }

  form.set("event_name", "Unique Fest");
  form.set("event_end_date", "   ");
  const badEndDate = validateEventSubmission(form, { existingEventNames: ["Code Sprint 2027"] });
  assert.equal(badEndDate.success, false);
  if (!badEndDate.success) {
    assert.equal(badEndDate.field, "event_end_date");
  }
});
