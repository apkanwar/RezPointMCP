"use client";

// Lets any part of the page open the header's Pro modal.
export const OPEN_PRO_EVENT = "rezpoint:open-pro";

export function openProModal() {
  window.dispatchEvent(new Event(OPEN_PRO_EVENT));
}
