import { retryRead } from "./retry-read.js";
import React, { useState, useEffect } from "react";
import { createRoot } from "react-dom/client";
import {
  Leaf,
  Search,
  SlidersHorizontal,
  Plus,
  ArrowUpRight,
  BookOpen,
  Calculator,
  Monitor,
  Wrench,
  Palette,
  Package,
  LayoutGrid,
  Repeat2,
  Heart, MessageCircle,
  LogOut,
  UserRound,
  Bell,
  ShieldCheck,
  X,
  Check,
  ArrowRight,
} from "lucide-react";
import "./style.css";
import "./theme.css";
import { categories, categoryGroups } from "./categories.js";
const engineeringDepartments = [
  "Aerospace Engineering", "Agricultural Engineering", "Artificial Intelligence & Data Science",
  "Artificial Intelligence & Machine Learning", "Automobile Engineering", "Biomedical Engineering",
  "Biotechnology", "Chemical Engineering", "Civil Engineering", "Computer Engineering",
  "Computer Science", "Computer Science and Engineering", "Cyber Security", "Data Science",
  "Electrical Engineering", "Electrical and Electronics Engineering", "Electronics Engineering",
  "Electronics and Communication Engineering", "Electronics and Telecommunication Engineering",
  "Engineering Physics", "Environmental Engineering", "Food Technology", "Industrial Engineering",
  "Information Technology", "Instrumentation Engineering", "Instrumentation and Control Engineering",
  "Manufacturing Engineering", "Marine Engineering", "Materials Science and Engineering",
  "Mechanical Engineering", "Mechatronics Engineering", "Metallurgical Engineering",
  "Mining Engineering", "Petroleum Engineering", "Polymer Engineering", "Production Engineering",
  "Robotics and Automation", "Textile Engineering", "Textile Technology",
  "Applied Sciences and Humanities", "First Year Engineering",
];
const activityTabs = ["My listings", "Wishlist", "Borrowing", "Lending", "Buying", "Selling", "Donations received", "Donations offered"];
function localDateAfter(days) {
  const date = new Date();
  date.setDate(date.getDate() + days);
  return [date.getFullYear(), String(date.getMonth() + 1).padStart(2, "0"), String(date.getDate()).padStart(2, "0")].join("-");
}
function requestGuidance(request) {
  const owner = request.isOwner;
  switch (request.status) {
    case "pending":
      return owner ? "Review this request and approve or decline it." : "Waiting for the owner to review your request.";
    case "approved":
      return owner ? "At pickup, enter the student’s code to confirm handover." : "Show your code to the owner when you meet.";
    case "borrowed":
      return owner ? "Waiting for the borrower to return the item." : "When you give the item back, request return confirmation.";
    case "return-requested":
      return owner ? "Confirm receipt once you have the item back." : "Waiting for the owner to confirm receipt.";
    default:
      return "";
  }
}
function activityTab(r) {
  if (r.mode === "sell") return r.isOwner ? "Selling" : "Buying";
  if (r.mode === "donate") return r.isOwner ? "Donations offered" : "Donations received";
  return r.isOwner ? "Lending" : "Borrowing";
}
function listingLabel(item) {
  if (item.mode === "sell") return "₹" + item.price.toLocaleString("en-IN");
  return item.mode === "donate" ? "Free donation" : "Loan";
}
function CategoryOptions() {
  return Object.entries(categoryGroups).map(([group, options]) => (
    <optgroup key={group} label={group}>{options.map(c => <option key={c}>{c}</option>)}</optgroup>
  ));
}
const icons = {
  Books: BookOpen,
  Electronics: Monitor,
  Calculators: Calculator,
  "Lab & tools": Wrench,
  "Art & stationery": Palette,
  Other: Package,
};
const mr = {
  Explore: "शोधा",
  "My dashboard": "माझे डॅशबोर्ड",
  "Need board": "गरज फलक",
  Profile: "प्रोफाइल",
  Admin: "प्रशासक",
  "List an item": "वस्तू जोडा",
  "Sign in": "लॉग इन",
  "Sign out": "लॉग आउट",
  "All items": "सर्व वस्तू",
  Books: "पुस्तके",
  Electronics: "इलेक्ट्रॉनिक्स",
  Calculators: "कॅल्क्युलेटर",
  "Lab & tools": "प्रयोगशाळा साधने",
  "Art & stationery": "कला व लेखनसामग्री",
  Other: "इतर",
  "Available only": "फक्त उपलब्ध",
  Borrow: "उधार घ्या",
  Donate: "दान",
  "Search items…": "वस्तू शोधा…",
  "Your campus. More connected.": "तुमचे कॅम्पस. अधिक जोडलेले.",
  "Share more.": "अधिक शेअर करा.",
  "Spend less.": "खर्च कमी करा.",
  "Find your next essential": "तुमची गरजेची वस्तू शोधा",
  "Available to share": "शेअर करण्यासाठी उपलब्ध",
  "Completed reuses": "पूर्ण झालेले पुनर्वापर",
  "Items donated": "दान केलेल्या वस्तू",
  "Save changes": "बदल जतन करा",
  Cancel: "रद्द करा",
  Requests: "विनंत्या",
  "My listings": "माझ्या वस्तू",
  "Post a need": "गरज पोस्ट करा",
};
async function api(path, options = {}) {
  const send = () => fetch("/api" + path, {
    credentials: "same-origin",
    ...options,
    headers: { "Content-Type": "application/json", ...options.headers },
    body: options.body ? JSON.stringify(options.body) : undefined,
  });
  const response = await ((options.method || "GET") === "GET" ? retryRead(send) : send());
  if (response.status === 429)
    throw new Error("Too many requests. Please wait a few minutes and try again.");
  const data = await response.json().catch(() => {
    throw new Error("CampusLoop is temporarily unavailable. Please try again shortly.");
  });
  if (!response.ok) throw new Error(data.error || "Request failed");
  return data;
}
const date = (d) =>
  d
    ? new Date(d).toLocaleDateString("en-IN", {
        day: "numeric",
        month: "short",
        year: "numeric",
      })
    : "No return needed";
