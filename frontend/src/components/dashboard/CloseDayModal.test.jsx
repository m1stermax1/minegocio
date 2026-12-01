import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import "@testing-library/jest-dom";
import CloseDayModal from "./CloseDayModal.jsx";

vi.mock("../../services/safeService.js", () => ({
  insertSafeRecord: vi.fn(),
}));

vi.mock("../../services/users.js", () => ({
  getProfile: vi.fn(),
}));

import { insertSafeRecord } from "../../services/safeService.js";
import { getProfile } from "../../services/users.js";

describe("CloseDayModal", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    getProfile.mockResolvedValue([{ organization_id: "org-1" }]);
    insertSafeRecord.mockResolvedValue([]);
  });

  it("saves the close date and today's sold products by payment method", async () => {
    const breakdown = {
      efectivo: [{ description: "Remera" }],
      transferencia: [{ description: "Pantalón" }],
      tarjeta: [{ description: "Camisa" }],
    };

    render(
      <CloseDayModal
        isOpen
        onClose={vi.fn()}
        stats={{ paymentBreakdown: breakdown }}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: "Cerrar día" }));

    await waitFor(() => {
      expect(insertSafeRecord).toHaveBeenCalledWith(
        expect.objectContaining({
          organization_id: "org-1",
          cash_products: breakdown.efectivo,
          transfer_products: breakdown.transferencia,
          card_products: breakdown.tarjeta,
          closed_at: expect.any(String),
        }),
      );
    });
  });
});
