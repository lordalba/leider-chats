import { fold } from "./chatList";

// Same limit the server enforces on group names (trimmed).
export const GROUP_NAME_MAX = 50;

export function filterFriends(friends, query) {
  const q = fold(query).trim();
  if (!q) return friends;
  return friends.filter((f) => fold(f.username).includes(q));
}

// Footer button of the friend step. One pick opens the direct chat straight
// away; two or more go on to the group step.
export function primaryAction(selectedIds, friends) {
  if (selectedIds.length === 1) {
    const friend = friends.find((f) => f._id === selectedIds[0]);
    return { kind: "direct", label: `Chat with ${friend ? friend.username : "friend"}` };
  }
  if (selectedIds.length > 1) return { kind: "next", label: "Next" };
  return { kind: "none", label: "Next" };
}

export function groupNameValid(name) {
  const n = String(name == null ? "" : name).trim().length;
  return n >= 1 && n <= GROUP_NAME_MAX;
}

// The create endpoint expects the creator among the participants.
export function chatParticipants(selectedIds, myId) {
  return selectedIds.includes(myId) ? [...selectedIds] : [...selectedIds, myId];
}

// "30 • Drummer • Haifa", skipping fields the profile doesn't have.
export function personDetails(person) {
  if (!person) return "";
  return [person.age, person.profession, person.location]
    .filter((v) => v != null && String(v).trim() !== "")
    .join(" • ");
}

export function createErrorMessage(error) {
  const data = error && error.response && error.response.data;
  if (data && typeof data.message === "string" && data.message) return data.message;
  return "Couldn't create the chat. Try again.";
}