function App() {
  const pendingAction = React.useRef(null);
  const refreshVersion = React.useRef(0);
  const [user, setUser] = useState(null),
    [ready, setReady] = useState(false),
    [page, setPage] = useState("Explore"),
    [lang, setLang] = useState(localStorage.getItem("campusloop-lang") || "en"),
    [items, setItems] = useState([]),
    [wishlist, setWishlist] = useState([]),
    [mine, setMine] = useState([]),
    [requests, setRequests] = useState([]),
    [needs, setNeeds] = useState([]),
    [reports, setReports] = useState([]),
    [overview, setOverview] = useState(null),
    [historyView, setHistoryView] = useState(false),
    [reportSearch, setReportSearch] = useState(""),
    [notifications, setNotifications] = useState([]),
    [unread, setUnread] = useState(0),
    [live, setLive] = useState(false),
    [syncError, setSyncError] = useState(""),
    [stats, setStats] = useState({}),
    [query, setQuery] = useState(""),
    [category, setCategory] = useState(""),
    [department, setDepartment] = useState(""),
    [mode, setMode] = useState(""),
    [available, setAvailable] = useState(false),
    [filtersOpen, setFiltersOpen] = useState(false),
    [loaded, setLoaded] = useState(false),
    [modal, setModal] = useState(() =>
      /^#(?:register$|reset=)/.test(window.location.hash)
        ? { type: "auth" }
        : null,
    ),
    [notice, setNotice] = useState(""),
    [loading, setLoading] = useState(false),
    [tab, setTab] = useState("My listings");
  const t = (s) => (lang === "mr" ? mr[s] || s : s);
  async function refresh() {
    const version = ++refreshVersion.current;
    try {
      const [i, n, s, r, alerts, moderation, owned, savedItems] = await Promise.all([
        api("/items"),
        api("/needs"),
        api("/stats"),
        user ? api("/requests") : [],
        user ? api("/notifications") : { notifications: [], unread: 0 },
        user?.role === "admin" && page === "Admin"
          ? Promise.all([api("/admin/reports"), api("/admin/summary")]) : [[], null],
        user ? api("/items?mine=true") : [],
        user ? api("/wishlist") : [],
      ]);
      if (version !== refreshVersion.current) return;
      setLoaded(true);
      setItems(i);
      setMine(owned);
      setWishlist(savedItems);
      setNeeds(n);
      setStats(s);
      setRequests(r);
      setNotifications(alerts.notifications);
      setUnread(alerts.unread);
      setReports(moderation[0]);
      setOverview(moderation[1]);
      setSyncError("");
    } catch (e) {
      if (version === refreshVersion.current)
        setSyncError(
          "Updates are unavailable. Check your connection or sign in again if your session expired.",
        );
    }
  }
  useEffect(() => {
    api("/me")
      .then((u) => { setUser(u); setPage("My dashboard"); })
      .catch(() => {})
      .finally(() => setReady(true));
  }, []);
  useEffect(() => {
    if (ready) refresh();
    return () => {
      refreshVersion.current++;
    };
  }, [ready, user, page === "Admin"]);
  useEffect(() => {
    window.scrollTo({ top: 0, behavior: "instant" });
  }, [page]);
  const latestRefresh = React.useRef(refresh);
  latestRefresh.current = refresh;
  useEffect(() => {
    let debounce;
    const update = () => {
      clearTimeout(debounce);
      debounce = setTimeout(() => latestRefresh.current(), 350);
    };
    const onVisible = () => {
      if (!document.hidden) update();
    };
    const interval = setInterval(onVisible, 180000 + Math.random() * 60000);
    window.addEventListener("online", update);
    document.addEventListener("visibilitychange", onVisible);
    let events;
    if (user) {
      let connected = false;
      events = new EventSource("/api/events");
      events.addEventListener("ready", () => {
        setLive(true);
        if (connected) update();
        connected = true;
      });
      events.addEventListener("change", update);
      events.onerror = () => setLive(false);
    }
    return () => {
      events?.close();
      clearInterval(interval);
      clearTimeout(debounce);
      setLive(false);
      window.removeEventListener("online", update);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [user?._id]);
  useEffect(() => {
    localStorage.setItem("campusloop-lang", lang);
    document.documentElement.lang = lang;
  }, [lang]);
  useEffect(() => {
    if (!notice) return;
    const timeout = setTimeout(() => setNotice(""), 6500);
    return () => clearTimeout(timeout);
  }, [notice]);
  const needAuth = (fn) => {
    if (user) return fn();
    pendingAction.current = fn;
    setModal({ type: "auth" });
  };
  function clearFilters() {
    setQuery("");
    setCategory("");
    setDepartment("");
    setMode("");
    setAvailable(false);
  }
  async function action(fn, message = "Saved successfully", nextModal) {
    setLoading(true);
    try {
      const result = await fn();
      setModal(nextModal ? nextModal(result) : null);
      setNotice(message);
      await refresh();
    } catch (e) {
      setNotice(e.message);
    } finally {
      setLoading(false);
    }
  }
  const filterCount = [category, department, mode, available].filter(Boolean).length;
  const offerItems = modal?.type === "offer" ? mine.filter(item => item.available && !modal.need.offers?.some(offer => (offer.item?._id || offer.item) === item._id)) : [];
  const visibleReports = reports.filter(r =>
    (r.status !== "open") === historyView &&
    [r.item?.title, r.reporter?.name, r.reason].join(" ").toLowerCase().includes(reportSearch.trim().toLowerCase())
  );
  const activityCounts = Object.fromEntries(activityTabs.map(name => [name, 0]));
  activityCounts.Wishlist = wishlist.length;
  const savedIds = new Set(wishlist.map(item => item._id));
  const saved = savedIds.has(modal?.item?._id);
  activityCounts["My listings"] = mine.length;
  for (const request of requests) activityCounts[activityTab(request)]++;
  const personalRequests = requests.filter(r => activityTab(r) === tab);
  const filtered = items.filter(
    (i) =>
      (!user || i.owner?._id !== user._id) &&
      (!category || i.category === category) &&
      (!department || i.department === department) &&
      (!mode || i.mode === mode) &&
      (!available || i.available) &&
      (i.title + " " + i.description)
        .toLowerCase()
        .includes(query.trim().toLowerCase()),
  ).sort((a, b) => Number(b.available) - Number(a.available));
  const overdue = requests.filter(
    (r) =>
      !r.isOwner &&
      r.status === "borrowed" &&
      new Date(r.dueDate) < new Date(Date.now() + 2 * 86400000),
  );
  function loanAction(r, a, body = {}) {
    action(
      () =>
        api(`/items/${r.itemId}/requests/${r._id}/${a}`, {
          method: "POST",
          body,
        }),
      "Request updated",
    );
  }
  function listingList(records, owned = false) {
    return (
      <div className="market-list">
        <div className="market-head" aria-hidden="true">
          <span>Item</span><span>{owned ? "Department" : "Listed by"}</span><span>Terms</span><span>Status</span><span />
        </div>
        {records.map(item => {
          const Icon = icons[item.category] || Package;
          return (
            <button type="button" className="market-row" key={item._id}
              onClick={() => setModal({ type: "detail", item })}>
              <span className="market-product">
                <span className={"market-thumb art-" + (categories.indexOf(item.category) % 6)}>
                  {item.image ? <img src={item.image} alt="" /> : <Icon size={25} strokeWidth={1.6} />}
                </span>
                <span><strong>{savedIds.has(item._id) && <Heart size={14} fill="currentColor" aria-label="Saved"/>} {item.title}</strong><small>{item.category} · {item.condition}</small></span>
              </span>
              <span className="market-owner">{owned ? item.department : item.owner?.name}</span>
              <span className="market-terms">{listingLabel(item)}</span>
              <span className={"market-status" + (item.available ? " available" : "")}>{item.available ? "Available" : "Unavailable"}</span>
              <ArrowRight size={16} aria-hidden="true" />
            </button>
          );
        })}
      </div>
    );
  }
  return (
    <div className="app">
      <a className="skip-link" href="#main-content">
        Skip to content
      </a>
      <datalist id="department-options">
        {engineeringDepartments.map(name => <option key={name} value={name} />)}
      </datalist>
      <aside>
        <a
          className="logo"
          href="#"
          onClick={(e) => {
            e.preventDefault();
            setPage("Explore");
          }}
        >
          <span>
            <Leaf size={24} />
          </span>
          CampusLoop<span className="dot">.</span>
        </a>
        <div className="workspace-label">THE CAMPUS COMMONS</div>
        <nav aria-label="Main navigation">
          {[
            ["Explore", LayoutGrid],
            ["My dashboard", Repeat2],
            ["Need board", BookOpen],
            ...(user ? [["Notifications", Bell]] : []),
            ["Profile", UserRound],
            ...(user?.role === "admin" ? [["Admin", ShieldCheck]] : []),
          ].map(([p, Icon]) => (
            <button
              key={p}
              data-page={p}
              className={page === p ? "nav active" : "nav"}
              aria-current={page === p ? "page" : undefined}
              onClick={() =>
                ["My dashboard", "Profile", "Admin", "Notifications"].includes(
                  p,
                )
                  ? needAuth(() => setPage(p))
                  : setPage(p)
              }
            >
              <Icon size={19} />
              <span className="nav-label">{t(p)}</span>
              <span className="compact-label">{p === "My dashboard" && lang === "en" ? "Dashboard" : t(p)}</span>
              {p === "Notifications" && unread > 0 && (
                <span className="nav-count">{unread}</span>
              )}
              {p === "Need board" && (
                <span className="nav-count">
                  {needs.filter((n) => !n.resolved).length}
                </span>
              )}
            </button>
          ))}
        </nav>
        <div className={"sidebar-user" + (user ? " signed-in" : "")}>
          {user ? (
            <>
              <Avatar person={user}/>
              <div>
                <strong>{user.name}</strong>
                <small>
                  {user.department} · Year {user.year}
                </small>
              </div>
              <button
                className="icon-button"
                aria-label="Sign out"
                onClick={() =>
                  action(async () => {
                    await api("/auth/logout", { method: "POST" });
                    refreshVersion.current++;
                    setWishlist([]); setMine([]); setNotifications([]); setReports([]); setOverview(null); setHistoryView(false); setReportSearch(""); setUnread(0); setTab("My listings");
                    setUser(null);
                    setRequests([]);
                    setPage("Explore");
                  }, "Signed out")
                }
              >
                <LogOut size={17} />
              </button>
            </>
          ) : (
            <button
              className="secondary full"
              onClick={() => setModal({ type: "auth" })}
            >
              {t("Sign in")} <ArrowRight size={16} />
            </button>
          )}
        </div>
      </aside>
      <div className="main-wrap">
        <header>
          <div className="breadcrumb">
            Campus commons <span>/</span> <strong>{t(page)}</strong>
          </div>
          <div className="header-actions">
            <select
              aria-label="Language"
              value={lang}
              onChange={(e) => setLang(e.target.value)}
            >
              <option value="en">English</option>
              <option value="mr">मराठी</option>
            </select>
            {user && (
              <button
                className="notification icon-button"
                aria-label={`Notifications${unread ? `, ${unread} unread` : ""}`}
                onClick={() => {
                  setPage("Notifications");
                }}
              >
                <Bell size={20} />
                {unread > 0 && <b>{unread > 99 ? "99+" : unread}</b>}
              </button>
            )}
            <button
              className="primary"
              onClick={() => needAuth(() => setModal({ type: "item" }))}
            >
              <Plus size={17} />
              {t("List an item")}
            </button>
          </div>
        </header>
        <main id="main-content" tabIndex={-1}>
          {user && !live && (
            <div className="live-status" role="status">
              <span className={live ? "live-dot connected" : "live-dot"} />
              Reconnecting. Updates will refresh every minute.
            </div>
          )}
          {syncError && (
            <div className="reminder" role="alert">
              <span>{syncError}</span>
              <button className="secondary" onClick={refresh}>
                Try again
              </button>
            </div>
          )}
          {page === "Notifications" && user && (
            <>
              <PageTitle
                eyebrow="STAY IN THE LOOP"
                title="Your notifications"
                text="Requests, pickup updates, offers, and return reminders in one place."
                action={
                  <button
                    className="secondary"
                    disabled={!unread || loading}
                    onClick={() =>
                      action(
                        () =>
                          api("/notifications/read-all", { method: "PATCH" }),
                        "All notifications marked as read",
                      )
                    }
                  >
                    Mark all as read
                  </button>
                }
              />
              <p className="muted small">
                {unread} unread · Showing your latest 100 updates. Reminders
                refresh while the app is open and when you return.
              </p>
              <div className="notification-list">
                {notifications.map((n) => (
                  <button
                    key={n._id}
                    className={
                      "notification-card " + (!n.readAt ? "unread" : "")
                    }
                    onClick={async () => {
                      try {
                        await api(`/notifications/${n._id}/read`, {
                          method: "PATCH",
                        });
                        setPage(n.page);
                        const related = requests.find(r => n.key?.startsWith(r._id + ":"));
                        if (related && n.key.includes(":chat:")) setModal({ type: "chat", request: related });
                        setTab(related ? activityTab(related) : "My listings");
                        await refresh();
                      } catch (e) {
                        setNotice(e.message);
                      }
                    }}
                  >
                    <span className="stat-icon">
                      <Bell size={20} />
                    </span>
                    <span>
                      <strong>{n.title}</strong>
                      <span className="notification-message">{n.message}</span>
                      <small>
                        {new Date(n.createdAt).toLocaleString("en-IN")}
                        {!n.readAt ? " · Unread" : ""}
                      </small>
                    </span>
                    <ArrowRight size={18} />
                  </button>
                ))}
              </div>
              {!notifications.length && (
                <Empty
                  title="You're all caught up"
                  text="You'll hear here when someone requests your item, responds to you, or offers help."
                />
              )}
            </>
          )}
          {page === "Explore" && (
            <>
              {!user && <section className="hero">
                <div>
                  <div className="eyebrow">
                    <span /> {t("Your campus. More connected.")}
                  </div>
                  <h1>
                    {t("Share more.")}
                    <br />
                    <em>{t("Spend less.")}</em>
                  </h1>
                  <p>
                    Books, tools and little things that make college easier.
                    <br />
                    Borrow, buy or donate supplies on campus.
                  </p>
                  <div className="hero-actions">
                    <a className="cream" href="#catalog">
                      Browse items <Search size={18} />
                    </a>
                    <button
                      className="hero-share"
                      onClick={() => needAuth(() => setModal({ type: "item" }))}
                    >
                      List an item <ArrowUpRight size={18} />
                    </button>
                  </div>
                  <div className="hero-foot">
                    <span>↻</span> Made for students. Better for the planet.
                  </div>
                </div>
                <div className="hero-visual" aria-hidden="true">
                  <div className="orbit" />
                  <div className="floating-label top-label">
                    <Check size={14} /> Shared, not shelved
                  </div>
                  <div className="book b1">
                    THE ART OF
                    <br />
                    <b>SHARING</b>
                    <Leaf size={34} />
                  </div>
                  <div className="book b2">
                    A SECOND
                    <br />
                    CHAPTER
                  </div>
                  <div className="calc">
                    <div>12345</div>
                    <div className="keys">
                      ＋ − ×<br />7 8 9<br />4 5 6<br />1 2 3
                    </div>
                  </div>
                  <div className="floating-label bottom-label">
                    <Heart size={15} /> A campus that cares
                  </div>
                </div>
              </section>}
              {user && <section className="stats" aria-label="Campus activity">
                <div>
                  <span className="stat-icon">
                    <Package />
                  </span>
                  <div>
                    <strong>{stats.available ?? "—"}</strong>
                    <span>{t("Available to share")}</span>
                  </div>
                </div>
                <div>
                  <span className="stat-icon">
                    <Repeat2 />
                  </span>
                  <div>
                    <strong>{stats.reuses ?? "—"}</strong>
                    <span>{t("Completed reuses")}</span>
                  </div>
                </div>
                <div>
                  <span className="stat-icon">
                    <Heart />
                  </span>
                  <div>
                    <strong>{stats.donations ?? "—"}</strong>
                    <span>{t("Items donated")}</span>
                  </div>
                </div>
              </section>}
              <section className="catalog" id="catalog">
                <div className="section-title">
                  <h2>Campus marketplace</h2>
                  <span className="muted small" role="status">
                    {loaded && filtered.length + (filtered.length === 1 ? " listing" : " listings")}
                  </span>
                </div>
                <div className="catalog-tools">
                <div className="search-line">
                  <label className="search">
                    <Search size={18} />
                    <input
                      aria-label="Search items"
                      placeholder={t("Search items…")}
                      value={query}
                      onChange={(e) => setQuery(e.target.value)}
                    />
                  </label>
                  <button className="secondary filter-toggle" aria-expanded={filtersOpen} aria-controls="market-filters" onClick={() => setFiltersOpen(!filtersOpen)}>
                    <SlidersHorizontal size={17} /> Filters{filterCount ? " (" + filterCount + ")" : ""}
                  </button>
                </div>
                <div id="market-filters" className="filter-row" hidden={!filtersOpen}>
                  <select aria-label="Engineering category" value={category} onChange={e => setCategory(e.target.value)}>
                    <option value="">All categories</option><CategoryOptions />
                  </select>
                  <select
                    aria-label="Department"
                    value={department}
                    onChange={(e) => setDepartment(e.target.value)}
                  >
                    <option value="">All departments</option>
                    {[...new Set([...engineeringDepartments, ...items.map(i => i.department).filter(Boolean)])].sort((a, b) => a.localeCompare(b)).map((d) => (
                      <option key={d}>{d}</option>
                    ))}
                  </select>
                  <select
                    aria-label="Listing type"
                    value={mode}
                    onChange={(e) => setMode(e.target.value)}
                  >
                    <option value="">All listing types</option>
                    <option value="sell">For sale</option>
                    <option value="lend">Borrow only</option>
                    <option value="donate">Donations only</option>
                  </select>
                  <label className="checkbox">
                    <input
                      type="checkbox"
                      checked={available}
                      onChange={(e) => setAvailable(e.target.checked)}
                    />
                    {t("Available only")}
                  </label>
                </div>
                </div>
                {(query || filterCount > 0) && (
                  <div className="filter-summary">
                    <span>
                      {[query && "“" + query + "”", category, department, {sell: "For sale", lend: "Borrow", donate: "Donations"}[mode], available && "Available only"].filter(Boolean).join(" · ")}
                    </span>
                    <button className="text-button" onClick={clearFilters}>
                      Clear all filters <X size={14} />
                    </button>
                  </div>
                )}
                {filtered.length > 0 && listingList(filtered)}
                {!loaded && !syncError && <p role="status">Loading listings…</p>}
                {loaded && !filtered.length && !syncError && (
                  <Empty
                    title={query || filterCount ? "No matching listings" : "No items from other students yet"}
                    text="Try another search or ask other students for what you need."
                    action={<button className="secondary" onClick={() => setPage("Need board")}>Open need board <ArrowRight size={16}/></button>}
                  />
                )}
              </section>
            </>
          )}
          {page === "My dashboard" && (
            <>
              <PageTitle
                eyebrow="PRIVATE DASHBOARD"
                title={user?.name?.split(" ")[0] + "’s dashboard"}
                text="Choose an activity to see your listings or track requests."
              />
              {overdue.length > 0 && (
                <div className="reminder">
                  <Bell size={21} />
                  <div>
                    <strong>
                      {overdue.length} return reminder
                      {overdue.length > 1 ? "s" : ""}
                    </strong>
                    <p>
                      {overdue
                        .map((r) => r.title + " — " + date(r.dueDate))
                        .join(" · ")}
                    </p>
                  </div>
                </div>
              )}
              <label className="activity-picker">View activity
                <select value={tab} onChange={e => setTab(e.target.value)}>
                  {activityTabs.map(v => <option key={v} value={v}>{t(v)} ({activityCounts[v]})</option>)}
                </select>
              </label>
              <div className="activity-nav" aria-label="Personal activity">
                {activityTabs.map((v) => (
                  <button
                    key={v}
                    className={tab === v ? "current" : ""}
                    aria-pressed={tab === v}
                    onClick={() => setTab(v)}
                  >
                    {t(v)} <span>{activityCounts[v]}</span>
                  </button>
                ))}
              </div>
              {tab === "Wishlist" ? (
                wishlist.length ? listingList(wishlist) : <Empty title="Your wishlist is empty" text="Open a listing and choose Save to wishlist to find it here later." action={<button className="primary" onClick={() => setPage("Explore")}>Browse items</button>} />
              ) : tab === "My listings" ? (
                mine.length ? listingList(mine, true) : <Empty title="You haven’t listed an item yet" text="Find what you need or list something you own." action={<button className="secondary" onClick={() => setPage("Explore")}>Browse items <ArrowRight size={16}/></button>} />
              ) : (
                <div className="request-list">
                  {personalRequests.map((r) => (
                    <article className="request panel" key={r._id}>
                      <div className="request-top">
                        <div>
                          <span className="eyebrow dark">
                            {r.isOwner
                              ? "INCOMING REQUEST"
                              : "YOUR REQUEST"}
                          </span>
                          <h3>{r.title}</h3>
                          <p className="muted">
                            {r.isOwner
                              ? "With " + r.borrower.name
                              : "From " + r.owner.name}{" "}
                            {r.mode === "lend" && r.dueDate && " · Due " + date(r.dueDate)}
                            {r.mode === "sell" && " · " + listingLabel(r)}
                          </p>
                        </div>
                        <span className={"pill " + r.status}>
                          {r.status.replaceAll("-", " ")}
                        </span>
                      </div>
                      {requestGuidance(r) && !r.pickupCode && <p className="next-step">{requestGuidance(r)}</p>}
                      {r.message && <p className="message">“{r.message}”</p>}
                      {r.pickupCode && (
                        <p className="code">
                          Pickup code: <b>{r.pickupCode}</b>
                          <small>
                            Share this code with the owner when you collect the
                            item.
                          </small>
                        </p>
                      )}
                      <div className="actions">
                        <button className="secondary" onClick={() => setModal({ type: "chat", request: r })}>
                          <MessageCircle size={16}/> Chat
                        </button>
                        {r.isOwner && r.status === "pending" && (
                          <>
                            <button
                              disabled={loading}
                              className="primary"
                              onClick={() => loanAction(r, "approve")}
                            >
                              Approve
                            </button>
                            <button
                              disabled={loading}
                              className="secondary"
                              onClick={() => loanAction(r, "reject")}
                            >
                              Reject
                            </button>
                          </>
                        )}
                        {r.isOwner && r.status === "approved" && (
                          <button
                            className="primary"
                            onClick={() =>
                              setModal({ type: "handover", request: r })
                            }
                          >
                            Confirm handover
                          </button>
                        )}
                        {!r.isOwner && r.status === "borrowed" && (
                          <button
                            disabled={loading}
                            className="primary"
                            onClick={() => loanAction(r, "return")}
                          >
                            Request return confirmation
                          </button>
                        )}
                        {r.isOwner && r.status === "return-requested" && (
                          <button
                            disabled={loading}
                            className="primary"
                            onClick={() => loanAction(r, "confirm-return")}
                          >
                            Confirm item received
                          </button>
                        )}
                        {["pending", "approved"].includes(r.status) && (
                          <button
                            disabled={loading}
                            className="secondary"
                            onClick={() => loanAction(r, "cancel")}
                          >
                            Cancel request
                          </button>
                        )}
                      </div>
                    </article>
                  ))}
                  {!personalRequests.length && (
                    <Empty
                      title={"No activity in " + tab.toLowerCase() + " yet"}
                      text="Requests and completed exchanges for this section will appear here."
                    />
                  )}
                </div>
              )}
            </>
          )}
          {page === "Need board" && (
            <>
              <PageTitle
                eyebrow="ASK YOUR COMMUNITY"
                title="Need board"
                text="Can't find what you need? Someone on campus might have it."
                action={
                  <button
                    className="primary"
                    onClick={() => needAuth(() => setModal({ type: "need" }))}
                  >
                    <Plus size={17} />
                    {t("Post a need")}
                  </button>
                }
              />
              <div className="needs-grid">
                {needs.map((n) => (
                  <article className="panel need" key={n._id}>
                    <div className="request-top">
                      <span className="pill">{n.category}</span>
                      <span className={n.resolved ? "muted" : "status"}>
                        {n.resolved ? "Resolved" : "Open request"}
                      </span>
                    </div>
                    <h3>{n.title}</h3>
                    <p>{n.description}</p>
                    <div className="owner">
                      <span className="avatar">{n.owner?.name?.[0]}</span>
                      <span>
                        {n.owner?.name}
                        <small>{n.owner?.department}</small>
                      </span>
                    </div>
                    {n.offers.length > 0 && (
                      <div className="offers">
                        {n.offers.map((o) => (
                          <div key={o._id}>
                            <strong>{o.owner?.name}</strong> offered{" "}
                            {o.item?.title || "a removed item"}{" "}
                            {o.item?.available && !o.item?.removed && (
                              <button
                                className="text-button"
                                onClick={() => {
                                  const i = items.find(
                                    (i) => i._id === o.item._id,
                                  );
                                  if (i) setModal({ type: "detail", item: i });
                                }}
                              >
                                View item →
                              </button>
                            )}
                          </div>
                        ))}
                      </div>
                    )}
                    <div className="actions">
                      {n.owner?._id === user?._id ? (
                        <button
                          className="secondary"
                          disabled={loading}
                          onClick={() =>
                            action(() =>
                              api("/needs/" + n._id, {
                                method: "PATCH",
                                body: { resolved: !n.resolved },
                              }),
                            )
                          }
                        >
                          {n.resolved ? "Reopen" : "Mark resolved"}
                        </button>
                      ) : (
                        !n.resolved && (
                          <button
                            className="secondary"
                            onClick={() =>
                              needAuth(() =>
                                setModal({ type: "offer", need: n }),
                              )
                            }
                          >
                            I can help <ArrowUpRight size={16} />
                          </button>
                        )
                      )}
                    </div>
                  </article>
                ))}
              </div>
              {!needs.length && (
                <Empty
                  title="What would make college easier?"
                  text="Post the first request and let your campus help."
                />
              )}
            </>
          )}
          {page === "Profile" && user && (
            <>
              <PageTitle
                eyebrow="YOUR CAMPUS IDENTITY"
                title="Your profile"
                text="Manage your photo and student details."
              />
              <div className="panel narrow">
                <p className="muted">
                  {user.email} · {user.role}
                </p>
                <ProfileForm
                  user={user}
                  loading={loading}
                  save={(body) =>
                    action(async () =>
                      setUser(await api("/me", { method: "PATCH", body })),
                    )
                  }
                />
              </div>
            </>
          )}
          {page === "Admin" && user?.role === "admin" && (
            <>
              <PageTitle eyebrow="ADMINISTRATION" title="Listing reports"
                text="Check the listing and the student's concern before making a decision." />
              {!overview ? <p role="status">{syncError || "Loading reports…"}</p> : <>
                <section className="stats" aria-label="Campus overview">
                  {[[overview.open, "Open reports"], [overview.listings, "Published listings"], [overview.students, "Students"]].map(([value, label]) =>
                    <div key={label}><div><strong>{value}</strong><span>{label}</span></div></div>)}
                </section>
                <div className="review-tools">
                  {[false,true].map(v => <button key={String(v)} aria-pressed={historyView === v}
                    className={historyView === v ? "primary" : "secondary"}
                    onClick={() => setHistoryView(v)}>{v ? "History" : "Open reports"}</button>)}
                  <input type="search" aria-label="Search reports" placeholder="Search by listing, reporter or reason"
                    value={reportSearch} onChange={e => setReportSearch(e.target.value)}/>
                </div>
                {visibleReports.map(r => <article className="panel request review-card" key={r._id}>
                  <span className="pill">{r.status}</span>
                  <h3>{r.item?.title || "Unavailable listing"}</h3>
                  <p className="prewrap">{r.reason}</p>
                  <p className="muted">Reported by {r.reporter?.name || "Former student"} · {date(r.createdAt)}</p>
                  {historyView ? <>
                    {r.reviewedAt && <p>Reviewed by {r.reviewedBy?.name || "Admin"} · {date(r.reviewedAt)}</p>}
                    {r.reviewNote && <p className="prewrap">Internal note · {r.reviewNote}</p>}
                  </> : <div className="actions">
                    <button className="primary" onClick={() => setModal({type:"review", report:r})}>Review report</button>
                  </div>}
                </article>)}
                {!visibleReports.length && <Empty title={reportSearch ? "No matching reports" : historyView ? "No decisions yet" : "No open reports"}
                  text={reportSearch ? "Try another search." : "Reports will appear here as students use CampusLoop."}/>}
              </>}
            </>
          )}
          <footer>
            <span>
              <Leaf size={15} /> CampusLoop · Good things go around.
            </span>
            <span>Built for a more resourceful campus.</span>
          </footer>
        </main>
      </div>
      {notice && (
        <div className="toast" role="status">
          {notice}
          <button
            className="icon-button"
            aria-label="Dismiss notification"
            onClick={() => setNotice("")}
          >
            <X size={17} />
          </button>
        </div>
      )}
      {modal && (
        <Modal
          key={modal.type}
          title={
            {
              chat: "Private chat",
              auth: "Welcome to the loop",
              item: modal.item ? "Edit your item" : "Share something useful",
              detail: modal.item?.title,
              need: "What do you need?",
              offer: "Offer a helping hand",
              request: "Request this item",
              handover: "Confirm pickup",
              review: "Review report",
              report: "Report this listing",
              delete: "Remove your listing",
            }[modal.type]
          }
          close={() => {
            if (!loading) {
              pendingAction.current = null;
              setModal(null);
            }
          }}
        >
          {modal.type === "chat" && user && <Conversation user={user} request={requests.find(r => r._id === modal.request._id) || modal.request} />}
          {modal.type === "auth" && (
            <AuthForm
              loading={loading}
              submit={async (path, body) => {
                setLoading(true);
                try {
                  const signedIn = await api(path, { method: "POST", body });
                  if (signedIn.message) {
                    setNotice(signedIn.message);
                    return signedIn;
                  }
                  setUser(signedIn);
                  setModal(null);
                  setNotice(
                    "Welcome, " +
                      signedIn.name.split(" ")[0] +
                      "! You're ready to share.",
                  );
                  const next = pendingAction.current;
                  pendingAction.current = null;
                  if (next) next(); else setPage("My dashboard");
                } catch (e) {
                  setNotice(e.message);
                  return { error: e.message };
                } finally {
                  setLoading(false);
                }
              }}
            />
          )}
          {modal.type === "item" && (
            <ItemForm
              initial={modal.item}
              department={user?.department}
              loading={loading}
              submit={(body) =>
                action(
                  () =>
                    api("/items" + (modal.item ? "/" + modal.item._id : ""), {
                      method: modal.item ? "PATCH" : "POST",
                      body,
                    }),
                  modal.need ? "Item listed. Confirm your offer below." : modal.item ? "Listing updated" : "Item listed. Manage it in My listings.",
                  modal.need ? (item) => {
                    setMine(previous => [item, ...previous.filter(i => i._id !== item._id)]);
                    return { type: "offer", need: modal.need, selected: item._id };
                  } : () => {
                    setTab("My listings");
                    setPage("My dashboard");
                    return null;
                  },
                )
              }
            />
          )}
          {modal.type === "detail" && (
            <>
              <div className="detail-image">
                {modal.item.image ? (
                  <img src={modal.item.image} alt={modal.item.title} />
                ) : (
                  React.createElement(icons[modal.item.category] || Package, {
                    size: 90,
                    strokeWidth: 1,
                  })
                )}
              </div>
              <div className="chips">
                <span className="pill">{modal.item.category}</span>
                <span className="pill">{modal.item.condition}</span>
                <span className="pill">
                  {listingLabel(modal.item)}
                </span>
              </div>
              <p className="prewrap">{modal.item.description}</p>
              <p className="muted">
                <Avatar person={modal.item.owner}/> Shared by {modal.item.owner?.name} · {modal.item.department}
              </p>
              <div className="actions">
                {modal.item.owner?._id === user?._id ? (
                  <>
                    <button
                      className="primary"
                      onClick={() => setModal({ ...modal, type: "item" })}
                    >
                      Edit listing
                    </button>
                    <button
                      className="danger"
                      onClick={() => setModal({ ...modal, type: "delete" })}
                    >
                      Remove
                    </button>
                  </>
                ) : (
                  <>
                    <button
                      className="secondary" disabled={loading} aria-pressed={saved}
                      onClick={() => user ? action(
                        () => api("/wishlist/" + modal.item._id, { method: saved ? "DELETE" : "POST" }),
                        saved ? "Removed from wishlist" : "Saved in My dashboard → Wishlist"
                      ) : needAuth(() => setModal(modal))}>
                      <Heart size={16} fill={saved ? "currentColor" : "none"}/>
                      {saved ? "Remove from wishlist" : "Save to wishlist"}
                    </button>
                    <button
                      disabled={!modal.item.available}
                      className="primary"
                      onClick={() =>
                        needAuth(() => setModal({ ...modal, type: "request" }))
                      }
                    >
                      {modal.item.available
                        ? "Request " +
                          (modal.item.mode === "lend"
                            ? "to borrow"
                            : modal.item.mode === "sell" ? "to buy" : "donation")
                        : "Currently unavailable"}{" "}
                      <ArrowUpRight size={17} />
                    </button>
                    <button
                      className="text-button"
                      onClick={() =>
                        needAuth(() => setModal({ ...modal, type: "report" }))
                      }
                    >
                      Report listing
                    </button>
                  </>
                )}
              </div>
            </>
          )}
          {modal.type === "request" && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const f = new FormData(e.currentTarget);
                action(
                  () =>
                    api("/items/" + modal.item._id + "/requests", {
                      method: "POST",
                      body: {
                        message: f.get("message"),
                        ...(modal.item.mode === "lend"
                          ? {
                              dueDate: new Date(
                                f.get("dueDate") + "T18:00:00",
                              ).toISOString(),
                            }
                          : {}),
                      },
                    }),
                  "Request sent. You can track it here.",
                  () => {
                    setTab(activityTab({ mode: modal.item.mode, isOwner: false }));
                    setPage("My dashboard");
                    return null;
                  },
                );
              }}
            >
              <p>
                Request <strong>{modal.item.title}</strong> from{" "}
                {modal.item.owner?.name}.
              </p>
              {modal.item.mode === "lend" && (
                <Field label="Return date (by 6 PM)">
                  <input
                    required
                    name="dueDate"
                    type="date"
                    min={localDateAfter(1)}
                    max={localDateAfter(89)}
                  />
                </Field>
              )}
              {modal.item.mode === "sell" && <p>Price: {listingLabel(modal.item)}. Arrange payment with the seller at pickup.</p>}
              <Field label="Message to the owner">
                <textarea
                  name="message"
                  maxLength={500}
                  placeholder="Tell them what you need it for and suggest a campus pickup spot."
                />
              </Field>
              <Submit loading={loading}>Send request</Submit>
            </form>
          )}
          {modal.type === "handover" && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                loanAction(modal.request, "handover", {
                  code: new FormData(e.currentTarget).get("code"),
                });
              }}
            >
              <p>
                Ask the student for the six-digit code shown in their dashboard.
                Confirm only when you hand over the item.
              </p>
              <Field label="Pickup code">
                <input
                  name="code"
                  required
                  inputMode="numeric"
                  pattern="[0-9]{6}"
                  maxLength={6}
                />
              </Field>
              <Submit loading={loading}>Confirm handover</Submit>
            </form>
          )}
          {modal.type === "need" && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                action(
                  () =>
                    api("/needs", {
                      method: "POST",
                      body: Object.fromEntries(new FormData(e.currentTarget)),
                    }),
                  "Your need is on the board",
                );
              }}
            >
              <Field label="What do you need?">
                <input name="title" required maxLength={100} />
              </Field>
              <Field label="Category">
                <select name="category">
                  <CategoryOptions />
                </select>
              </Field>
              <Field label="Details">
                <textarea
                  name="description"
                  required
                  maxLength={1000}
                  placeholder="When do you need it? What will you use it for?"
                />
              </Field>
              <Submit loading={loading}>Post need</Submit>
            </form>
          )}
          {modal.type === "offer" && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                action(
                  () =>
                    api("/needs/" + modal.need._id + "/offers", {
                      method: "POST",
                      body: Object.fromEntries(new FormData(e.currentTarget)),
                    }),
                  "Offer added. The student can now request your item.",
                );
              }}
            >
              <p>
                Offer one of your available listings for “{modal.need.title}”.
              </p>
              {offerItems.length > 0 ? (
                <>
                  <Field label="Your available item">
                    <select key={modal.selected || "choose"} name="itemId" required defaultValue={modal.selected || ""}>
                      <option value="" disabled>Choose an item</option>
                      {offerItems.map(item => (
                        <option value={item._id} key={item._id}>{item.title} · {listingLabel(item)}</option>
                      ))}
                    </select>
                  </Field>
                  <Submit loading={loading}>Send offer</Submit>
                </>
              ) : (
                <p>You have no available listings left to offer for this need. Add your item and photo to continue.</p>
              )}
              <button type="button" disabled={loading} className={offerItems.length ? "secondary" : "primary"}
                onClick={() => setModal({ type: "item", need: modal.need })}>
                <Plus size={16} /> List a new item
              </button>
            </form>
          )}
          {modal.type === "review" && user?.role === "admin" && (
            <ReviewForm report={modal.report} listing={items.find(i => i._id === modal.report.item?._id)}
              loading={loading} submit={body => action(() => api("/admin/reports/" + modal.report._id,
                {method: "PATCH", body}), "Decision recorded")}/>
          )}
          {modal.type === "report" && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                action(
                  () =>
                    api("/reports", {
                      method: "POST",
                      body: {
                        item: modal.item._id,
                        reason: new FormData(e.currentTarget).get("reason"),
                      },
                    }),
                  "Report submitted for review",
                );
              }}
            >
              <Field label="What is wrong with this listing?">
                <textarea name="reason" required maxLength={1000} />
              </Field>
              <Submit loading={loading}>Submit report</Submit>
            </form>
          )}
          {modal.type === "delete" && (
            <>
              <p>
                Remove “{modal.item.title}” from the catalog? Its transaction
                history will be kept. Active loans must be completed first.
              </p>
              <button
                className="danger"
                disabled={loading}
                onClick={() =>
                  action(
                    () => api("/items/" + modal.item._id, { method: "DELETE" }),
                    "Listing removed",
                  )
                }
              >
                Remove listing
              </button>
            </>
          )}
        </Modal>
      )}
      {!ready && <div className="loading-line" />}
    </div>
  );
}
function PageTitle({ eyebrow, title, text, action }) {
  return (
    <div className="page-title">
      <div>
        <div className="eyebrow dark">{eyebrow}</div>
        <h1>{title}</h1>
        <p className="muted">{text}</p>
      </div>
      {action}
    </div>
  );
}
function Empty({ title, text, action }) {
  return (
    <div className="empty">
      <Leaf size={32} />
      <h3>{title}</h3>
      <p>{text}</p>
      {action}
    </div>
  );
}
function Field({ label, children }) {
  return (
    <label className="field">
      <span>{label}</span>
      {children}
    </label>
  );
}
function Submit({ loading, children }) {
  return (
    <button className="primary full" disabled={loading} type="submit">
      {loading ? "Please wait…" : children}
      <ArrowRight size={17} />
    </button>
  );
}
function Modal({ title, children, close }) {
  const ref = React.useRef();
  const closeRef = React.useRef(close);
  closeRef.current = close;
  useEffect(() => {
    const before = document.activeElement;
    const el = ref.current;
    el?.focus();
    const key = (e) => {
      if (e.key === "Escape") closeRef.current();
      if (e.key === "Tab") {
        const f = el.querySelectorAll(
          'button:not(:disabled),input,select,textarea,[tabindex="0"]',
        );
        if (!f.length) return;
        const first = f[0],
          last = f[f.length - 1];
        if (
          e.shiftKey &&
          (document.activeElement === first || document.activeElement === el)
        ) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };
    document.addEventListener("keydown", key);
    const old = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", key);
      document.body.style.overflow = old;
      before?.focus();
    };
  }, []);
  return (
    <div
      className="modal-backdrop"
      onClick={(e) => e.target === e.currentTarget && close()}
    >
      <section
        ref={ref}
        tabIndex={-1}
        className="modal"
        role="dialog"
        aria-modal="true"
        aria-label={title}
      >
        <div className="modal-head">
          <h2>{title}</h2>
          <button
            className="icon-button"
            aria-label="Close dialog"
            onClick={close}
          >
            <X />
          </button>
        </div>
        {children}
      </section>
    </div>
  );
}
function ProfileFields({ user = {} }) {
  return (
    <>
      <Field label="Full name">
        <input name="name" required maxLength={80} defaultValue={user.name} />
      </Field>
      <div className="two-col">
        <Field label="Department">
          <input
            name="department"
            list="department-options"
            required
            maxLength={80}
            defaultValue={user.department || "Information Technology"}
          />
        </Field>
        <Field label="Year">
          <select name="year" defaultValue={user.year || 3}>
            {[1, 2, 3, 4, 5, 6].map((y) => (
              <option key={y}>{y}</option>
            ))}
          </select>
        </Field>
      </div>
    </>
  );
}
function Avatar({ person }) {
  return person?.photo ? <img className="avatar student-photo" src={person.photo} alt=""/> :
    <span className="avatar">{person?.name?.[0]}</span>;
}

