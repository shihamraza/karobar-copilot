import { describe, expect, it } from "vitest";

import { canTransition, nextStatus } from "@/lib/orders";
import { runBot, emptyConv } from "@/lib/bot";
import { DEMO_NOW, PRODUCTS } from "@/lib/demo-data";

describe("order status model", () => {
  it("moves a delivery order one step at a time through to delivered", () => {
    expect(canTransition("new", "confirmed", "delivery")).toBe(true);
    expect(canTransition("confirmed", "in_production", "delivery")).toBe(true);
    expect(canTransition("in_production", "ready", "delivery")).toBe(true);
    expect(canTransition("ready", "out_for_delivery", "delivery")).toBe(true);
    expect(canTransition("out_for_delivery", "delivered", "delivery")).toBe(true);
    expect(canTransition("new", "ready", "delivery")).toBe(false);
    expect(canTransition("delivered", "ready", "delivery")).toBe(false);
  });

  it("sends pickup and dine-in orders from ready straight to delivered", () => {
    expect(nextStatus("ready", "pickup")).toBe("delivered");
    expect(nextStatus("ready", "dine_in")).toBe("delivered");
    expect(canTransition("ready", "out_for_delivery", "pickup")).toBe(false);
  });

  it("allows cancelling only from new, confirmed and in production", () => {
    expect(canTransition("new", "cancelled", "delivery")).toBe(true);
    expect(canTransition("confirmed", "cancelled", "delivery")).toBe(true);
    expect(canTransition("in_production", "cancelled", "delivery")).toBe(true);
    expect(canTransition("ready", "cancelled", "delivery")).toBe(false);
    expect(canTransition("out_for_delivery", "cancelled", "delivery")).toBe(false);
    expect(canTransition("delivered", "cancelled", "delivery")).toBe(false);
  });
});

describe("chat bot", () => {
  const menu = PRODUCTS.filter((p) => p.biz === "restaurant");
  const bakery = PRODUCTS.filter((p) => p.biz === "home_bakery");

  it("reads items, quantities and variants from a Roman Urdu order", () => {
    const r = runBot("2 chicken karahi half, ek extra raita, 1.5 litre Coke", emptyConv(), menu, DEMO_NOW, null);
    const items = r.conv.draft?.items ?? [];
    expect(items.map((i) => [i.name, i.qty, i.variant])).toEqual([
      ["Chicken karahi", 2, "half"],
      ["Raita", 1, null],
      ["Coke 1.5 litre", 1, null],
    ]);
  });

  it("creates the order only after the customer confirms", () => {
    const first = runBot(
      "assalam o alaikum, 12 samosay aur 2 chai aaj raat 8 tak, address DHA phase 2 house 14",
      emptyConv(),
      menu,
      DEMO_NOW,
      null,
    );
    expect(first.order).toBeNull();
    expect(first.conv.awaiting).toBe("confirm");
    expect(first.conv.draft?.address).toMatch(/dha phase 2 house 14/i);
    const second = runBot("ji theek hai", first.conv, menu, DEMO_NOW, null);
    expect(second.order?.items.map((i) => i.qty)).toEqual([12, 2]);
  });

  it("escalates photo, discount and refund requests instead of answering", () => {
    expect(runBot("cake ki pic bhej dein", emptyConv(), bakery, DEMO_NOW, null).escalate?.reason).toBe("photo_request");
    expect(runBot("thora discount mil sakta hai?", emptyConv(), bakery, DEMO_NOW, null).escalate?.reason).toBe("discount_request");
    expect(runBot("I want a refund", emptyConv(), bakery, DEMO_NOW, null).escalate?.reason).toBe("refund_request");
  });

  it("resolves 'kal shaam 5 baje' to tomorrow 5 PM in business time", () => {
    const r = runBot("bhai kal shaam 5 baje tak 1 kg chocolate cake chahiye, upar Happy Birthday Sana likhna", emptyConv(), bakery, DEMO_NOW, null);
    expect(r.conv.draft?.deadline).toBe(new Date("2026-12-12T17:00:00+05:00").toISOString());
    expect(r.conv.draft?.items[0]?.notes).toMatch(/Happy Birthday Sana/i);
  });
});
