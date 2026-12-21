// store/components/ProductCard.jsx
// Editorial 4:5 Product Card with secondary hover image, Trending/Sold Out badges,
// wishlist toggle, inline size-only selector, and stock-safe Add to Bag.

(function () {
  const { useState, useEffect } = React;

  function ProductCard({ product }) {
    const {
      core,
      storeSettings,
      addToCart,
      wishlistIds,
      toggleWishlist,
      showToast
    } = window.StoreComponents.useStore();
    const { SizeSelector } = window.StoreComponents;
    const { formatCurrency, getTotalStock, getFirstAvailableSize, sanitizeUrl } = core.utils;

    const currencySymbol = storeSettings?.currencySymbol || "₹";
    const totalStock = getTotalStock(product.sizes);
    const isSoldOut = totalStock <= 0;
    const isWishlisted = wishlistIds.includes(product.id);

    const [selectedSize, setSelectedSize] = useState(() => getFirstAvailableSize(product.sizes));

    // Keep selectedSize synced if live Firestore stock drops to 0
    useEffect(() => {
      const currentQty = selectedSize ? Number(product.sizes?.[selectedSize]) || 0 : 0;
      if (currentQty <= 0) {
        setSelectedSize(getFirstAvailableSize(product.sizes));
      }
    }, [product.sizes, selectedSize, getFirstAvailableSize]);

    const primaryImg = sanitizeUrl(product.imageUrls?.[0] || "");
    const secondaryImg = sanitizeUrl(product.imageUrls?.[1] || "");
    const productHref = `./product.html?id=${encodeURIComponent(product.id)}`;

    const handleAddToBag = (e) => {
      e.preventDefault();
      if (isSoldOut || !selectedSize) {
        showToast("This product is currently sold out.", "warning");
        return;
      }
      addToCart(product, selectedSize, 1);
    };

    const handleWishlistClick = (e) => {
      e.preventDefault();
      e.stopPropagation();
      toggleWishlist(product.id, product.title);
    };

    return (
      <article className="product-card">
        <a href={productHref} className="product-card-media" aria-label={product.title}>
          <div className="product-badge-stack">
            {isSoldOut ? (
              <span className="badge text-bg-danger">Sold Out</span>
            ) : (
              product.isFeatured && (
                <span
                  className="badge"
                  style={{ backgroundColor: "var(--accent-gold)", color: "#181715" }}
                >
                  Trending
                </span>
              )
            )}
          </div>

          <button
            type="button"
            className={`product-wishlist-btn ${isWishlisted ? "wishlisted" : ""}`}
            onClick={handleWishlistClick}
            aria-label={isWishlisted ? "Remove from wishlist" : "Add to wishlist"}
            title={isWishlisted ? "Remove from wishlist" : "Save to wishlist"}
          >
            <i className={`bi ${isWishlisted ? "bi-heart-fill" : "bi-heart"}`} />
          </button>

          {primaryImg ? (
            <>
              <img
                src={primaryImg}
                alt={`${product.title} — ${product.color || ""}`}
                className={`primary-img ${secondaryImg ? "has-secondary" : ""}`}
                loading="lazy"
              />
              {secondaryImg && (
                <img
                  src={secondaryImg}
                  alt={`${product.title} alternate view`}
                  className="secondary-img"
                  loading="lazy"
                />
              )}
            </>
          ) : (
            <div className="w-100 h-100 d-flex align-items-center justify-content-center text-secondary">
              <i className="bi bi-image fs-2" />
            </div>
          )}
        </a>

        <div className="p-3 d-flex flex-column flex-grow-1 justify-content-between gap-2">
          <div>
            <div className="d-flex justify-content-between align-items-center text-secondary mb-1" style={{ fontSize: "0.72rem" }}>
              <span className="text-uppercase fw-semibold">{product.category || "Menswear"}</span>
              <span>{product.color || ""}</span>
            </div>
            <a href={productHref} className="d-block fw-semibold text-dark text-truncate" title={product.title}>
              {product.title}
            </a>
            <div className="fw-bold mt-1" style={{ fontSize: "1rem" }}>
              {formatCurrency(product.price, currencySymbol)}
            </div>
          </div>

          <div className="d-flex flex-column gap-2 pt-1">
            <SizeSelector
              sizes={product.sizes}
              selectedSize={selectedSize}
              onSelect={setSelectedSize}
              variant="compact"
            />
            <button
              type="button"
              className={`btn btn-sm w-100 ${isSoldOut ? "btn-outline-secondary" : "btn-brand-dark"}`}
              disabled={isSoldOut || !selectedSize}
              onClick={handleAddToBag}
            >
              {isSoldOut ? (
                "Sold Out"
              ) : (
                <>
                  <i className="bi bi-bag-plus me-1" /> Add to Bag
                </>
              )}
            </button>
          </div>
        </div>
      </article>
    );
  }

  window.StoreComponents = {
    ...(window.StoreComponents || {}),
    ProductCard
  };
})();
