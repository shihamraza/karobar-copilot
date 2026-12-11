// Order status model (SRS Appendix A). Pure rules, shared by the board, the bot and the tests.
export type Status =
  | "new"
  | "confirmed"
  | "in_production"
  | "ready"
  | "out_for_delivery"
  | "delivered"
  | "cancelled";
export type Fulfilment = "delivery" | "pickup" | "dine_in";

export const BOARD_STATUSES: Status[] = [
  "new",
  "confirmed",
  "in_production",
  "ready",
  "out_for_delivery",
  "delivered",
];

export function nextStatus(from: Status, fulfilment: Fulfilment): Status | null {
  switch (from) {
    case "new":
      return "confirmed";
    case "confirmed":
      return "in_production";
    case "in_production":
      return "ready";
    case "ready":
      return fulfilment === "delivery" ? "out_for_delivery" : "delivered";
    case "out_for_delivery":
      return "delivered";
    default:
      return null;
  }
}

export function canCancel(from: Status): boolean {
  return from === "new" || from === "confirmed" || from === "in_production";
}

export function canTransition(from: Status, to: Status, fulfilment: Fulfilment): boolean {
  if (to === "cancelled") return canCancel(from);
  return nextStatus(from, fulfilment) === to;
}

/** Stock leaves the shelf once an order is confirmed, so only those cancellations put it back. */
export function holdsStock(status: Status): boolean {
  return status !== "new" && status !== "cancelled";
}