function ProfileForm({ user, save, loading }) {
  const [photo, setPhoto] = useState();
  const [error, setError] = useState("");
  const [reading, setReading] = useState(false);
  function choosePhoto(e) {
    const file = e.target.files[0];
    if (!file) return;
    e.target.value = "";
    if (file.size > 2 * 1024 * 1024 || !["image/jpeg","image/png","image/webp"].includes(file.type))
      return setError("Choose a JPEG, PNG or WebP up to 2 MB.");
    setError("");
    setReading(true);
    const reader = new FileReader();
    reader.onload = () => setPhoto(reader.result);
    reader.onerror = () => setError("Could not read this image.");
    reader.onloadend = () => setReading(false);
    reader.readAsDataURL(file);
  }
  return (
    <form onSubmit={e => {
      e.preventDefault();
      if (!reading) save({ ...Object.fromEntries(new FormData(e.currentTarget)), photo });
    }}>
      <div className="portrait">
        <Avatar person={{ ...user, photo: photo ?? user.photo }}/>
        <div className="photo-settings">
          <strong>Profile photo</strong>
          <small className="muted">JPG, PNG or WebP · Up to 2 MB</small>
          <div className="photo-actions">
            <label className="secondary">
              {(photo ?? user.photo) ? "Change photo" : "Upload photo"}
              <input type="file" disabled={reading || loading} accept="image/png,image/jpeg,image/webp" onChange={choosePhoto}/>
            </label>
            {(photo ?? user.photo) && <button type="button" className="secondary" disabled={reading || loading} onClick={() => {setPhoto(""); setError("");}}>Remove photo</button>}
          </div>
        </div>
      </div>
      {error && <p role="alert">{error}</p>}
      <ProfileFields user={user} />
      <Submit loading={loading || reading}>Save changes</Submit>
    </form>
  );
}
function PasswordField({ name, label, login = false }) {
  const [visible, setVisible] = useState(false);
  const id = React.useId();
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <div className="password-entry">
        <input
          id={id}
          name={name}
          type={visible ? "text" : "password"}
          autoComplete={login ? "current-password" : "new-password"}
          autoCapitalize="none"
          spellCheck={false}
          required
          minLength={login ? 1 : 8}
          maxLength={72}
        />
        <button
          type="button"
          aria-controls={id}
          aria-label={`${visible ? "Hide" : "Show"} ${name === "confirmPassword" ? "password confirmation" : label.toLowerCase()}`}
          onClick={() => setVisible((value) => !value)}
        >
          {visible ? "Hide" : "Show"}
        </button>
      </div>
    </div>
  );
}

