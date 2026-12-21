// store/components/SizeSelector.jsx
// Strictly size-only selector (each colour is its own product document).
// Disables & strikes through zero-stock sizes; displays low-stock urgency (<= 3 units).

(function () {
  function SizeSelector({
    sizes = {},
    selectedSize = "",
    onSelect,
    variant = "compact", // compact (ProductCard) | large (Product Details)
    showUrgency = false
  }) {
    const entries = Object.entries(sizes || {});
    if (entries.length === 0) {
      return <div className="small text-secondary">No sizes configured</div>;
    }

    const selectedQty = selectedSize ? Math.max(0, Number(sizes[selectedSize]) || 0) : 0;

    return (
      <div>
        <div className="d-flex flex-wrap gap-1" role="radiogroup" aria-label="Select size">
          {entries.map(([sizeLabel, rawQty]) => {
            const qty = Math.max(0, Math.floor(Number(rawQty) || 0));
            const isOut = qty <= 0;
            const isSelected = !isOut && selectedSize === sizeLabel;

            return (
              <button
                key={sizeLabel}
                type="button"
                role="radio"
                aria-checked={isSelected}
                disabled={isOut}
                onClick={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  if (!isOut && onSelect) onSelect(sizeLabel);
                }}
                className={`size-pill-btn ${variant === "large" ? "size-lg" : ""} ${
                  isSelected ? "selected" : ""
                }`}
                title={isOut ? `${sizeLabel} — Sold Out` : `${sizeLabel} — ${qty} in stock`}
              >
                {sizeLabel}
              </button>
            );
          })}
        </div>

        {showUrgency && selectedSize && selectedQty > 0 && selectedQty <= 3 && (
          <div className="mt-2 small fw-semibold" style={{ color: "var(--accent-crimson)" }}>
            <i className="bi bi-fire me-1" />
            Only {selectedQty} {selectedQty === 1 ? "piece" : "pieces"} left in size {selectedSize} — order soon!
          </div>
        )}
      </div>
    );
  }

  window.StoreComponents = {
    ...(window.StoreComponents || {}),
    SizeSelector
  };
})();
