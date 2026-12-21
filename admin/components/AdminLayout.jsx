// admin/components/AdminLayout.jsx
// Shared Admin Studio shell: Auth & role guard, dark sidebar with live Firestore badges,
// responsive mobile drawer, dynamic store branding, toast stack, and confirmation dialog.

(function () {
  const {
    useState,
    useEffect,
    useRef,
    useCallback,
    createContext,
    useContext
  } = React;

  const AdminUIContext = createContext(null);

  /**
   * Hook for waiting safely on shared/bootstrap.js ES module readiness.
   */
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

  function useAdminUI() {
    const ctx = useContext(AdminUIContext);
    if (!ctx) {
      throw new Error("useAdminUI must be used inside <AdminLayout>.");
    }
    return ctx;
  }

  const NAV_SECTIONS = [
    {
      label: "Overview",
      items: [
        { key: "dashboard", label: "Dashboard", href: "./dashboard.html", icon: "bi-speedometer2" }
      ]
    },
    {
      label: "Catalogue",
      items: [
        { key: "products", label: "Products", href: "./products.html", icon: "bi-bag", badgeKey: "products" },
        { key: "inventory", label: "Inventory", href: "./inventory.html", icon: "bi-boxes" },
        { key: "categories", label: "Categories", href: "./categories.html", icon: "bi-grid" },
        { key: "brands", label: "Brands", href: "./brands.html", icon: "bi-award" }
      ]
    },
    {
      label: "Sales & CRM",
      items: [
        { key: "orders", label: "Orders", href: "./orders.html", icon: "bi-receipt", badgeKey: "pendingOrders", isGoldWhenPositive: true },
        { key: "coupons", label: "Coupons", href: "./coupons.html", icon: "bi-ticket-perforated", badgeKey: "activeCoupons" },
        { key: "customers", label: "Customers", href: "./customers.html", icon: "bi-people", badgeKey: "customers" },
        { key: "returns", label: "Returns & Refunds", href: "./returns.html", icon: "bi-arrow-return-left" },
        { key: "reviews", label: "Reviews", href: "./reviews.html", icon: "bi-star" }
      ]
    },
    {
      label: "Storefront & Insights",
      items: [
        { key: "content", label: "Homepage / Content", href: "./content.html", icon: "bi-layout-text-window-reverse" },
        { key: "reports", label: "Reports", href: "./reports.html", icon: "bi-bar-chart-line" },
        { key: "notifications", label: "Notifications", href: "./notifications.html", icon: "bi-bell" },
        { key: "activity-logs", label: "Activity Logs", href: "./activity-logs.html", icon: "bi-shield-check" },
        { key: "settings", label: "Settings", href: "./settings.html", icon: "bi-gear" }
      ]
    }
  ];

  function AdminSkeleton({ rows = 4, height = 56 }) {
    return (
      <div className="d-flex flex-column gap-3">
        {Array.from({ length: rows }).map((_, i) => (
          <div key={i} className="skeleton w-100" style={{ height: `${height}px` }} />
        ))}
      </div>
    );
  }

  function AdminEmptyState({ icon = "bi-inbox", title = "Nothing here yet", description = "", action = null }) {
    return (
      <div className="editorial-card p-5 text-center">
        <div
          className="mx-auto mb-3 d-flex align-items-center justify-content-center rounded-circle"
          style={{ width: 58, height: 58, backgroundColor: "var(--bg-subtle)", color: "var(--text-secondary)" }}
        >
          <i className={`bi ${icon} fs-4`} />
        </div>
        <h5 className="mb-1">{title}</h5>
        {description && <p className="text-secondary small mb-3 mx-auto" style={{ maxWidth: 420 }}>{description}</p>}
        {action}
      </div>
    );
  }

  function AdminLayout({
    activePage = "dashboard",
    pageTitle = "Dashboard",
    topbarActions = null,
    children
  }) {
    const core = useAppCore();

    // Auth & Role Guard State
    const [authStatus, setAuthStatus] = useState("checking"); // checking | authorized | denied
    const [adminUser, setAdminUser] = useState(null);
    const [adminProfile, setAdminProfile] = useState(null);

    // Dynamic Store Settings
    const [storeSettings, setStoreSettings] = useState(null);

    // Live Sidebar Badges
    const [badges, setBadges] = useState({
      products: 0,
      pendingOrders: 0,
      activeCoupons: 0,
      customers: 0
    });

    // UI Controls
    const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
    const [loggingOut, setLoggingOut] = useState(false);
    const [toasts, setToasts] = useState([]);
    const [confirmState, setConfirmState] = useState(null);

    // Refs to cleanly tear down Firestore listeners on logout or unmount
    const badgeUnsubRef = useRef(null);
    const settingsUnsubRef = useRef(null);
    const confirmResolverRef = useRef(null);

    const stopRealtimeListeners = useCallback(() => {
      if (badgeUnsubRef.current) {
        badgeUnsubRef.current();
        badgeUnsubRef.current = null;
      }
      if (settingsUnsubRef.current) {
        settingsUnsubRef.current();
        settingsUnsubRef.current = null;
      }
    }, []);

    // Toast Notification API
    const dismissToast = useCallback((id) => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, []);

    const showToast = useCallback((message, type = "info", duration = 3800) => {
      const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      setToasts((prev) => [...prev.slice(-3), { id, message, type }]);
      if (duration > 0) {
        setTimeout(() => {
          setToasts((prev) => prev.filter((t) => t.id !== id));
        }, duration);
      }
    }, []);

    // Confirmation Dialog API (returns Promise<boolean>)
    const confirmAction = useCallback(({
      title = "Confirm Action",
      message = "Are you sure you want to proceed?",
      confirmText = "Confirm",
      cancelText = "Cancel",
      variant = "crimson" // crimson | gold | dark
    } = {}) => {
      return new Promise((resolve) => {
        confirmResolverRef.current = resolve;
        setConfirmState({ title, message, confirmText, cancelText, variant });
      });
    }, []);

    const handleConfirmClose = useCallback((result) => {
      if (confirmResolverRef.current) {
        confirmResolverRef.current(result);
        confirmResolverRef.current = null;
      }
      setConfirmState(null);
    }, []);

    // Keyboard Escape handler for mobile sidebar & confirm dialog
    useEffect(() => {
      const onKeyDown = (e) => {
        if (e.key === "Escape") {
          if (confirmState) handleConfirmClose(false);
          else if (mobileMenuOpen) setMobileMenuOpen(false);
        }
      };
      window.addEventListener("keydown", onKeyDown);
      return () => window.removeEventListener("keydown", onKeyDown);
    }, [confirmState, mobileMenuOpen, handleConfirmClose]);

    // 1. Verify Admin Authentication & Firestore Role
    useEffect(() => {
      if (!core) return;
      let cancelled = false;

      const unsubAuth = core.services.auth.subscribeAuthState(async (user) => {
        if (cancelled) return;

        if (!user) {
          stopRealtimeListeners();
          setAuthStatus("denied");
          const currentFile = window.location.pathname.split("/").pop() || "dashboard.html";
          const qs = window.location.search || "";
          const redirectTarget = encodeURIComponent(`${currentFile}${qs}`);
          window.location.replace(`./login.html?redirect=${redirectTarget}`);
          return;
        }

        try {
          const profile = await core.services.auth.getUserProfile(user.uid);
          if (cancelled) return;

          if (!profile || profile.role !== "admin") {
            stopRealtimeListeners();
            sessionStorage.setItem(
              "admin_auth_notice",
              "Access denied. Customer accounts cannot access Admin Studio."
            );
            await core.services.auth.logoutUser();
            window.location.replace("./login.html?error=unauthorized");
            return;
          }

          setAdminUser(user);
          setAdminProfile(profile);
          setAuthStatus("authorized");
        } catch (err) {
          console.error("Admin role verification error:", err);
          stopRealtimeListeners();
          sessionStorage.setItem(
            "admin_auth_notice",
            "Unable to verify administrator privileges. Please sign in again."
          );
          await core.services.auth.logoutUser();
          window.location.replace("./login.html?error=unauthorized");
        }
      });

      return () => {
        cancelled = true;
        unsubAuth();
        stopRealtimeListeners();
      };
    }, [core, stopRealtimeListeners]);

    // 2. Start Live Settings & Sidebar Badge Listeners once authorized
    useEffect(() => {
      if (!core || authStatus !== "authorized") return;

      settingsUnsubRef.current = core.services.settings.subscribeStoreSettings((data) => {
        setStoreSettings(data);
        core.services.settings.applyBrandingToDocument(data, `${pageTitle} — Admin`);
      });

      badgeUnsubRef.current = core.services.adminBadges.subscribeAdminBadges((nextBadges) => {
        setBadges(nextBadges);
      });

      return () => {
        stopRealtimeListeners();
      };
    }, [core, authStatus, pageTitle, stopRealtimeListeners]);

    // Logout handler (unsubscribes listeners BEFORE signing out)
    const handleLogout = async () => {
      const ok = await confirmAction({
        title: "Sign Out of Admin Studio",
        message: "You will be signed out of your administrator session on this device.",
        confirmText: "Sign Out",
        variant: "dark"
      });
      if (!ok || !core) return;

      setLoggingOut(true);
      try {
        stopRealtimeListeners();
        await core.services.auth.logoutUser();
        window.location.replace("./login.html");
      } catch (err) {
        setLoggingOut(false);
        showToast("Failed to sign out. Please try again.", "error");
      }
    };

    // Loading / Verifying Gate
    if (!core || authStatus !== "authorized") {
      return (
        <div className="admin-auth-screen">
          <div className="admin-spinner-ring mb-3" />
          <h5 className="mb-1">Verifying Admin Access</h5>
          <p className="text-secondary small mb-0">
            Checking administrator credentials and security permissions...
          </p>
        </div>
      );
    }

    const storeName = storeSettings?.storeName || "Admin Studio";
    const safeLogo = core.utils.sanitizeUrl(storeSettings?.logoUrl || "");
    const monogram = storeName.trim().charAt(0).toUpperCase() || "A";
    const adminDisplayName = adminProfile?.name || adminUser?.displayName || "Administrator";
    const adminInitial = adminDisplayName.charAt(0).toUpperCase();

    const contextValue = {
      core,
      adminUser,
      adminProfile,
      storeSettings: storeSettings || core.services.settings.DEFAULT_STORE_SETTINGS,
      badges,
      showToast,
      confirmAction
    };

    const confirmBtnClass =
      confirmState?.variant === "gold"
        ? "btn-brand-gold"
        : confirmState?.variant === "dark"
        ? "btn-brand-dark"
        : "btn-brand-crimson";

    return (
      <AdminUIContext.Provider value={contextValue}>
        <div className="admin-shell">
          {/* Mobile Backdrop */}
          {mobileMenuOpen && (
            <div
              className="admin-sidebar-backdrop d-lg-none"
              onClick={() => setMobileMenuOpen(false)}
              aria-hidden="true"
            />
          )}

          {/* Sidebar Navigation */}
          <aside
            className={`admin-sidebar ${mobileMenuOpen ? "mobile-open" : ""}`}
            aria-label="Admin Navigation"
          >
            <div className="admin-sidebar-brand">
              <a href="./dashboard.html" className="admin-brand-logo-wrap">
                {safeLogo ? (
                  <img
                    src={safeLogo}
                    alt={storeName}
                    className="admin-brand-logo"
                  />
                ) : (
                  <div className="admin-brand-monogram">{monogram}</div>
                )}
                <div className="min-w-0">
                  <div className="admin-brand-title" title={storeName}>{storeName}</div>
                  <div className="admin-brand-subtitle">Admin Studio</div>
                </div>
              </a>
              <button
                type="button"
                className="btn btn-sm text-light d-lg-none p-1"
                onClick={() => setMobileMenuOpen(false)}
                aria-label="Close navigation menu"
              >
                <i className="bi bi-x-lg" />
              </button>
            </div>

            <nav className="admin-nav-scroll">
              {NAV_SECTIONS.map((section) => (
                <div key={section.label}>
                  <div className="admin-nav-section-label">{section.label}</div>
                  {section.items.map((item) => {
                    const isActive = activePage === item.key;
                    const badgeVal = item.badgeKey ? badges[item.badgeKey] : null;
                    const highlightGold = Boolean(item.isGoldWhenPositive && badgeVal > 0);
                    return (
                      <a
                        key={item.key}
                        href={item.href}
                        className={`admin-nav-link ${isActive ? "active" : ""}`}
                        aria-current={isActive ? "page" : undefined}
                        onClick={() => setMobileMenuOpen(false)}
                      >
                        <span className="admin-nav-link-left">
                          <i className={`bi ${item.icon}`} />
                          <span className="text-truncate">{item.label}</span>
                        </span>
                        {badgeVal !== null && (
                          <span
                            className={`admin-nav-badge ${highlightGold ? "badge-pending-gold" : ""}`}
                            title={`${badgeVal} ${item.label.toLowerCase()}`}
                          >
                            {badgeVal}
                          </span>
                        )}
                      </a>
                    );
                  })}
                </div>
              ))}
            </nav>

            <div className="admin-sidebar-footer">
              <div className="admin-user-chip">
                <div className="admin-user-avatar">{adminInitial}</div>
                <div className="admin-user-meta">
                  <div className="admin-user-name">{adminDisplayName}</div>
                  <div className="admin-user-email" title={adminUser.email}>{adminUser.email}</div>
                </div>
              </div>
              <button
                type="button"
                className="btn-sidebar-logout"
                onClick={handleLogout}
                disabled={loggingOut}
              >
                <i className="bi bi-box-arrow-right" />
                {loggingOut ? "Signing out..." : "Sign Out"}
              </button>
            </div>
          </aside>

          {/* Main Content Area */}
          <div className="admin-main">
            <header className="admin-topbar">
              <div className="admin-topbar-left">
                <button
                  type="button"
                  className="btn btn-brand-outline btn-sm d-lg-none"
                  onClick={() => setMobileMenuOpen(true)}
                  aria-label="Open navigation menu"
                >
                  <i className="bi bi-list fs-5" />
                </button>
                <h1 className="admin-topbar-title">{pageTitle}</h1>
              </div>

              <div className="admin-topbar-actions">
                {topbarActions}
                <a
                  href="../store/index.html"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="btn btn-brand-outline btn-sm d-inline-flex align-items-center gap-1"
                  title="Open Customer Storefront in a new tab"
                >
                  <i className="bi bi-box-arrow-up-right" />
                  <span className="d-none d-sm-inline">View Store</span>
                </a>
              </div>
            </header>

            <main className="admin-content">
              {typeof children === "function" ? children(contextValue) : children}
            </main>
          </div>
        </div>

        {/* Global Toast Stack */}
        <div className="toast-stack no-print" role="region" aria-live="polite" aria-label="Notifications">
          {toasts.map((t) => (
            <div key={t.id} className={`app-toast toast-${t.type}`}>
              <div className="d-flex align-items-center gap-2">
                <i
                  className={`bi ${
                    t.type === "success"
                      ? "bi-check-circle-fill text-success"
                      : t.type === "error"
                      ? "bi-exclamation-octagon-fill text-danger"
                      : t.type === "warning"
                      ? "bi-exclamation-triangle-fill text-warning"
                      : "bi-info-circle-fill text-warning"
                  }`}
                />
                <span>{t.message}</span>
              </div>
              <button
                type="button"
                className="btn btn-sm text-light p-0 opacity-75"
                onClick={() => dismissToast(t.id)}
                aria-label="Dismiss notification"
              >
                <i className="bi bi-x-lg" />
              </button>
            </div>
          ))}
        </div>

        {/* Global Confirmation Dialog */}
        {confirmState && (
          <div
            className="admin-modal-backdrop no-print"
            role="dialog"
            aria-modal="true"
            aria-labelledby="admin-confirm-title"
            onClick={() => handleConfirmClose(false)}
          >
            <div className="admin-modal-dialog" onClick={(e) => e.stopPropagation()}>
              <div className="p-4">
                <div className="d-flex align-items-start gap-3">
                  <div
                    className={`kpi-icon-box flex-shrink-0 ${
                      confirmState.variant === "crimson" ? "kpi-crimson" : "kpi-gold"
                    }`}
                  >
                    <i
                      className={`bi ${
                        confirmState.variant === "crimson"
                          ? "bi-exclamation-triangle-fill"
                          : "bi-question-circle-fill"
                      }`}
                    />
                  </div>
                  <div>
                    <h5 id="admin-confirm-title" className="mb-1">{confirmState.title}</h5>
                    <p className="text-secondary small mb-0">{confirmState.message}</p>
                  </div>
                </div>
              </div>
              <div className="px-4 py-3 bg-light border-top d-flex justify-content-end gap-2">
                <button
                  type="button"
                  className="btn btn-brand-outline btn-sm px-3"
                  onClick={() => handleConfirmClose(false)}
                >
                  {confirmState.cancelText}
                </button>
                <button
                  type="button"
                  className={`btn ${confirmBtnClass} btn-sm px-3`}
                  onClick={() => handleConfirmClose(true)}
                >
                  {confirmState.confirmText}
                </button>
              </div>
            </div>
          </div>
        )}
      </AdminUIContext.Provider>
    );
  }

  window.AdminComponents = {
    ...(window.AdminComponents || {}),
    AdminLayout,
    useAdminUI,
    useAppCore,
    AdminSkeleton,
    AdminEmptyState
  };
})();