function AuthForm({ submit, loading }) {
  const [link] = useState(
    () => new URLSearchParams(window.location.hash.slice(1)),
  );
  const [mode, setMode] = useState(
    link.has("reset")
      ? "reset-password"
      : link.has("register")
        ? "register"
        : "login",
  );
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  useEffect(() => {
    if (link.has("reset") || link.has("register"))
      window.history.replaceState(
        null,
        "",
        window.location.pathname + window.location.search,
      );
  }, [link]);
  const register = mode === "register";
  const labels = {
    login: "Sign in",
    register: "Create account",
    "forgot-password": "Forgot password?",
    "reset-password": "Save new password",
  };
  return (
    <>
      <p className="muted">
        {mode === "forgot-password"
          ? "Enter your registered email. We will send a secure link to create a new password."
          : mode === "reset-password"
            ? "Choose a new password, then sign in with it."
            : "Welcome to your campus sharing community."}
      </p>
      <div className="chips">
        {["login", "register"].map((value) => (
          <button
            type="button"
            key={value}
            className={"chip " + (mode === value ? "selected" : "")}
            onClick={() => {
              setMode(value);
              setError("");
              setSuccess("");
            }}
          >
            {labels[value]}
          </button>
        ))}
      </div>
      <h3>{labels[mode]}</h3>
      {success && (
        <p role="status" className="auth-feedback">
          {success}
        </p>
      )}
      {!success && (
        <form
          key={mode}
          onSubmit={async (e) => {
            e.preventDefault();
            const body = Object.fromEntries(new FormData(e.currentTarget));
            if (
              (register || mode === "reset-password") &&
              body.password !== body.confirmPassword
            ) {
              setError("Passwords do not match.");
              return;
            }
            delete body.confirmPassword;
            if (mode === "reset-password") body.token = link.get("reset");
            setError("");
            const result = await submit("/auth/" + mode, body);
            if (result?.error) setError(result.error);
            if (result?.message) setSuccess(result.message);
          }}
        >
          {register && <ProfileFields />}
          {mode !== "reset-password" && (
            <Field label="Email">
              <input
                name="email"
                type="email"
                autoComplete="email"
                required
                maxLength={200}
              />
            </Field>
          )}
          {["login", "register", "reset-password"].includes(mode) && (
            <PasswordField
              key={mode}
              name="password"
              login={mode === "login"}
              label={mode === "reset-password" ? "New password" : "Password"}
            />
          )}
          {(register || mode === "reset-password") && (
            <>
              <p className="small muted">
                Use 8 or more characters with uppercase, lowercase, a number
                and a symbol (maximum 72 bytes).
              </p>
              <PasswordField name="confirmPassword" label="Confirm password" />
            </>
          )}
          {error && <p role="alert">{error}</p>}
          <Submit loading={loading}>
            {mode === "forgot-password" ? "Send email link" : labels[mode]}
          </Submit>
        </form>
      )}
      <div className="chips" style={{ marginTop: 20 }}>
        {(mode === "login" || mode === "reset-password") && (
          <button
            type="button"
            className="chip"
            onClick={() => {
              setMode("forgot-password");
              setSuccess("");
              setError("");
            }}
          >
            Forgot password?
          </button>
        )}
        {mode !== "login" && (
          <button
            type="button"
            className="chip"
            onClick={() => {
              setMode("login");
              setSuccess("");
              setError("");
            }}
          >
            Back to sign in
          </button>
        )}
      </div>
    </>
  );
}
function ItemForm({ initial, department, submit, loading }) {
  const [image, setImage] = useState(initial?.image || ""),
    [error, setError] = useState(""),
    [sharingMode, setSharingMode] = useState(initial?.mode || "lend");
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        const values = Object.fromEntries(new FormData(e.currentTarget));
        submit({ ...values, image, price: sharingMode === "sell" ? Number(values.price) : null });
      }}
    >
      <Field label="Item title">
        <input
          name="title"
          required
          maxLength={100}
          defaultValue={initial?.title}
          placeholder="e.g. Casio scientific calculator"
        />
      </Field>
      <div className="two-col">
        <Field label="Category">
          <select name="category" defaultValue={initial?.category}>
            <CategoryOptions />
          </select>
        </Field>
        <Field label="Condition">
          <select name="condition" defaultValue={initial?.condition}>
            {["Like new", "Good", "Fair"].map((c) => (
              <option key={c}>{c}</option>
            ))}
          </select>
        </Field>
      </div>
      <div className="two-col">
        <Field label="Sharing type">
          <select name="mode" value={sharingMode} onChange={e => setSharingMode(e.target.value)}>
            <option value="lend">Lend — return required</option>
            <option value="sell">Sell — payment at pickup</option>
            <option value="donate">Donate — free to keep</option>
          </select>
        </Field>
        <Field label="Department">
          <input
            name="department"
            list="department-options"
            required
            maxLength={80}
            defaultValue={initial?.department || department}
          />
        </Field>
      </div>
      {sharingMode === "sell" && <Field label="Price (₹, whole rupees)"><input type="number" name="price" min="1" max="10000000" step="1" required defaultValue={initial?.price ?? ""} /></Field>}
      <Field label="Description">
        <textarea
          name="description"
          required
          maxLength={2000}
          defaultValue={initial?.description}
          placeholder="Describe the condition and a convenient campus pickup location."
        />
      </Field>
      <Field label="Photo (optional, JPG / PNG / WebP, up to 2 MB)">
        <input
          type="file"
          accept="image/jpeg,image/png,image/webp"
          onChange={(e) => {
            const f = e.target.files[0];
            if (!f) return;
            if (f.size > 2 * 1024 * 1024) {
              setError("Please choose an image under 2 MB");
              e.target.value = "";
              return;
            }
            setError("");
            const reader = new FileReader();
            reader.onload = () => setImage(reader.result);
            reader.readAsDataURL(f);
          }}
        />
      </Field>
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      {image && (
        <div className="upload-preview">
          <img src={image} alt="Your listing preview" />
          <button
            type="button"
            className="text-button"
            onClick={() => setImage("")}
          >
            Remove photo
          </button>
        </div>
      )}
      <Submit loading={loading}>
        {initial ? "Save changes" : "Publish listing"}
      </Submit>
    </form>
  );
}
createRoot(document.getElementById("root")).render(<App />);

