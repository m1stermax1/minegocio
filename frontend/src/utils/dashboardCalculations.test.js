import { describe, expect, it } from "vitest";
import { groupTodaySalesByPaymentMethod } from "./dashboardCalculations.js";

describe("groupTodaySalesByPaymentMethod", () => {
  it("groups today's products by cash, transfer, and card while excluding older sales", () => {
    const now = new Date(2026, 11, 1, 15, 0);
    const grouped = groupTodaySalesByPaymentMethod(
      [
        {
          product_id: "cash-1",
          description: "Remera",
          payment_method: "efectivo",
          created_at: new Date(2026, 11, 1, 10, 0).toISOString(),
          unit_price: 900,
          quantity: 1,
        },
        {
          product_id: "transfer-1",
          description: "Pantalón",
          payment_method: "transferencia",
          created_at: new Date(2026, 11, 1, 11, 0).toISOString(),
          unit_price: 950,
          quantity: 2,
        },
        {
          product_id: "card-1",
          description: "Camisa",
          payment_method: "tarjeta",
          created_at: new Date(2026, 11, 1, 12, 0).toISOString(),
          unit_price: 1000,
          quantity: 1,
        },
        {
          product_id: "old",
          payment_method: "efectivo",
          created_at: new Date(2026, 10, 30, 12, 0).toISOString(),
        },
      ],
      now,
    );

    expect(grouped.efectivo).toHaveLength(1);
    expect(grouped.transferencia[0]).toMatchObject({
      product_id: "transfer-1",
      quantity: 2,
      total: 1805,
    });
    expect(grouped.tarjeta[0].product_id).toBe("card-1");
  });
});
