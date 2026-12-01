import express from "express";
import { randomUUID } from "node:crypto";
import { MercadoPagoConfig, Preference } from "mercadopago";
import { supabase } from "../services/supabaseService.js";

const router = express.Router();
const MAX_PAGE_SIZE = 48;
const STORE_ACCOUNT_HOLDER = "Delfina Barcia";
const STORE_TAX_ID = "20-12345678-1";

function getStoreOrganizationId(res) {
  const organizationId = process.env.PUBLIC_STORE_ORGANIZATION_ID;
  if (!organizationId) {
    res.status(503).json({ error: "La tienda todavía no está configurada" });
    return null;
  }
  return organizationId;
}

router.get("/", async (req, res) => {
  const organizationId = getStoreOrganizationId(res);
  if (!organizationId) return;

  const page = Math.max(1, Number.parseInt(req.query.page, 10) || 1);
  const limit = Math.min(
    MAX_PAGE_SIZE,
    Math.max(1, Number.parseInt(req.query.limit, 10) || 12),
  );
  const search = String(req.query.query || "")
    .trim()
    .replace(/[,%_()]/g, "\\$&");

  try {
    let query = supabase
      .from("inventory")
      .select("id, description, price", { count: "exact" })
      .eq("organization_id", organizationId)
      .eq("status", "AVAILABLE");

    if (search) query = query.ilike("description", `%${search}%`);

    const from = (page - 1) * limit;
    const to = from + limit - 1;
    const { data, error, count } = await query.range(from, to);

    if (error) throw error;

    const totalItems = count ?? 0;
    return res.json({
      data: data ?? [],
      totalItems,
      page,
      limit,
      totalPages: Math.ceil(totalItems / limit),
    });
  } catch (error) {
    console.error("Error cargando catálogo público:", error);
    return res.status(500).json({ error: "No se pudo cargar el catálogo" });
  }
});

router.get("/payment-details", (_req, res) => {
  const accountNumber = process.env.STORE_TRANSFER_CBU_CVU?.trim();
  if (!accountNumber) {
    return res.status(503).json({ error: "La cuenta para transferencias todavía no está configurada" });
  }

  return res.json({
    storeName: "Lila Feria Americana",
    accountHolder: STORE_ACCOUNT_HOLDER,
    taxId: STORE_TAX_ID,
    accountNumber,
  });
});

router.post("/checkout/mercadopago", async (req, res) => {
  const organizationId = getStoreOrganizationId(res);
  if (!organizationId) return;

  const accessToken = process.env.MERCADO_PAGO_ACCESS_TOKEN;
  if (!accessToken) {
    return res.status(503).json({ error: "Mercado Pago todavía no está configurado" });
  }

  const requestedIds = Array.isArray(req.body?.items)
    ? [...new Set(req.body.items.map((item) => String(item?.id || "").trim()).filter(Boolean))]
    : [];
  if (!requestedIds.length || requestedIds.length > MAX_PAGE_SIZE) {
    return res.status(400).json({ error: "El carrito no contiene productos válidos" });
  }

  try {
    const { data, error } = await supabase
      .from("inventory")
      .select("id, description, price")
      .eq("organization_id", organizationId)
      .eq("status", "AVAILABLE")
      .in("id", requestedIds);

    if (error) throw error;
    if (!data || data.length !== requestedIds.length) {
      return res.status(409).json({ error: "Una o más prendas ya no están disponibles" });
    }

    const productById = new Map(data.map((item) => [String(item.id), item]));
    const preferenceItems = requestedIds.map((id) => {
      const item = productById.get(id);
      const unitPrice = Number(item?.price);
      if (!item || !Number.isFinite(unitPrice) || unitPrice <= 0) {
        throw new Error("El carrito contiene un producto con precio inválido");
      }

      return {
        id: String(item.id),
        title: String(item.description || "Prenda seleccionada").slice(0, 250),
        quantity: 1,
        unit_price: unitPrice,
        currency_id: "ARS",
      };
    });

    const externalReference = `lila_${randomUUID()}`;
    const frontendUrl = process.env.PUBLIC_STORE_FRONTEND_URL?.replace(/\/$/, "");
    const preference = new Preference(
      new MercadoPagoConfig({ accessToken, options: { timeout: 8000 } }),
    );
    const result = await preference.create({
      body: {
        items: preferenceItems,
        external_reference: externalReference,
        ...(frontendUrl && {
          back_urls: {
            success: frontendUrl,
            failure: frontendUrl,
            pending: frontendUrl,
          },
          auto_return: "approved",
        }),
      },
    });

    if (!result.init_point) throw new Error("Mercado Pago no devolvió la URL de checkout");
    return res.json({ initPoint: result.init_point, preferenceId: result.id });
  } catch (error) {
    console.error("Error creando checkout de Mercado Pago:", error);
    return res.status(502).json({ error: "No se pudo iniciar el pago con Mercado Pago" });
  }
});

router.get("/:id", async (req, res) => {
  const organizationId = getStoreOrganizationId(res);
  if (!organizationId) return;

  try {
    const { data, error } = await supabase
      .from("inventory")
      .select("id, description, price")
      .eq("organization_id", organizationId)
      .eq("status", "AVAILABLE")
      .eq("id", req.params.id)
      .maybeSingle();

    if (error) throw error;
    if (!data) return res.status(404).json({ error: "Producto no encontrado" });
    return res.json(data);
  } catch (error) {
    console.error("Error cargando producto público:", error);
    return res.status(500).json({ error: "No se pudo cargar el producto" });
  }
});

export default router;