function Conversation({ request, user }) {
  const [rows, setRows] = useState([]);
  const [more, setMore] = useState(false);
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const [pages, setPages] = useState(1);
  const [retry, setRetry] = useState(0);
  const [error, setError] = useState("");
  const [sendError, setSendError] = useState("");
  const attempt = React.useRef(null);
  const log = React.useRef(null);
  const path = "/requests/" + request._id + "/messages";
  const partner = request.isOwner ? request.borrower : request.owner;
  const writable = ["pending", "approved", "borrowed", "return-requested"].includes(request.status);
  useEffect(() => {
    let cancelled = false;
    async function load() {
      let result = await api(path);
      let entries = result.messages;
      for (let i = 1; !cancelled && result.more && i < pages; i++) {
        result = await api(path + "?before=" + entries[0]._id);
        entries = [...result.messages, ...entries];
      }
      if (cancelled) return;
      setError("");
      setMore(result.more);
      setRows(entries);
    }
    load().catch(e => { if (!cancelled) setError(e.message); });
    return () => { cancelled = true; };
  }, [request, pages, retry]);
  React.useLayoutEffect(() => {
    const box = log.current;
    box.scrollTop = box.scrollHeight;
  }, [rows.at(-1)?._id]);
  async function send(e) {
    e.preventDefault();
    if (sending || !draft.trim()) return;
    setSending(true);
    setSendError("");
    try {
      if (attempt.current?.text !== draft.trim())
        attempt.current = { text: draft.trim(), clientId: crypto.randomUUID() };
      await api(path, { method: "POST", body: attempt.current });
      attempt.current = null;
      setDraft("");
      setRetry(v => v + 1);
    } catch (e) {
      setSendError(e.message);
    } finally {
      setSending(false);
    }
  }
  return <>
    <h3>{partner.name} · {request.title}</h3>
    <p className="small muted">Agree on a public meeting spot. Only share your pickup code in person.</p>
    {error && <p role="alert">{error} <button className="secondary" onClick={() => setRetry(v => v + 1)}>Retry</button></p>}
    {more && <button className="secondary" onClick={() => setPages(v => v + 1)}>Show earlier messages</button>}
    <div className="conversation" role="log" ref={log} aria-label="Messages" tabIndex={0}>
      {request.message && <p className="small muted">Original request · {request.message}</p>}
      {rows.map(m => <div key={m._id} className={m.sender === user._id ? "bubble outgoing" : "bubble"}>
        <small>{m.sender === user._id ? "You" : partner.name} · {new Date(m.createdAt).toLocaleString("en-IN", {day:"numeric",month:"short",hour:"numeric",minute:"2-digit"})}</small>
        {m.text}
      </div>)}
    </div>
    {writable ? <form className="composer" onSubmit={send}>
      <input aria-label="Message" placeholder="Write a message…" value={draft} maxLength={1000} readOnly={sending} onChange={e => setDraft(e.target.value)}/>
      <button className="primary" disabled={sending || !draft.trim()}>{sending ? "Sending…" : "Send"}</button>
    </form> : <p>This exchange has ended. Chat is read-only.</p>}
    {sendError && <p role="alert">{sendError}</p>}
  </>;
}

