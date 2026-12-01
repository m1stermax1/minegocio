import express from "express";
import request from "supertest";
import { beforeEach, describe, expect, it, vi } from "vitest";

const {
  queryBuilder,
  from,
  queryResult,
  preferenceCreate,
  MercadoPagoConfig,
  Preference,
} = vi.hoisted(() => {
  const queryBuilder = {};
  const queryResult = { current: { data: [], error: null } };
  for (const method of ["select", "eq", "ilike", "in"]) {
    queryBuilder[method] = vi.fn(() => queryBuilder);
  }
  queryBuilder.range = vi.fn();
  queryBuilder.maybeSingle = vi.fn();
  queryBuilder.then = vi.fn((resolve, reject) =>
    Promise.resolve(queryResult.current).then(resolve, reject),
  );
  const preferenceCreate = vi.fn();
  const MercadoPagoConfig = vi.fn(class {});
  const Preference = vi.fn(class {
    constructor() {
      this.create = preferenceCreate;
    }
  });
  return {
    queryBuilder,
    from: vi.fn(() => queryBuilder),
    queryResult,
    preferenceCreate,
    MercadoPagoConfig,
    Preference,
  };
});

vi.mock("../services/supabaseService.js", () => ({
  supabase: { from },
}));
vi.mock("mercadopago", () => ({ MercadoPagoConfig, Preference }));

import storefrontRoutes from "./storefrontRoutes.js";

const app = express();
app.use(express.json());
app.use("/storefront", storefrontRoutes);

describe("storefrontRoutes", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    process.env.PUBLIC_STORE_ORGANIZATION_ID = "store-org";
    process.env.MERCADO_PAGO_ACCESS_TOKEN = "test-access-token";
    delete process.env.STORE_TRANSFER_CBU_CVU;
    delete process.env.PUBLIC_STORE_FRONTEND_URL;
  });

  it("returns available products scoped to the configured organization and page", async () => {
    queryBuilder.range.mockResolvedValue({
      data: [{ id: "product-1", description: "Campera", price: 12000 }],
      error: null,
      count: 9,
    });

    const response = await request(app)
      .get("/storefront?page=2&limit=4&query=campera");

    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({
      data: [{ id: "product-1", description: "Campera", price: 12000 }],
      totalItems: 9,
      page: 2,
      limit: 4,
      totalPages: 3,
    });
    expect(queryBuilder.eq).toHaveBeenCalledWith("organization_id", "store-org");
    expect(queryBuilder.eq).toHaveBeenCalledWith("status", "AVAILABLE");
    expect(queryBuilder.ilike).toHaveBeenCalledWith("description", "%campera%");
    expect(queryBuilder.range).toHaveBeenCalledWith(4, 7);
  });

  it("caps page size and requires the storefront organization setting", async () => {
    queryBuilder.range.mockResolvedValue({ data: [], error: null, count: 0 });
    const cappedResponse = await request(app).get("/storefront?limit=500");
    expect(cappedResponse.body.limit).toBe(48);

    delete process.env.PUBLIC_STORE_ORGANIZATION_ID;
    const unconfiguredResponse = await request(app).get("/storefront");
    expect(unconfiguredResponse.status).toBe(503);
  });

  it("returns only available products for detail pages", async () => {
    queryBuilder.maybeSingle.mockResolvedValue({
      data: { id: "product-1", description: "Campera", price: 12000 },
      error: null,
    });

    const response = await request(app).get("/storefront/product-1");

    expect(response.status).toBe(200);
    expect(queryBuilder.eq).toHaveBeenCalledWith("organization_id", "store-org");
    expect(queryBuilder.eq).toHaveBeenCalledWith("status", "AVAILABLE");
    expect(queryBuilder.eq).toHaveBeenCalledWith("id", "product-1");
  });

  it("returns the configured transfer account details", async () => {
    process.env.STORE_TRANSFER_CBU_CVU = "0000003100000000000001";

    const response = await request(app).get("/storefront/payment-details");

    expect(response.status).toBe(200);
    expect(response.body).toEqual({
      storeName: "Lila Feria Americana",
      accountHolder: "Delfina Barcia",
      taxId: "20-12345678-1",
      accountNumber: "0000003100000000000001",
    });
  });

  it("creates a Mercado Pago preference using current server-side prices", async () => {
    queryResult.current = {
      data: [{ id: "product-1", description: "Campera", price: 12000 }],
      error: null,
    };
    preferenceCreate.mockResolvedValue({
      id: "preference-1",
      init_point: "https://mercadopago.test/checkout",
    });

    const response = await request(app)
      .post("/storefront/checkout/mercadopago")
      .send({ items: [{ id: "product-1", price: 1 }] });

    expect(response.status).toBe(200);
    expect(response.body).toEqual({
      initPoint: "https://mercadopago.test/checkout",
      preferenceId: "preference-1",
    });
    expect(queryBuilder.eq).toHaveBeenCalledWith("organization_id", "store-org");
    expect(queryBuilder.eq).toHaveBeenCalledWith("status", "AVAILABLE");
    expect(preferenceCreate).toHaveBeenCalledWith(expect.objectContaining({
      body: expect.objectContaining({
        items: [{
          id: "product-1",
          title: "Campera",
          quantity: 1,
          unit_price: 12000,
          currency_id: "ARS",
        }],
      }),
    }));
  });
});