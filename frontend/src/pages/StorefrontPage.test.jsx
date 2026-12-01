import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import "@testing-library/jest-dom";
import { MemoryRouter, Route, Routes } from "react-router-dom";

vi.mock("../services/api.js", () => ({
  createStorefrontMercadoPagoPreference: vi.fn(),
  fetchStorefrontProduct: vi.fn(),
  fetchStorefrontPaymentDetails: vi.fn(),
  fetchStorefrontProducts: vi.fn(),
}));

import {
  createStorefrontMercadoPagoPreference,
  fetchStorefrontProduct,
  fetchStorefrontPaymentDetails,
  fetchStorefrontProducts,
} from "../services/api.js";
import StorefrontPage from "./StorefrontPage.jsx";

const product = { id: "item-1", description: "Campera de jean", price: 18000 };

function renderStorefront(path = "/") {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/" element={<StorefrontPage />} />
        <Route path="/producto/:id" element={<StorefrontPage />} />
      </Routes>
    </MemoryRouter>,
  );
}

describe("StorefrontPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    window.localStorage.clear();
    window.open = vi.fn();
    fetchStorefrontProducts.mockResolvedValue({
      data: [product],
      totalItems: 1,
      totalPages: 1,
    });
    fetchStorefrontProduct.mockResolvedValue(product);
    fetchStorefrontPaymentDetails.mockResolvedValue({
      storeName: "Lila Feria Americana",
      accountHolder: "Delfina Barcia",
      taxId: "20-12345678-1",
      accountNumber: "0000003100000000000001",
    });
    createStorefrontMercadoPagoPreference.mockResolvedValue({
      initPoint: "https://mercadopago.test/checkout",
    });
  });

  it("loads products and adds one to the persistent bag", async () => {
    const user = userEvent.setup();
    renderStorefront();

    expect(await screen.findByText("Campera de jean")).toBeInTheDocument();
    expect(fetchStorefrontProducts).toHaveBeenCalledWith(1, 12, "");

    await user.click(screen.getByRole("button", { name: /Agregar Campera de jean al carrito/i }));
    expect(screen.getByRole("dialog", { name: "Tu bolsa" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: /Mi bolsa/ })).toBeInTheDocument();
    await waitFor(() => {
      expect(JSON.parse(window.localStorage.getItem("lila-store-cart"))).toMatchObject([
        { id: "item-1" },
      ]);
    });
    await user.click(screen.getByRole("button", { name: /Agregar Campera de jean al carrito/i }));
    expect(screen.getByRole("heading", { name: /Mi bolsa/ })).toHaveTextContent("(1)");
  });

  it("loads a product detail with a prefilled availability WhatsApp link", async () => {
    renderStorefront("/producto/item-1");

    expect(await screen.findByRole("heading", { name: "Campera de jean" })).toBeInTheDocument();
    expect(fetchStorefrontProduct).toHaveBeenCalledWith("item-1");
    const link = screen.getByRole("link", { name: /Consultar disponibilidad/i });
    expect(link).toHaveAttribute("href", expect.stringContaining("wa.me/"));
    expect(decodeURIComponent(link.getAttribute("href"))).toContain("Campera de jean");
    expect(decodeURIComponent(link.getAttribute("href"))).toContain("disponible");
  });

  it("shows transfer account details and prepares the WhatsApp receipt message", async () => {
    const user = userEvent.setup();
    renderStorefront();
    await user.click(await screen.findByRole("button", { name: /Agregar Campera de jean al carrito/i }));
    await user.click(screen.getByRole("button", { name: /Transferencia/i }));

    const dialog = await screen.findByRole("dialog", { name: "Datos para transferir" });
    expect(within(dialog).getByText("Lila Feria Americana")).toBeInTheDocument();
    expect(within(dialog).getByText("Delfina Barcia")).toBeInTheDocument();
    expect(within(dialog).getByText("20-12345678-1")).toBeInTheDocument();
    expect(within(dialog).getByText("0000003100000000000001")).toBeInTheDocument();

    const receiptLink = within(dialog).getByRole("link", { name: /Enviar comprobante por WhatsApp/i });
    expect(decodeURIComponent(receiptLink.getAttribute("href"))).toContain("ya te envío la transferencia");
    expect(decodeURIComponent(receiptLink.getAttribute("href"))).toContain("$ 18.000");
  });

  it("creates a Mercado Pago checkout with item IDs and redirects to init_point", async () => {
    const user = userEvent.setup();
    renderStorefront();
    await user.click(await screen.findByRole("button", { name: /Agregar Campera de jean al carrito/i }));
    await user.click(screen.getByRole("button", { name: /Pagar con Mercado Pago/i }));

    await waitFor(() => {
      expect(createStorefrontMercadoPagoPreference).toHaveBeenCalledWith([{ id: "item-1" }]);
      expect(window.open).toHaveBeenCalledWith("https://mercadopago.test/checkout", "_self");
    });
  });
});