function ReviewForm({ report, listing, loading, submit }) {
  const [decision, setDecision] = useState("");
  return <form className="review-card" onSubmit={e => {
    e.preventDefault();
    if (decision && !loading) submit({action: decision, note: e.currentTarget.elements.note.value});
  }}>
    <h3>{report.item?.title || "Unavailable listing"}</h3>
    {listing ? <>
      {listing.image && <img className="review-photo" src={listing.image} alt={listing.title}/>}
      <p>{listing.owner?.name} · {listing.condition} · {listingLabel(listing)}</p>
      <p className="prewrap">{listing.description}</p>
    </> : <p>This listing is no longer public.</p>}
    <p className="message prewrap">Reported concern · {report.reason}</p>
    <label className="field"><span>Decision</span>
      <select required value={decision} onChange={e => setDecision(e.target.value)}>
        <option value="">Choose an action</option>
        <option value="dismiss">Dismiss report</option>
        <option value="remove">{listing ? "Remove listing" : "Close as removed"}</option>
      </select>
    </label>
    <label className="field"><span>Internal note (optional)</span><textarea name="note" maxLength={400}/></label>
    {decision === "remove" && <p role="alert">This hides the listing, closes related reports and rejects pending requests. Active loans can still be returned.</p>}
    <button disabled={!decision || loading} className={decision === "remove" ? "danger full" : "primary full"}>
      {loading ? "Saving…" : decision === "remove" ? "Confirm removal" : "Confirm decision"}
    </button>
  </form>;
}
