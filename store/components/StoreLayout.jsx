// store/components/StoreLayout.jsx
// Shared Customer Storefront Shell & React Context:
// - Real-time settings/store & settings/homepage listeners (never hardcodes store name)
// - Desktop & Mobile Header, Search, Category Navigation
// - Slide-out Cart Drawer with localStorage persistence & Free Shipping progress bar
// - Customer Auth Modal (Sign In, Register, Forgot Password) + Guest Wishlist Merge
// - Editorial Footer, Toasts, Skeletons, and Error Boundary

(function () {
  const {
    useState,
    useEffect,
    useMemo,
    useCallback,
    createContext,
    useContext
  } = React;

  const StoreContext = createContext(null);

  function useAppCore() {
    const [core, setCore] = useState(() => window.AppCore || null);
    useEffect(() => {
      if (window.AppCore) {
        setCore(window.AppCore);
        return;
      }
      const onReady = (e) => setCore(e.detail || window.AppCore);
      window.addEventListener("appcore:ready", onReady);
      return () => window.removeEventListener("appcore:ready", onReady);
    }, []);
    return core;
  }

  function useStore() {
    const ctx = useContext(StoreContext);
    if (!ctx) throw new Error("useStore must be used inside <StoreLayout>.");
    return ctx;
  }

  class StoreErrorBoundary extends React.Component {
    constructor(props) {
      super(props);
      this.state = { error: null };
    }
    static getDerivedStateFromError(error) {
      return { error };
    }
    componentDidCatch(err, info) {
      console.error("Storefront runtime error:", err, info);
    }
    render() {
      if (this.state.error) {
        return (
          <div className="container py-5" style={{ maxWidth: 600 }}>
            <div className="editorial-card p-4 border-danger">
              <h5 className="text-danger mb-2">Something went wrong loading this page</h5>
              <pre className="bg-light p-3 rounded small mb-3" style={{ whiteSpace: "pre-wrap" }}>
                {this.state.error.message || String(this.state.error)}
              </pre>
              <button className="btn btn-brand-dark btn-sm" onClick={() => window.location.reload()}>
                Reload Page
              </button>
            </div>
          </div>
        );
      }
      return this.props.children;
    }
  }

  function StoreSkeletonGrid({ count = 4 }) {
    return (
      <div className="row g-3 g-md-4">
        {Array.from({ length: count }).map((_, i) => (
          <div key={i} className="col-6 col-md-4 col-lg-3">
            <div className="editorial-card p-2">
              <div className="skeleton w-100 mb-2" style={{ aspectRatio: "4 / 5" }} />
              <div className="skeleton mb-2" style={{ height: 14, width: "65%" }} />
              <div className="skeleton mb-2" style={{ height: 18, width: "45%" }} />
              <div className="skeleton" style={{ height: 32, width: "100%" }} />
            </div>
          </div>
        ))}
      </div>
    );
  }

  function StoreEmptyState({ icon = "bi-bag", title = "Nothing found", description = "", action = null }) {
    return (
      <div className="editorial-card p-5 text-center">
        <div
          className="mx-auto mb-3 d-flex align-items-center justify-content-center rounded-circle"
          style={{ width: 60, height: 60, background: "var(--bg-subtle)", color: "var(--text-secondary)" }}
        >
          <i className={`bi ${icon} fs-4`} />
        </div>
        <h4 className="h5 mb-1">{title}</h4>
        {description && <p className="text-secondary small mb-3 mx-auto" style={{ maxWidth: 420 }}>{description}</p>}
        {action}
      </div>
    );
  }

  function mapCustomerAuthError(code) {
    switch (code) {
      case "auth/invalid-credential":
      case "auth/wrong-password":
      case "auth/user-not-found":
        return "Invalid email or password.";
      case "auth/email-already-in-use":
        return "An account with this email already exists. Try signing in instead.";
      case "auth/weak-password":
        return "Password should be at least 6 characters long.";
      case "auth/invalid-email":
        return "Please enter a valid email address.";
      case "auth/too-many-requests":
        return "Too many attempts. Please wait a few minutes and try again.";
      default:
        return "Authentication failed. Please check your details and try again.";
    }
  }

  function StoreLayout({ pageTitle = "", activeNav = "", children }) {
    const core = useAppCore();
    const storefrontApi =
      (core && core.services && core.services.storefront) || window.__STOREFRONT_SERVICE_FALLBACK__;

    // Live Storefront State
    const [storeSettings, setStoreSettings] = useState(null);
    const [homepageContent, setHomepageContent] = useState(null);
    const [categories, setCategories] = useState([]);
    const [activeProducts, setActiveProducts] = useState([]);
    const [productsLoading, setProductsLoading] = useState(true);

    // Auth & Wishlist State
    const [user, setUser] = useState(null);
    const [userProfile, setUserProfile] = useState(null);
    const [authReady, setAuthReady] = useState(false);
    const [wishlistIds, setWishlistIds] = useState([]);

    // Cart State (persisted in localStorage)
    const [cart, setCart] = useState([]);
    const [cartOpen, setCartOpen] = useState(false);

    // Navigation & Search
    const [mobileNavOpen, setMobileNavOpen] = useState(false);
    const [searchQuery, setSearchQuery] = useState(() => {
      const params = new URLSearchParams(window.location.search);
      return params.get("q") || "";
    });
    const [announcementIdx, setAnnouncementIdx] = useState(0);

    // Auth Modal State
    const [authModalOpen, setAuthModalOpen] = useState(false);
    const [authMode, setAuthMode] = useState("login"); // login | register | reset
    const [authForm, setAuthForm] = useState({ name: "", email: "", phone: "", password: "" });
    const [authBusy, setAuthBusy] = useState(false);
    const [authError, setAuthError] = useState("");
    const [authSuccess, setAuthSuccess] = useState("");

    // Toasts
    const [toasts, setToasts] = useState([]);

    const showToast = useCallback((message, type = "info", duration = 3400) => {
      const id = `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      setToasts((prev) => [...prev.slice(-3), { id, message, type }]);
      if (duration > 0) {
        setTimeout(() => {
          setToasts((prev) => prev.filter((t) => t.id !== id));
        }, duration);
      }
    }, []);

    // Hydrate Cart & Guest Wishlist from localStorage on boot
    useEffect(() => {
      if (!storefrontApi) return;
      setCart(storefrontApi.readCartFromStorage());
      setWishlistIds(storefrontApi.readGuestWishlist());
    }, [storefrontApi]);

    // Subscribe to dynamic settings/store, settings/homepage, categories, and active products
    useEffect(() => {
      if (!core || !storefrontApi) return;

      const unsubSettings = core.services.settings.subscribeStoreSettings((data) => {
        setStoreSettings(data);
        core.services.settings.applyBrandingToDocument(data, pageTitle);
      });

      const unsubHome = core.services.settings.subscribeHomepageContent((data) => {
        setHomepageContent(data);
      });

      const unsubCats = core.services.categories.subscribeCategories((list) => {
        setCategories(list.filter((c) => c.isActive !== false));
      });

      const unsubProds = storefrontApi.subscribeActiveProducts(
        (list) => {
          setActiveProducts(list);
          setProductsLoading(false);
        },
        () => {
          setProductsLoading(false);
        }
      );

      return () => {
        unsubSettings();
        unsubHome();
        unsubCats();
        unsubProds();
      };
    }, [core, storefrontApi, pageTitle]);

    // Subscribe to Auth State + Merge Guest Wishlist into Firestore on Sign-In
    useEffect(() => {
      if (!core || !storefrontApi) return;
      let active = true;

      const unsubAuth = core.services.auth.subscribeAuthState(async (firebaseUser) => {
        if (!active) return;
        setUser(firebaseUser || null);

        if (!firebaseUser) {
          setUserProfile(null);
          setWishlistIds(storefrontApi.readGuestWishlist());
          setAuthReady(true);
          return;
        }

        try {
          const profile = await core.services.auth.getUserProfile(firebaseUser.uid);
          if (!active) return;
          setUserProfile(profile);

          const mergedWishlist = await storefrontApi.mergeGuestWishlistToUser(
            firebaseUser.uid,
            profile?.wishlist || []
          );
          if (!active) return;
          setWishlistIds(mergedWishlist);
        } catch (err) {
          console.warn("Customer profile/wishlist sync warning:", err);
          setWishlistIds(storefrontApi.readGuestWishlist());
        } finally {
          if (active) setAuthReady(true);
        }
      });

      return () => {
        active = false;
        unsubAuth();
      };
    }, [core, storefrontApi]);

    // Escape key closes Cart Drawer, Mobile Menu, and Auth Modal
    useEffect(() => {
      const onKeyDown = (e) => {
        if (e.key !== "Escape") return;
        if (authModalOpen) setAuthModalOpen(false);
        else if (cartOpen) setCartOpen(false);
        else if (mobileNavOpen) setMobileNavOpen(false);
      };
      window.addEventListener("keydown", onKeyDown);
      return () => window.removeEventListener("keydown", onKeyDown);
    }, [authModalOpen, cartOpen, mobileNavOpen]);

    // Build Dynamic Announcement Messages
    const effectiveSettings = storeSettings || (core ? core.services.settings.DEFAULT_STORE_SETTINGS : {});
    const effectiveHome = homepageContent || (core ? core.services.settings.DEFAULT_HOMEPAGE_CONTENT : {});

    const announcements = useMemo(() => {
      if (!core) return [];
      const list = [];
      const symbol = effectiveSettings.currencySymbol || "₹";
      const threshold = Number(effectiveSettings.freeShippingThreshold) || 0;

      if (effectiveHome.includeDynamicShippingAnnouncement !== false && threshold > 0) {
        list.push(`Free Shipping on Orders Above ${core.utils.formatCurrency(threshold, symbol)}`);
      }
      if (Array.isArray(effectiveHome.announcements)) {
        effectiveHome.announcements.forEach((m) => {
          if (m && m.trim()) list.push(m.trim());
        });
      }
      if (list.length === 0) {
        const payParts = [
          effectiveSettings.codEnabled !== false ? "COD Available" : null,
          effectiveSettings.upiEnabled !== false ? "UPI Accepted" : null
        ].filter(Boolean);
        if (payParts.length) list.push(payParts.join(" • "));
      }
      return list;
    }, [core, effectiveSettings, effectiveHome]);

    useEffect(() => {
      if (announcements.length <= 1) return;
      const timer = setInterval(() => {
        setAnnouncementIdx((prev) => (prev + 1) % announcements.length);
      }, 4500);
      return () => clearInterval(timer);
    }, [announcements.length]);

    // Product lookup map for live stock validation in Cart Drawer
    const productById = useMemo(() => {
      return new Map(activeProducts.map((p) => [p.id, p]));
    }, [activeProducts]);

    // Cart Operations (capped against live available stock)
    const persistCart = useCallback(
      (nextCart) => {
        setCart(nextCart);
        if (storefrontApi) storefrontApi.writeCartToStorage(nextCart);
      },
      [storefrontApi]
    );

    const addToCart = useCallback(
      (product, size, qtyToAdd = 1) => {
        if (!product || !size) return;
        const available = Math.max(0, Math.floor(Number(product.sizes?.[size]) || 0));
        if (available <= 0) {
          showToast(`Size ${size} is currently out of stock.`, "warning");
          return;
        }

        const existingIdx = cart.findIndex(
          (item) => item.productId === product.id && item.size === size
        );
        const currentInBag = existingIdx >= 0 ? Number(cart[existingIdx].quantity) || 0 : 0;
        const desired = currentInBag + qtyToAdd;

        if (desired > available) {
          showToast(`Only ${available} left in stock for size ${size}.`, "warning");
          return;
        }

        const nextCart = [...cart];
        const snapshot = {
          productId: product.id,
          title: product.title || "",
          color: product.color || "",
          size,
          price: Number(product.price) || 0,
          quantity: desired,
          imageUrl: core.utils.sanitizeUrl(product.imageUrls?.[0] || "")
        };

        if (existingIdx >= 0) nextCart[existingIdx] = snapshot;
        else nextCart.push(snapshot);

        persistCart(nextCart);
        setCartOpen(true);
        showToast(`Added "${product.title}" (${size}) to bag.`, "success");
      },
      [cart, core, persistCart, showToast]
    );

    const updateCartQty = useCallback(
      (productId, size, delta) => {
        const idx = cart.findIndex((i) => i.productId === productId && i.size === size);
        if (idx < 0) return;

        const nextQty = (Number(cart[idx].quantity) || 0) + delta;
        if (nextQty <= 0) {
          const filtered = cart.filter((_, i) => i !== idx);
          persistCart(filtered);
          return;
        }

        const liveProduct = productById.get(productId);
        if (liveProduct) {
          const maxStock = Math.max(0, Math.floor(Number(liveProduct.sizes?.[size]) || 0));
          if (nextQty > maxStock) {
            showToast(`Maximum available stock for size ${size} is ${maxStock}.`, "warning");
            return;
          }
        }

        const nextCart = [...cart];
        nextCart[idx] = { ...nextCart[idx], quantity: nextQty };
        persistCart(nextCart);
      },
      [cart, productById, persistCart, showToast]
    );

    const removeFromCart = useCallback(
      (productId, size) => {
        persistCart(cart.filter((i) => !(i.productId === productId && i.size === size)));
      },
      [cart, persistCart]
    );

    const clearCart = useCallback(() => {
      persistCart([]);
    }, [persistCart]);

    // Wishlist Toggle (Guest localStorage OR Authenticated Firestore)
    const toggleWishlist = useCallback(
      async (productId, title = "Item") => {
        if (!storefrontApi || !productId) return;
        const exists = wishlistIds.includes(productId);
        const nextIds = exists
          ? wishlistIds.filter((id) => id !== productId)
          : [...wishlistIds, productId];

        setWishlistIds(nextIds);
        try {
          if (user) {
            await storefrontApi.saveUserWishlist(user.uid, nextIds);
          } else {
            storefrontApi.writeGuestWishlist(nextIds);
          }
          showToast(
            exists ? `Removed "${title}" from wishlist.` : `Saved "${title}" to wishlist.`,
            "info"
          );
        } catch (err) {
          console.error("Wishlist save error:", err);
          setWishlistIds(wishlistIds);
          showToast("Could not update wishlist. Please try again.", "error");
        }
      },
      [storefrontApi, wishlistIds, user, showToast]
    );

    const clearWishlist = useCallback(async () => {
      if (!storefrontApi) return;
      setWishlistIds([]);
      try {
        if (user) await storefrontApi.saveUserWishlist(user.uid, []);
        else storefrontApi.writeGuestWishlist([]);
        showToast("Wishlist cleared.", "info");
      } catch {
        showToast("Failed to clear wishlist.", "error");
      }
    }, [storefrontApi, user, showToast]);

    // Auth Modal Helpers
    const openAuthModal = useCallback((mode = "login") => {
      setAuthMode(mode);
      setAuthError("");
      setAuthSuccess("");
      setAuthModalOpen(true);
    }, []);

    const handleAuthSubmit = async (e) => {
      e.preventDefault();
      if (!core || authBusy) return;
      setAuthError("");
      setAuthSuccess("");

      if (!core.utils.isValidEmail(authForm.email)) {
        setAuthError("Please enter a valid email address.");
        return;
      }

      if (authMode === "reset") {
        setAuthBusy(true);
        try {
          await core.services.auth.requestPasswordReset(authForm.email);
          setAuthSuccess("Password reset link sent to your email address.");
        } catch (err) {
          setAuthError(mapCustomerAuthError(err?.code));
        } finally {
          setAuthBusy(false);
        }
        return;
      }

      if (!authForm.password || authForm.password.length < 6) {
        setAuthError("Password must be at least 6 characters.");
        return;
      }

      if (authMode === "register" && authForm.name.trim().length < 2) {
        setAuthError("Please enter your full name.");
        return;
      }

      setAuthBusy(true);
      try {
        if (authMode === "register") {
          await core.services.auth.registerCustomer({
            name: authForm.name,
            email: authForm.email,
            password: authForm.password,
            phone: authForm.phone
          });
          showToast("Welcome! Your account has been created.", "success");
        } else {
          await core.services.auth.loginWithEmail(authForm.email, authForm.password);
          showToast("Signed in successfully.", "success");
        }
        setAuthForm({ name: "", email: "", phone: "", password: "" });
        setAuthModalOpen(false);
      } catch (err) {
        setAuthError(mapCustomerAuthError(err?.code));
      } finally {
        setAuthBusy(false);
      }
    };

    const handleSearchSubmit = (e) => {
      e.preventDefault();
      const q = searchQuery.trim();
      window.location.href = q ? `./shop.html?q=${encodeURIComponent(q)}` : "./shop.html";
    };

    // Derived Cart & Free Shipping Calculations
    const cartCount = useMemo(
      () => cart.reduce((sum, item) => sum + (Number(item.quantity) || 0), 0),
      [cart]
    );
    const cartSubtotal = useMemo(
      () =>
        cart.reduce((sum, item) => {
          const liveProd = productById.get(item.productId);
          const unitPrice = liveProd ? Number(liveProd.price) || 0 : Number(item.price) || 0;
          return sum + unitPrice * (Number(item.quantity) || 0);
        }, 0),
      [cart, productById]
    );

    // Count only active wishlisted products for the badge
    const activeWishlistCount = useMemo(() => {
      if (productsLoading) return wishlistIds.length;
      return wishlistIds.filter((id) => productById.has(id)).length;
    }, [wishlistIds, productById, productsLoading]);

    if (!core || !storefrontApi) {
      return (
        <div className="d-flex flex-column align-items-center justify-content-center min-vh-100 p-4 text-center">
          <div className="spinner-border text-dark mb-3" role="status" />
          <p className="text-secondary small mb-0">Loading storefront...</p>
        </div>
      );
    }

    const currencySymbol = effectiveSettings.currencySymbol || "₹";
    const storeName = effectiveSettings.storeName || "Editorial Menswear";
    const safeLogo = core.utils.sanitizeUrl(effectiveSettings.logoUrl || "");
    const monogram = storeName.trim().charAt(0).toUpperCase() || "S";

    const freeThreshold = Math.max(0, Number(effectiveSettings.freeShippingThreshold) || 0);
    const flatShipping = Math.max(0, Number(effectiveSettings.flatShippingFee) || 0);
    const freeShippingUnlocked = flatShipping === 0 || (freeThreshold > 0 && cartSubtotal >= freeThreshold);
    const remainingForFreeShipping = freeThreshold > 0 ? Math.max(0, freeThreshold - cartSubtotal) : 0;
    const freeShippingPct =
      freeThreshold > 0 ? Math.min(100, Math.round((cartSubtotal / freeThreshold) * 100)) : 100;

    const navCategories =
      categories.length > 0
        ? categories.map((c) => c.name)
        : ["T-Shirts", "Shirts", "Pants", "Jeans", "Socks"];

    const firstName = user
      ? String(userProfile?.name || user.displayName || "Account").trim().split(/\s+/)[0]
      : "";

    const waSupportUrl = effectiveSettings.whatsappNumber
      ? core.utils.buildWhatsAppUrl(
          effectiveSettings.whatsappNumber,
          `Hi ${storeName}, I need assistance with shopping.`
        )
      : "#";

    const contextValue = {
      core,
      storefrontApi,
      storeSettings: effectiveSettings,
      homepageContent: effectiveHome,
      categories,
      activeProducts,
      productsLoading,
      user,
      userProfile,
      authReady,
      cart,
      cartCount,
      cartSubtotal,
      addToCart,
      updateCartQty,
      removeFromCart,
      clearCart,
      cartOpen,
      setCartOpen,
      wishlistIds,
      toggleWishlist,
      clearWishlist,
      openAuthModal,
      showToast
    };

    return (
      <StoreContext.Provider value={contextValue}>
        <div className="d-flex flex-column min-vh-100">
          {/* Announcement Bar */}
          {announcements.length > 0 && (
            <div className="store-announcement-bar">
              {announcements[announcementIdx % announcements.length]}
            </div>
          )}

          {/* Sticky Storefront Header */}
          <header className="store-header">
            <div className="container py-2 py-lg-3">
              <div className="d-flex align-items-center justify-content-between gap-2 gap-lg-3">
                {/* Left: Mobile Menu Toggle + Dynamic Brand */}
                <div className="d-flex align-items-center gap-2">
                  <button
                    type="button"
                    className="store-icon-btn d-lg-none"
                    onClick={() => setMobileNavOpen(true)}
                    aria-label="Open menu"
                  >
                    <i className="bi bi-list fs-5" />
                  </button>

                  <a href="./index.html" className="store-brand-link">
                    {safeLogo ? (
                      <img src={safeLogo} alt={storeName} className="store-brand-logo" />
                    ) : (
                      <span className="store-brand-monogram">{monogram}</span>
                    )}
                    <span className="store-brand-name">{storeName}</span>
                  </a>
                </div>

                {/* Center: Desktop Category Navigation */}
                <nav className="d-none d-lg-flex align-items-center gap-1" aria-label="Main categories">
                  <a
                    href="./shop.html"
                    className={`store-nav-link ${activeNav === "shop" ? "active" : ""}`}
                  >
                    Shop All
                  </a>
                  {navCategories.slice(0, 5).map((cat) => (
                    <a
                      key={cat}
                      href={`./shop.html?category=${encodeURIComponent(cat)}`}
                      className={`store-nav-link ${activeNav === cat ? "active" : ""}`}
                    >
                      {cat}
                    </a>
                  ))}
                </nav>

                {/* Right: Desktop Search + Wishlist + Account + Bag */}
                <div className="d-flex align-items-center gap-2">
                  <form onSubmit={handleSearchSubmit} className="d-none d-xl-flex" style={{ width: 210 }}>
                    <div className="input-group input-group-sm">
                      <input
                        type="search"
                        className="form-control"
                        placeholder="Search styles..."
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                        aria-label="Search products"
                      />
                      <button type="submit" className="btn btn-outline-secondary" aria-label="Search">
                        <i className="bi bi-search" />
                      </button>
                    </div>
                  </form>

                  <a
                    href="./wishlist.html"
                    className="store-icon-btn"
                    title="Wishlist"
                    aria-label="Wishlist"
                  >
                    <i className="bi bi-heart" />
                    {activeWishlistCount > 0 && (
                      <span className="store-count-badge">{activeWishlistCount}</span>
                    )}
                  </a>

                  {user ? (
                    <a href="./account.html" className="store-icon-btn" title="My Account">
                      <i className="bi bi-person-check" />
                      <span className="d-none d-sm-inline fw-medium">{firstName}</span>
                    </a>
                  ) : (
                    <button
                      type="button"
                      className="store-icon-btn"
                      onClick={() => openAuthModal("login")}
                    >
                      <i className="bi bi-person" />
                      <span className="d-none d-sm-inline fw-medium">Sign In</span>
                    </button>
                  )}

                  <button
                    type="button"
                    className="store-icon-btn btn-brand-dark border-0"
                    style={{ background: "var(--bg-sidebar)", color: "#FFFFFF" }}
                    onClick={() => setCartOpen(true)}
                    aria-label="Open shopping bag"
                  >
                    <i className="bi bi-bag" />
                    <span className="store-count-badge">{cartCount}</span>
                    <span className="d-none d-md-inline small fw-semibold ms-1">
                      {core.utils.formatCurrency(cartSubtotal, currencySymbol)}
                    </span>
                  </button>
                </div>
              </div>

              {/* Mobile Search Input */}
              <form onSubmit={handleSearchSubmit} className="d-xl-none mt-2">
                <div className="input-group input-group-sm">
                  <span className="input-group-text bg-white">
                    <i className="bi bi-search text-secondary" />
                  </span>
                  <input
                    type="search"
                    className="form-control"
                    placeholder="Search T-shirts, shirts, jeans, colours..."
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    aria-label="Search store"
                  />
                </div>
              </form>
            </div>

            {/* Mobile Scrollable Category Pills */}
            <div className="mobile-category-strip d-lg-none">
              <a
                href="./shop.html"
                className={`category-pill-link ${activeNav === "shop" ? "active" : ""}`}
              >
                All Styles
              </a>
              {navCategories.map((cat) => (
                <a
                  key={cat}
                  href={`./shop.html?category=${encodeURIComponent(cat)}`}
                  className={`category-pill-link ${activeNav === cat ? "active" : ""}`}
                >
                  {cat}
                </a>
              ))}
            </div>
          </header>

          {/* Page Content */}
          <main className="flex-grow-1">
            {typeof children === "function" ? children(contextValue) : children}
          </main>

          {/* Editorial Footer */}
          <footer className="store-footer pt-5 pb-4 mt-5">
            <div className="container">
              <div className="row g-4 pb-4 border-bottom border-secondary border-opacity-25">
                <div className="col-12 col-lg-4">
                  <div className="d-flex align-items-center gap-2 mb-2">
                    {safeLogo ? (
                      <img src={safeLogo} alt={storeName} style={{ height: 32, objectFit: "contain" }} />
                    ) : (
                      <span
                        className="store-brand-monogram"
                        style={{ background: "var(--accent-gold)", color: "#181715" }}
                      >
                        {monogram}
                      </span>
                    )}
                    <span className="font-editorial fs-4 fw-bold text-white">{storeName}</span>
                  </div>
                  <p className="small mb-3" style={{ color: "rgba(250,248,244,0.68)" }}>
                    {effectiveSettings.description || effectiveSettings.tagline}
                  </p>
                  {effectiveSettings.whatsappNumber && (
                    <a
                      href={waSupportUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="btn btn-brand-gold btn-sm"
                    >
                      <i className="bi bi-whatsapp me-1" /> Chat on WhatsApp
                    </a>
                  )}
                </div>

                <div className="col-6 col-md-4 col-lg-2">
                  <h6 className="text-white text-uppercase small fw-bold mb-3" style={{ letterSpacing: "0.08em" }}>
                    Shop
                  </h6>
                  <ul className="list-unstyled small d-flex flex-column gap-2 mb-0">
                    <li><a href="./shop.html">All Products</a></li>
                    {navCategories.slice(0, 5).map((cat) => (
                      <li key={cat}>
                        <a href={`./shop.html?category=${encodeURIComponent(cat)}`}>{cat}</a>
                      </li>
                    ))}
                  </ul>
                </div>

                <div className="col-6 col-md-4 col-lg-3">
                  <h6 className="text-white text-uppercase small fw-bold mb-3" style={{ letterSpacing: "0.08em" }}>
                    Customer Care
                  </h6>
                  <ul className="list-unstyled small d-flex flex-column gap-2 mb-0">
                    <li><a href="./account.html">My Account & Orders</a></li>
                    <li><a href="./wishlist.html">Saved Wishlist</a></li>
                    <li><a href="./help.html">Help & FAQ</a></li>
                    <li><a href="./contact.html">Contact Us</a></li>
                    <li><a href="./policies.html?type=shipping">Shipping Policy</a></li>
                    <li><a href="./policies.html?type=returns">Returns & Exchanges</a></li>
                  </ul>
                </div>

                <div className="col-12 col-md-4 col-lg-3">
                  <h6 className="text-white text-uppercase small fw-bold mb-3" style={{ letterSpacing: "0.08em" }}>
                    Contact & Policies
                  </h6>
                  <div className="small d-flex flex-column gap-2" style={{ color: "rgba(250,248,244,0.68)" }}>
                    {effectiveSettings.contactPhone && (
                      <div><i className="bi bi-telephone me-2 text-warning" />{effectiveSettings.contactPhone}</div>
                    )}
                    {effectiveSettings.contactEmail && (
                      <div><i className="bi bi-envelope me-2 text-warning" />{effectiveSettings.contactEmail}</div>
                    )}
                    {effectiveSettings.storeAddress && (
                      <div><i className="bi bi-geo-alt me-2 text-warning" />{effectiveSettings.storeAddress}</div>
                    )}
                    <div className="pt-2 d-flex flex-wrap gap-3">
                      <a href="./policies.html?type=privacy" className="text-decoration-underline">Privacy</a>
                      <a href="./policies.html?type=terms" className="text-decoration-underline">Terms</a>
                      <a href="./policies.html?type=refund" className="text-decoration-underline">Refunds</a>
                    </div>
                  </div>
                </div>
              </div>

              <div className="pt-3 d-flex flex-wrap justify-content-between align-items-center gap-2 small" style={{ color: "rgba(250,248,244,0.52)" }}>
                <span>© {new Date().getFullYear()} {storeName}. All rights reserved.</span>
                <span>
                  {[
                    effectiveSettings.codEnabled !== false ? "Cash on Delivery" : null,
                    effectiveSettings.upiEnabled !== false ? "Manual UPI" : null
                  ].filter(Boolean).join(" • ")}
                </span>
              </div>
            </div>
          </footer>
        </div>

        {/* =========================================================
            MOBILE NAVIGATION DRAWER
            ========================================================= */}
        {mobileNavOpen && (
          <>
            <div className="store-drawer-backdrop" onClick={() => setMobileNavOpen(false)} />
            <aside className="store-drawer drawer-left" aria-label="Mobile navigation">
              <div className="p-3 border-bottom d-flex justify-content-between align-items-center bg-dark text-white">
                <span className="font-editorial fw-bold fs-5">{storeName}</span>
                <button
                  type="button"
                  className="btn-close btn-close-white"
                  onClick={() => setMobileNavOpen(false)}
                  aria-label="Close navigation"
                />
              </div>
              <div className="p-3 flex-grow-1 overflow-auto d-flex flex-column gap-1">
                <a href="./index.html" className="store-nav-link py-2">Home</a>
                <a href="./shop.html" className="store-nav-link py-2">Shop All</a>
                <hr className="my-2" />
                <div className="text-uppercase text-secondary fw-semibold px-2 mb-1" style={{ fontSize: "0.7rem" }}>
                  Categories
                </div>
                {navCategories.map((cat) => (
                  <a
                    key={cat}
                    href={`./shop.html?category=${encodeURIComponent(cat)}`}
                    className="store-nav-link py-2"
                  >
                    {cat}
                  </a>
                ))}
                <hr className="my-2" />
                <a href="./wishlist.html" className="store-nav-link py-2">
                  <i className="bi bi-heart me-2" /> Wishlist ({activeWishlistCount})
                </a>
                {user ? (
                  <a href="./account.html" className="store-nav-link py-2">
                    <i className="bi bi-person me-2" /> My Account ({firstName})
                  </a>
                ) : (
                  <button
                    type="button"
                    className="store-nav-link py-2 text-start border-0 bg-transparent"
                    onClick={() => {
                      setMobileNavOpen(false);
                      openAuthModal("login");
                    }}
                  >
                    <i className="bi bi-person me-2" /> Sign In / Register
                  </button>
                )}
                <a href="./help.html" className="store-nav-link py-2">Help & FAQ</a>
                <a href="./contact.html" className="store-nav-link py-2">Contact Us</a>
              </div>
            </aside>
          </>
        )}

        {/* =========================================================
            SLIDE-OUT SHOPPING BAG / CART DRAWER
            ========================================================= */}
        {cartOpen && (
          <>
            <div className="store-drawer-backdrop" onClick={() => setCartOpen(false)} />
            <aside className="store-drawer" role="dialog" aria-modal="true" aria-label="Shopping bag">
              <div className="px-4 py-3 border-bottom d-flex justify-content-between align-items-center">
                <div>
                  <h5 className="mb-0">Shopping Bag ({cartCount})</h5>
                  <div className="text-secondary small">
                    {core.utils.formatCurrency(cartSubtotal, currencySymbol)} subtotal
                  </div>
                </div>
                <button
                  type="button"
                  className="btn-close"
                  onClick={() => setCartOpen(false)}
                  aria-label="Close shopping bag"
                />
              </div>

              {/* Free Shipping Progress Meter */}
              {freeThreshold > 0 && (
                <div className="px-4 py-2 border-bottom" style={{ background: "var(--bg-main)" }}>
                  <div className="small mb-1">
                    {freeShippingUnlocked ? (
                      <span className="text-success fw-semibold">
                        <i className="bi bi-check-circle-fill me-1" />
                        You unlocked FREE shipping!
                      </span>
                    ) : (
                      <span>
                        Add{" "}
                        <strong>{core.utils.formatCurrency(remainingForFreeShipping, currencySymbol)}</strong>{" "}
                        more for <strong>FREE shipping</strong>
                      </span>
                    )}
                  </div>
                  <div className="shipping-meter-track">
                    <div
                      className={`shipping-meter-fill ${freeShippingUnlocked ? "complete" : ""}`}
                      style={{ width: `${freeShippingPct}%` }}
                    />
                  </div>
                </div>
              )}

              {/* Cart Items */}
              <div className="p-4 flex-grow-1 overflow-auto">
                {cart.length === 0 ? (
                  <div className="text-center py-5">
                    <i className="bi bi-bag fs-1 text-secondary opacity-50 d-block mb-2" />
                    <h6 className="mb-1">Your shopping bag is empty</h6>
                    <p className="text-secondary small mb-3">
                      Explore our latest menswear arrivals and pick your size.
                    </p>
                    <a
                      href="./shop.html"
                      className="btn btn-brand-dark btn-sm px-4"
                      onClick={() => setCartOpen(false)}
                    >
                      Continue Shopping
                    </a>
                  </div>
                ) : (
                  <div className="d-flex flex-column gap-3">
                    {cart.map((item) => {
                      const liveProd = productById.get(item.productId);
                      const unitPrice = liveProd ? Number(liveProd.price) || 0 : Number(item.price) || 0;
                      const maxStock = liveProd
                        ? Math.max(0, Math.floor(Number(liveProd.sizes?.[item.size]) || 0))
                        : null;
                      const thumb = core.utils.sanitizeUrl(liveProd?.imageUrls?.[0] || item.imageUrl || "");

                      return (
                        <div
                          key={`${item.productId}-${item.size}`}
                          className="d-flex gap-3 pb-3 border-bottom"
                        >
                          <a href={`./product.html?id=${encodeURIComponent(item.productId)}`}>
                            {thumb ? (
                              <img
                                src={thumb}
                                alt={item.title}
                                className="rounded border flex-shrink-0"
                                style={{ width: 68, height: 85, objectFit: "cover" }}
                              />
                            ) : (
                              <div
                                className="rounded bg-light d-flex align-items-center justify-content-center text-secondary flex-shrink-0"
                                style={{ width: 68, height: 85 }}
                              >
                                <i className="bi bi-bag" />
                              </div>
                            )}
                          </a>

                          <div className="flex-grow-1 min-w-0 small">
                            <div className="d-flex justify-content-between align-items-start gap-2">
                              <a
                                href={`./product.html?id=${encodeURIComponent(item.productId)}`}
                                className="fw-semibold text-truncate d-block"
                              >
                                {liveProd?.title || item.title}
                              </a>
                              <button
                                type="button"
                                className="btn btn-link p-0 text-secondary"
                                onClick={() => removeFromCart(item.productId, item.size)}
                                aria-label="Remove item"
                              >
                                <i className="bi bi-trash" />
                              </button>
                            </div>
                            <div className="text-secondary" style={{ fontSize: "0.75rem" }}>
                              {item.color ? `${item.color} • ` : ""}Size: <strong>{item.size}</strong>
                            </div>
                            <div className="fw-semibold mt-1">
                              {core.utils.formatCurrency(unitPrice, currencySymbol)}
                            </div>

                            {maxStock !== null && item.quantity > maxStock && (
                              <div className="text-danger mt-1" style={{ fontSize: "0.72rem" }}>
                                Only {maxStock} left in stock — reduce quantity
                              </div>
                            )}

                            <div className="d-flex justify-content-between align-items-center mt-2">
                              <div className="btn-group btn-group-sm" role="group" aria-label="Item quantity">
                                <button
                                  type="button"
                                  className="btn btn-outline-secondary py-0 px-2"
                                  onClick={() => updateCartQty(item.productId, item.size, -1)}
                                  aria-label="Decrease quantity"
                                >
                                  −
                                </button>
                                <span className="btn btn-outline-secondary disabled text-dark fw-semibold py-0 px-2">
                                  {item.quantity}
                                </span>
                                <button
                                  type="button"
                                  className="btn btn-outline-secondary py-0 px-2"
                                  disabled={maxStock !== null && item.quantity >= maxStock}
                                  onClick={() => updateCartQty(item.productId, item.size, 1)}
                                  aria-label="Increase quantity"
                                >
                                  +
                                </button>
                              </div>
                              <span className="fw-bold">
                                {core.utils.formatCurrency(unitPrice * item.quantity, currencySymbol)}
                              </span>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Cart Footer */}
              <div className="p-4 border-top bg-light">
                <div className="d-flex justify-content-between align-items-center mb-2">
                  <span className="text-secondary small">Estimated Subtotal</span>
                  <span className="fs-5 fw-bold">
                    {core.utils.formatCurrency(cartSubtotal, currencySymbol)}
                  </span>
                </div>
                <p className="text-secondary mb-3" style={{ fontSize: "0.73rem" }}>
                  Coupons & exact shipping calculated at checkout.
                </p>
                <a
                  href={cart.length > 0 ? "./checkout.html" : "#"}
                  className={`btn btn-brand-dark w-100 py-2 ${cart.length === 0 ? "disabled" : ""}`}
                  aria-disabled={cart.length === 0}
                  onClick={(e) => {
                    if (cart.length === 0) e.preventDefault();
                  }}
                >
                  Proceed to Checkout <i className="bi bi-arrow-right ms-1" />
                </a>
              </div>
            </aside>
          </>
        )}

        {/* =========================================================
            CUSTOMER AUTH MODAL (Sign In / Register / Forgot Password)
            ========================================================= */}
        {authModalOpen && (
          <div
            className="store-modal-backdrop"
            role="dialog"
            aria-modal="true"
            onClick={() => !authBusy && setAuthModalOpen(false)}
          >
            <div className="store-modal-card p-4" onClick={(e) => e.stopPropagation()}>
              <div className="d-flex justify-content-between align-items-start mb-3">
                <div>
                  <h4 className="mb-1">
                    {authMode === "login"
                      ? "Welcome Back"
                      : authMode === "register"
                      ? "Create Account"
                      : "Reset Password"}
                  </h4>
                  <p className="text-secondary small mb-0">
                    {authMode === "login"
                      ? `Sign in to sync your wishlist & track orders at ${storeName}.`
                      : authMode === "register"
                      ? "Save addresses, sync wishlist, and view real-time order tracking."
                      : "We will email you a password reset link."}
                  </p>
                </div>
                <button
                  type="button"
                  className="btn-close"
                  onClick={() => !authBusy && setAuthModalOpen(false)}
                  aria-label="Close"
                />
              </div>

              {authError && (
                <div className="alert alert-danger small py-2 mb-3">{authError}</div>
              )}
              {authSuccess && (
                <div className="alert alert-success small py-2 mb-3">{authSuccess}</div>
              )}

              <form onSubmit={handleAuthSubmit} noValidate className="d-flex flex-column gap-3">
                {authMode === "register" && (
                  <>
                    <div>
                      <label className="form-label small fw-semibold" htmlFor="authName">Full Name *</label>
                      <input
                        id="authName"
                        type="text"
                        className="form-control"
                        placeholder="Your full name"
                        value={authForm.name}
                        onChange={(e) => setAuthForm({ ...authForm, name: e.target.value })}
                        required
                      />
                    </div>
                    <div>
                      <label className="form-label small fw-semibold" htmlFor="authPhone">Phone Number (Optional)</label>
                      <input
                        id="authPhone"
                        type="tel"
                        className="form-control"
                        placeholder="10-digit mobile number"
                        value={authForm.phone}
                        onChange={(e) => setAuthForm({ ...authForm, phone: e.target.value })}
                      />
                    </div>
                  </>
                )}

                <div>
                  <label className="form-label small fw-semibold" htmlFor="authEmail">Email Address *</label>
                  <input
                    id="authEmail"
                    type="email"
                    className="form-control"
                    placeholder="you@example.com"
                    value={authForm.email}
                    onChange={(e) => setAuthForm({ ...authForm, email: e.target.value })}
                    required
                  />
                </div>

                {authMode !== "reset" && (
                  <div>
                    <div className="d-flex justify-content-between align-items-center mb-1">
                      <label className="form-label small fw-semibold mb-0" htmlFor="authPass">
                        Password *
                      </label>
                      {authMode === "login" && (
                        <button
                          type="button"
                          className="btn btn-link btn-sm p-0 text-secondary text-decoration-none"
                          onClick={() => {
                            setAuthMode("reset");
                            setAuthError("");
                            setAuthSuccess("");
                          }}
                        >
                          Forgot password?
                        </button>
                      )}
                    </div>
                    <input
                      id="authPass"
                      type="password"
                      className="form-control"
                      placeholder="At least 6 characters"
                      value={authForm.password}
                      onChange={(e) => setAuthForm({ ...authForm, password: e.target.value })}
                      required
                    />
                  </div>
                )}

                <button type="submit" className="btn btn-brand-dark w-100 py-2" disabled={authBusy}>
                  {authBusy
                    ? "Please wait..."
                    : authMode === "login"
                    ? "Sign In"
                    : authMode === "register"
                    ? "Create Account"
                    : "Send Reset Link"}
                </button>
              </form>

              <div className="text-center small text-secondary mt-3 pt-3 border-top">
                {authMode === "login" ? (
                  <>
                    New to {storeName}?{" "}
                    <button
                      type="button"
                      className="btn btn-link btn-sm p-0 fw-semibold text-dark"
                      onClick={() => {
                        setAuthMode("register");
                        setAuthError("");
                        setAuthSuccess("");
                      }}
                    >
                      Create an account
                    </button>
                  </>
                ) : (
                  <>
                    Already have an account?{" "}
                    <button
                      type="button"
                      className="btn btn-link btn-sm p-0 fw-semibold text-dark"
                      onClick={() => {
                        setAuthMode("login");
                        setAuthError("");
                        setAuthSuccess("");
                      }}
                    >
                      Sign In
                    </button>
                  </>
                )}
              </div>
            </div>
          </div>
        )}

        {/* Global Toast Stack */}
        <div className="toast-stack no-print" role="region" aria-live="polite">
          {toasts.map((t) => (
            <div key={t.id} className={`app-toast toast-${t.type}`}>
              <span>{t.message}</span>
              <button
                type="button"
                className="btn btn-sm text-light p-0 opacity-75"
                onClick={() => setToasts((prev) => prev.filter((x) => x.id !== t.id))}
                aria-label="Dismiss"
              >
                <i className="bi bi-x-lg" />
              </button>
            </div>
          ))}
        </div>
      </StoreContext.Provider>
    );
  }

  window.StoreComponents = {
    ...(window.StoreComponents || {}),
    StoreLayout,
    useStore,
    StoreSkeletonGrid,
    StoreEmptyState,
    StoreErrorBoundary
  };
})();
