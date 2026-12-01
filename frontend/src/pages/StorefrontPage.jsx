import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import {
  ArrowLeft,
  ArrowRight,
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  CreditCard,
  Landmark,
  LoaderCircle,
  Plus,
  Search,
  ShoppingBag,
  X,
} from "lucide-react";
import {
  createStorefrontMercadoPagoPreference,
  fetchStorefrontProduct,
  fetchStorefrontPaymentDetails,
  fetchStorefrontProducts,
} from "../services/api.js";
import "./StorefrontPage.css";

const PAGE_SIZE = 12;
const CART_STORAGE_KEY = "lila-store-cart";
const PLACEHOLDER_IMAGES = [
  "https://images.unsplash.com/photo-1490481651871-ab68de25d43d?auto=format&fit=crop&w=900&q=85",
  "https://images.unsplash.com/photo-1529139574466-a303027c1d8b?auto=format&fit=crop&w=900&q=85",
  "https://images.unsplash.com/photo-1483985988355-763728e1935b?auto=format&fit=crop&w=900&q=85",
  "https://images.unsplash.com/photo-1551232864-3f0890e580d9?auto=format&fit=crop&w=900&q=85",
];

const currency = new Intl.NumberFormat("es-AR", {
  style: "currency",
  currency: "ARS",
  maximumFractionDigits: 0,
});

function imageIndex(id) {
  return String(id || "").split("").reduce((sum, char) => sum + char.charCodeAt(0), 0) % PLACEHOLDER_IMAGES.length;
}

function getProductName(product) {
  return product?.description || "Prenda seleccionada";
}

function readCart() {
  try {
    const cart = JSON.parse(window.localStorage.getItem(CART_STORAGE_KEY) || "[]");
    return Array.isArray(cart) ? cart : [];
  } catch {
    return [];
  }
}

function StorefrontPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [products, setProducts] = useState([]);
  const [product, setProduct] = useState(null);
  const [cart, setCart] = useState(readCart);
  const [cartOpen, setCartOpen] = useState(false);
  const [transferOpen, setTransferOpen] = useState(false);
  const [transferDetails, setTransferDetails] = useState(null);
  const [transferLoading, setTransferLoading] = useState(false);
  const [transferError, setTransferError] = useState("");
  const [accountCopied, setAccountCopied] = useState(false);
  const [checkoutLoading, setCheckoutLoading] = useState(false);
  const [checkoutError, setCheckoutError] = useState("");
  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [page, setPage] = useState(1);
  const [totalItems, setTotalItems] = useState(0);
  const [totalPages, setTotalPages] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    window.localStorage.setItem(CART_STORAGE_KEY, JSON.stringify(cart));
  }, [cart]);

  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedSearch(search), 250);
    return () => window.clearTimeout(timer);
  }, [search]);

  useEffect(() => {
    if (id) return undefined;
    let current = true;
    setLoading(true);
    setError("");

    fetchStorefrontProducts(page, PAGE_SIZE, debouncedSearch)
      .then((result) => {
        if (!current) return;
        setProducts(Array.isArray(result?.data) ? result.data : []);
        setTotalItems(result?.totalItems || 0);
        setTotalPages(result?.totalPages || 0);
      })
      .catch(() => {
        if (current) setError("No pudimos cargar las prendas. Probá de nuevo en un momento.");
      })
      .finally(() => {
        if (current) setLoading(false);
      });

    return () => {
      current = false;
    };
  }, [id, page, debouncedSearch, retry]);

  useEffect(() => {
    if (!id) {
      setProduct(null);
      return undefined;
    }
    let current = true;
    setLoading(true);
    setError("");

    fetchStorefrontProduct(id)
      .then((result) => {
        if (current) setProduct(result);
      })
      .catch(() => {
        if (current) {
          setProduct(null);
          setError("Esta prenda ya no está disponible o no pudimos encontrarla.");
        }
      })
      .finally(() => {
        if (current) setLoading(false);
      });

    return () => {
      current = false;
    };
  }, [id, retry]);

  const addToCart = (item) => {
    setCart((current) => {
      const existing = current.find((line) => line.id === item.id);
      return existing ? current : [...current, item];
    });
    setCartOpen(true);
  };

  const cartCount = cart.length;
  const cartSubtotal = cart.reduce((sum, line) => sum + Number(line.price || 0), 0);
  const whatsappNumber = (import.meta.env.VITE_STORE_WHATSAPP_NUMBER || "").replace(/\D/g, "");
  const whatsappMessage = product
    ? `Hola, quería consultar si todavía está disponible: ${getProductName(product)} (ref. ${product.id}).`
    : cart.length
      ? `Hola, quería consultar disponibilidad por estas prendas:\n${cart.map((line) => `- ${getProductName(line)} (ref. ${line.id})`).join("\n")}`
      : "Hola, quería consultar por una prenda de la tienda.";
  const whatsappUrl = `https://wa.me/${whatsappNumber}?text=${encodeURIComponent(whatsappMessage)}`;
  const transferWhatsappMessage = `Hola, ya te envío la transferencia de la compra. Total: ${currency.format(cartSubtotal)}.`;
  const transferWhatsappUrl = `https://wa.me/${whatsappNumber}?text=${encodeURIComponent(transferWhatsappMessage)}`;

  const openTransferDetails = async () => {
    setTransferOpen(true);
    setTransferLoading(true);
    setTransferError("");
    setAccountCopied(false);
    try {
      const details = await fetchStorefrontPaymentDetails();
      setTransferDetails(details);
    } catch {
      setTransferDetails(null);
      setTransferError("Los datos para transferencia todavía no están disponibles. Escribinos por WhatsApp y te ayudamos.");
    } finally {
      setTransferLoading(false);
    }
  };

  const copyTransferAccount = async () => {
    try {
      await navigator.clipboard.writeText(transferDetails.accountNumber);
      setAccountCopied(true);
    } catch {
      setTransferError("No pudimos copiar el número. Podés seleccionarlo y copiarlo manualmente.");
    }
  };

  const startMercadoPagoCheckout = async () => {
    setCheckoutLoading(true);
    setCheckoutError("");
    try {
      const result = await createStorefrontMercadoPagoPreference(
        cart.map(({ id }) => ({ id })),
      );
      if (!result?.initPoint) throw new Error("No se recibió el enlace de pago");
      window.open(result.initPoint, "_self");
    } catch (error) {
      setCheckoutError(error?.response?.data?.error || "No pudimos iniciar el pago. Probá nuevamente.");
      setCheckoutLoading(false);
    }
  };

  return (
    <div className="storefront">
      <div className="store-announcement">SEGUNDA VUELTA, PRIMERA ELECCIÓN <span>•</span> ENVÍOS A TODO EL PAÍS</div>
      <header className="store-header">
        <Link className="store-wordmark" to="/" aria-label="Lila, inicio">
          lila<span>.</span>
          <small>FERIA AMERICANA</small>
        </Link>
        <nav className="store-nav" aria-label="Navegación principal">
          <a href={id ? "/#catalogo" : "#catalogo"}>La selección</a>
          <a href={id ? "/#como-comprar" : "#como-comprar"}>Cómo comprar</a>
        </nav>
        <div className="store-header-actions">
          <Link className="store-admin-link" to="/admin">Admin <ArrowRight size={14} /></Link>
          <button
            className="store-cart-trigger"
            type="button"
            aria-label={`Abrir carrito, ${cartCount} productos`}
            onClick={() => setCartOpen(true)}
          >
            <ShoppingBag size={19} />
            <span>Bolsa</span>
            <b>{cartCount}</b>
          </button>
        </div>
      </header>

      {!id ? (
        <>
          <main>
            <section className="store-hero" aria-labelledby="store-hero-title">
              <div className="store-hero-copy">
                <p className="store-kicker"><span /> PRENDAS CON OTRA HISTORIA</p>
                <h1 id="store-hero-title">Encontrá eso<br />que <em>no buscabas.</em></h1>
                <p className="store-hero-description">Una selección cambiante de ropa nueva y usada, elegida para volver a salir.</p>
                <a className="store-hero-cta" href="#catalogo">Explorar la feria <ArrowRight size={17} /></a>
                <span className="store-hero-note">PIEZAS ÚNICAS · ROTACIÓN SEMANAL</span>
              </div>
              <div className="store-hero-visual" aria-label="Selección de prendas de feria">
                <img className="store-hero-image-main" src={PLACEHOLDER_IMAGES[1]} alt="Look de moda urbana seleccionado" />
                <img className="store-hero-image-detail" src={PLACEHOLDER_IMAGES[0]} alt="Prendas seleccionadas para la feria" />
                <div className="store-hero-stamp">BUENO<br />PARA<br /><b>VOLVER</b></div>
                <span className="store-hero-caption">PRE-LOVED / RE-LOVED</span>
              </div>
              <div className="store-hero-index">01 <span>/</span> 04</div>
            </section>

            <section className="store-benefits" aria-label="Nuestra selección">
              <span>01 — Una de cada</span>
              <span>02 — Elegido a mano</span>
              <span>03 — Mejor si circula</span>
              <span>04 — Buenos hallazgos</span>
            </section>

            <section className="store-catalog" id="catalogo">
              <div className="store-section-heading">
                <div>
                  <p className="store-kicker">LO QUE ENCONTRAMOS PARA VOS</p>
                  <h2>La selección <span>de hoy</span></h2>
                </div>
                <label className="store-search">
                  <Search size={18} />
                  <input
                    type="search"
                    value={search}
                    onChange={(event) => {
                      setSearch(event.target.value);
                      setPage(1);
                    }}
                    placeholder="Buscá una prenda"
                    aria-label="Buscar productos"
                  />
                  {search && <button type="button" onClick={() => setSearch("")} aria-label="Limpiar búsqueda"><X size={16} /></button>}
                </label>
              </div>

              {error ? (
                <div className="store-state" role="alert">
                  <p>{error}</p>
                  <button type="button" className="store-text-button" onClick={() => setRetry((value) => value + 1)}>Volver a intentar <ArrowRight size={16} /></button>
                </div>
              ) : loading ? (
                <div className="store-product-grid" aria-label="Cargando productos">
                  {Array.from({ length: 8 }, (_, index) => <div className="store-product-skeleton" key={index} />)}
                </div>
              ) : products.length ? (
                <>
                  <div className="store-product-grid">
                    {products.map((item) => (
                      <article className="store-product" key={item.id}>
                        <Link className="store-product-image" to={`/producto/${item.id}`} aria-label={`Ver ${getProductName(item)}`}>
                          <img
                            src={PLACEHOLDER_IMAGES[imageIndex(item.id)]}
                            alt={`Imagen referencial de ${getProductName(item)}`}
                            loading="lazy"
                            onError={(event) => { event.currentTarget.style.visibility = "hidden"; }}
                          />
                          <span className="store-product-tag">PIEZA ÚNICA</span>
                          <span className="store-product-open">VER PRENDA <ArrowRight size={13} /></span>
                        </Link>
                        <div className="store-product-info">
                          <Link to={`/producto/${item.id}`} className="store-product-name">{getProductName(item)}</Link>
                          <div className="store-product-meta">
                            <span>{currency.format(Number(item.price) || 0)}</span>
                            <button type="button" onClick={() => addToCart(item)} aria-label={`Agregar ${getProductName(item)} al carrito`}><Plus size={18} /></button>
                          </div>
                        </div>
                      </article>
                    ))}
                  </div>
                  {totalPages > 1 && (
                    <div className="store-pagination" aria-label="Paginación de productos">
                      <span>{(page - 1) * PAGE_SIZE + 1}–{Math.min(page * PAGE_SIZE, totalItems)} de {totalItems} prendas</span>
                      <div>
                        <button type="button" aria-label="Página anterior" disabled={page <= 1} onClick={() => { setPage((value) => value - 1); document.getElementById("catalogo")?.scrollIntoView({ behavior: "smooth" }); }}><ChevronLeft size={19} /></button>
                        <span>{page} / {totalPages}</span>
                        <button type="button" aria-label="Página siguiente" disabled={page >= totalPages} onClick={() => { setPage((value) => value + 1); document.getElementById("catalogo")?.scrollIntoView({ behavior: "smooth" }); }}><ChevronRight size={19} /></button>
                      </div>
                    </div>
                  )}
                </>
              ) : (
                <div className="store-state">
                  <p>{search ? "No encontramos prendas con esa búsqueda." : "Estamos preparando la próxima selección."}</p>
                  {search && <button type="button" className="store-text-button" onClick={() => setSearch("")}>Ver toda la selección <ArrowRight size={16} /></button>}
                </div>
              )}
            </section>

            <section className="store-buying" id="como-comprar">
              <div className="store-buying-number">LILA / 03</div>
              <div>
                <p className="store-kicker">FÁCIL, DIRECTO Y SIN VUELTAS</p>
                <h2>¿Te gustó?<br /><em>Hablemos.</em></h2>
              </div>
              <p>Las prendas son únicas. Consultanos por WhatsApp para confirmar disponibilidad y coordinar tu compra.</p>
              <a href={whatsappUrl} target="_blank" rel="noreferrer">Escribinos por WhatsApp <ArrowRight size={17} /></a>
            </section>
          </main>
          <footer className="store-footer">
            <Link className="store-wordmark" to="/">lila<span>.</span><small>FERIA AMERICANA</small></Link>
            <span>ROPA QUE SIGUE SU HISTORIA.</span>
            <a href={whatsappUrl} target="_blank" rel="noreferrer">Hablemos <ArrowRight size={14} /></a>
          </footer>
        </>
      ) : (
        <main className="store-detail-page">
          <Link to="/" className="store-back-link"><ArrowLeft size={16} /> Volver a la selección</Link>
          {error ? (
            <div className="store-state" role="alert"><p>{error}</p><Link to="/" className="store-text-button">Volver a la tienda <ArrowRight size={16} /></Link></div>
          ) : loading || !product ? (
            <div className="store-detail-loading" aria-label="Cargando producto"><div /><div /></div>
          ) : (
            <section className="store-detail">
              <div className="store-detail-image">
                <img src={PLACEHOLDER_IMAGES[imageIndex(product.id)]} alt={`Imagen referencial de ${getProductName(product)}`} onError={(event) => { event.currentTarget.style.visibility = "hidden"; }} />
                <span>IMAGEN REFERENCIAL</span>
              </div>
              <div className="store-detail-copy">
                <p className="store-kicker">LILA / PIEZA ÚNICA</p>
                <h1>{getProductName(product)}</h1>
                <p className="store-detail-price">{currency.format(Number(product.price) || 0)}</p>
                <p className="store-detail-description">Una prenda seleccionada para encontrar una nueva historia. Consultanos para confirmar talle y disponibilidad.</p>
                <button className="store-detail-add" type="button" onClick={() => addToCart(product)}>Agregar a mi bolsa <Plus size={18} /></button>
                <a className="store-whatsapp-cta" href={whatsappUrl} target="_blank" rel="noreferrer">Consultar disponibilidad <ArrowRight size={17} /></a>
                <p className="store-detail-footnote">PIEZA ÚNICA · LA DISPONIBILIDAD SE CONFIRMA POR WHATSAPP</p>
                <button type="button" className="store-detail-back" onClick={() => navigate(-1)}>Seguir mirando <ArrowRight size={15} /></button>
              </div>
            </section>
          )}
        </main>
      )}

      {cartOpen && (
        <div className="store-cart-layer">
          <button className="store-cart-backdrop" type="button" aria-label="Cerrar carrito" onClick={() => setCartOpen(false)} />
          <aside className="store-cart-drawer" aria-label="Tu bolsa" aria-modal="true" role="dialog">
            <div className="store-cart-heading">
              <div><p className="store-kicker">TU SELECCIÓN</p><h2>Mi bolsa <span>({cartCount})</span></h2></div>
              <button type="button" aria-label="Cerrar carrito" onClick={() => setCartOpen(false)}><X size={21} /></button>
            </div>
            {cart.length ? (
              <>
                <div className="store-cart-items">
                  {cart.map((line) => (
                    <article className="store-cart-item" key={line.id}>
                      <img src={PLACEHOLDER_IMAGES[imageIndex(line.id)]} alt="" />
                      <div className="store-cart-item-copy">
                        <p>{getProductName(line)}</p>
                        <strong>{currency.format(Number(line.price) || 0)}</strong>
                        <span className="store-cart-unique">PIEZA ÚNICA</span>
                      </div>
                      <button type="button" className="store-cart-remove" aria-label={`Eliminar ${getProductName(line)}`} onClick={() => setCart((current) => current.filter((item) => item.id !== line.id))}><X size={16} /></button>
                    </article>
                  ))}
                </div>
                <div className="store-cart-summary">
                  <div><span>Subtotal</span><strong>{currency.format(cartSubtotal)}</strong></div>
                  <p>Prendas únicas. La disponibilidad se vuelve a validar al pagar.</p>
                  {checkoutError && <p className="store-checkout-error" role="alert">{checkoutError}</p>}
                  <button className="store-payment-button store-transfer-button" type="button" onClick={openTransferDetails}>
                    <Landmark size={18} /> Transferencia <ArrowRight size={16} />
                  </button>
                  <button className="store-payment-button store-mp-button" type="button" onClick={startMercadoPagoCheckout} disabled={checkoutLoading}>
                    {checkoutLoading ? <LoaderCircle className="store-spinner" size={18} /> : <CreditCard size={18} />}
                    {checkoutLoading ? "Preparando pago..." : "Pagar con Mercado Pago"}
                    {!checkoutLoading && <ArrowRight size={16} />}
                  </button>
                  <a className="store-cart-whatsapp" href={whatsappUrl} target="_blank" rel="noreferrer">Consultar antes de comprar <ArrowRight size={14} /></a>
                </div>
              </>
            ) : (
              <div className="store-cart-empty"><ShoppingBag size={28} /><p>Tu bolsa está esperando un buen hallazgo.</p><button type="button" onClick={() => setCartOpen(false)}>Seguir mirando <ArrowRight size={15} /></button></div>
            )}
          </aside>
        </div>
      )}

      {transferOpen && (
        <div className="store-transfer-layer">
          <button className="store-transfer-backdrop" type="button" aria-label="Cerrar datos de transferencia" onClick={() => setTransferOpen(false)} />
          <section className="store-transfer-modal" aria-label="Datos para transferir" aria-modal="true" role="dialog">
            <div className="store-transfer-heading">
              <div className="store-transfer-icon"><Landmark size={20} /></div>
              <button type="button" aria-label="Cerrar" onClick={() => setTransferOpen(false)}><X size={20} /></button>
            </div>
            <p className="store-kicker">PAGO POR TRANSFERENCIA</p>
            <h2>Transferí tu compra</h2>
            <p className="store-transfer-intro">Usá estos datos y enviá el comprobante para confirmar tus prendas.</p>
            {transferLoading ? (
              <div className="store-transfer-loading"><LoaderCircle className="store-spinner" size={21} /> Cargando datos de la cuenta...</div>
            ) : transferDetails ? (
              <>
                <dl className="store-transfer-data">
                  <div><dt>Cuenta</dt><dd>{transferDetails.storeName}</dd></div>
                  <div><dt>Titular</dt><dd>{transferDetails.accountHolder}</dd></div>
                  <div><dt>CUIT</dt><dd>{transferDetails.taxId}</dd></div>
                  <div className="store-transfer-account"><dt>CBU / CVU</dt><dd>{transferDetails.accountNumber}</dd>
                    <button type="button" aria-label={accountCopied ? "CBU copiado" : "Copiar CBU o CVU"} onClick={copyTransferAccount}>
                      {accountCopied ? <Check size={17} /> : <Copy size={17} />}
                    </button>
                  </div>
                </dl>
                <div className="store-transfer-total"><span>Total de la compra</span><strong>{currency.format(cartSubtotal)}</strong></div>
                <a className="store-transfer-whatsapp" href={transferWhatsappUrl} target="_blank" rel="noreferrer">
                  Enviar comprobante por WhatsApp <ArrowRight size={17} />
                </a>
                <p className="store-transfer-note">Se abrirá WhatsApp con un mensaje preparado. Adjuntá la captura de la transferencia antes de enviarlo.</p>
              </>
            ) : (
              <div className="store-transfer-unavailable" role="alert">
                <p>{transferError}</p>
                <a href={whatsappUrl} target="_blank" rel="noreferrer">Contactar por WhatsApp <ArrowRight size={15} /></a>
              </div>
            )}
          </section>
        </div>
      )}
    </div>
  );
}

export default StorefrontPage;