import { useEffect, useMemo, useState } from "react";
import { Navigate, useSearchParams } from "react-router-dom";
import {
  AdminApprovalWorkflow,
  ApprovalsPanel,
  AuditLogsPanel,
  DataRequestsPanel,
  QrVerificationPanel,
  ReportsPanel,
  StaffDashboard,
} from "../components/admin";
import { SecurityGateWorkflow } from "../components/security";
import { Card } from "../components/common";
import { PdfGuestRegistrationPage } from "../components/pdf";
import { useAppContext } from "../context/AppContext";

export function AdminPortalPage() {
  const { user, isAuthenticated, isAuthLoading, hasCapability } = useAppContext();

  const canApprove = hasCapability("approve_visitors");
  const canCheckInOut = hasCapability("checkin_checkout_visitors");
  const canScanQr = hasCapability("scan_qr_codes");
  const canViewReports =
    hasCapability("view_reports") ||
    hasCapability("view_permitted_reports") ||
    hasCapability("view_compliance_records");
  const canViewAuditLogs = hasCapability("view_audit_logs");

  const isSecurityOnly = user?.role === "SECURITY_STAFF";
  const isAuditor = user?.role === "AUDITOR";
  const isAdmin = user?.role === "ADMIN";

  const tabs = useMemo(() => {
    const list = [
      {
        id: "approvals",
        label: isSecurityOnly ? "Approved Visits & Check-In" : "Approvals & Visits",
      },
      {
        id: "dashboard",
        label: "Staff Dashboard",
      },
    ];
    if (isAdmin) {
      list.push({ id: "pdf_onboarding", label: "AI PDF Onboarding" });
      list.push({ id: "admin_workflow", label: "Admin Workflow" });
    }
    if (canScanQr) {
      list.push({ id: "qr", label: "QR Verification" });
      list.push({ id: "gate", label: "Gate Scanner" });
    }
    if (canViewReports) {
      list.push({ id: "reports", label: "Reports & Exports" });
      list.push({ id: "privacy", label: "Privacy & Data Requests" });
    }
    if (canViewAuditLogs) {
      list.push({ id: "audit", label: "Audit Logs" });
    }
    return list;
  }, [isSecurityOnly, canScanQr, canViewReports, canViewAuditLogs]);

  const [searchParams, setSearchParams] = useSearchParams();
  const requestedTab = searchParams.get("tab") || "";
  const [activeTab, setActiveTab] = useState(requestedTab || "approvals");

  useEffect(() => {
    if (requestedTab && tabs.some((t) => t.id === requestedTab)) {
      setActiveTab(requestedTab);
    }
  }, [requestedTab, tabs]);

  useEffect(() => {
    if (!tabs.some((t) => t.id === activeTab)) {
      setActiveTab(tabs[0]?.id || "approvals");
    }
  }, [tabs, activeTab]);

  if (isAuthLoading) {
    return (
      <Card>
        <p className="text-sm text-slate-500">Loading staff portal...</p>
      </Card>
    );
  }

  if (!isAuthenticated) {
    return <Navigate to="/admin/login" replace />;
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            GUESTRA Staff Portal
          </h1>
          <p className="text-sm text-slate-600">
            Signed in as <span className="font-semibold text-slate-900">{user.username}</span>{" "}
            ({user.role.replaceAll("_", " ")})
          </p>
        </div>

        <nav aria-label="Admin Portal Sections" className="flex flex-wrap gap-2">
          {tabs.map((tab) => {
            const isActive = tab.id === activeTab;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  setActiveTab(tab.id);
                  if (tab.id === "dashboard") {
                    setSearchParams({ tab: "dashboard" });
                  } else if (searchParams.has("tab")) {
                    setSearchParams({});
                  }
                }}
                className={`rounded-xl px-4 py-2 text-sm font-medium transition ${
                  isActive
                    ? "bg-slate-900 text-white"
                    : "border border-slate-200 bg-white text-slate-700 hover:bg-slate-100"
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </nav>
      </div>

      {activeTab === "approvals" && (
        <ApprovalsPanel
          canApprove={canApprove}
          canCheckInOut={canCheckInOut}
          isSecurityOnly={isSecurityOnly}
          isAuditor={isAuditor}
        />
      )}

      {activeTab === "dashboard" && <StaffDashboard />}

      {activeTab === "admin_workflow" && isAdmin && (
        <AdminApprovalWorkflow onNavigateTab={setActiveTab} />
      )}

      {activeTab === "pdf_onboarding" && isAdmin && (
        <PdfGuestRegistrationPage />
      )}

      {activeTab === "qr" && canScanQr && <QrVerificationPanel />}

      {activeTab === "gate" && canScanQr && (
        <SecurityGateWorkflow canGenerateAndDownload={isAdmin} />
      )}

      {activeTab === "reports" && canViewReports && (
        <ReportsPanel canViewAuditActivity={canViewAuditLogs} />
      )}

      {activeTab === "privacy" && canViewReports && (
        <DataRequestsPanel canResolve={canApprove} isAuditor={isAuditor} />
      )}

      {activeTab === "audit" && canViewAuditLogs && <AuditLogsPanel />}
    </div>
  );
}
