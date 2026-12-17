import { Link, Outlet, useLocation, useNavigate } from "react-router-dom";
import { useAppContext } from "../context/AppContext";

export function MainLayout() {
  const { user, isAuthenticated, logout } = useAppContext() || {};
  const location = useLocation();
  const navigate = useNavigate();

  const isCameraHome = location.pathname === "/";
  const isKioskRoute = location.pathname.startsWith("/kiosk");
  const isPdfRoute = location.pathname.startsWith("/pdf-registration");
  const isPrivacyRoute = location.pathname.startsWith("/privacy");
  const isAdminLoginRoute = location.pathname === "/admin/login";
  const isHistoryView =
    location.pathname === "/admin" &&
    new URLSearchParams(location.search).get("tab") === "dashboard";
  const isAdminDashboard =
    location.pathname === "/admin" && !isHistoryView;

  const handleLogout = async () => {
    if (logout) {
      await logout();
    }
    navigate("/admin/login");
  };

  const navLinkClass = (active) =>
    `whitespace-nowrap rounded-lg px-2.5 py-1.5 transition ${
      active
        ? "bg-white text-slate-900 font-semibold"
        : "text-slate-200 hover:bg-white/10 hover:text-white"
    }`;

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <header className="border-b border-slate-800 bg-slate-900 text-white shadow-sm">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <div className="flex items-center gap-2.5">
            <Link to="/" className="text-base font-bold tracking-tight text-white sm:text-lg">
              GUESTRA
            </Link>
            <span className="hidden rounded-full bg-white/10 px-2.5 py-0.5 text-[11px] font-medium uppercase tracking-wider text-blue-100 sm:inline-flex">
              iGrid Laboratory
            </span>
          </div>

          <nav
            aria-label="Primary Navigation"
            className="flex flex-wrap items-center gap-1.5 text-xs font-medium"
          >
            <Link to="/" className={navLinkClass(isCameraHome)}>
              Smart Camera
            </Link>
            <Link to="/pdf-registration" className={navLinkClass(isPdfRoute || isKioskRoute)}>
              Guest Registration
            </Link>
            <Link to="/admin?tab=dashboard" className={navLinkClass(isHistoryView)}>
              Visitor History
            </Link>
            {isAuthenticated && (
              <Link to="/admin" className={navLinkClass(isAdminDashboard)}>
                Admin Dashboard
              </Link>
            )}
            <Link to="/privacy" className={navLinkClass(isPrivacyRoute)}>
              Settings
            </Link>
            {!isAuthenticated ? (
              <Link to="/admin/login" className={navLinkClass(isAdminLoginRoute)}>
                Staff Login
              </Link>
            ) : (
              user && (
                <button
                  type="button"
                  onClick={handleLogout}
                  className="whitespace-nowrap rounded-lg border border-white/25 px-2.5 py-1.5 text-slate-100 transition hover:bg-white/10"
                >
                  Sign Out
                </button>
              )
            )}
          </nav>
        </div>
      </header>

      <main
        className={
          isCameraHome
            ? "mx-auto max-w-6xl px-4 py-6 sm:px-6"
            : "mx-auto max-w-6xl px-4 py-8 sm:px-6"
        }
      >
        <Outlet />
      </main>
    </div>
  );
}
