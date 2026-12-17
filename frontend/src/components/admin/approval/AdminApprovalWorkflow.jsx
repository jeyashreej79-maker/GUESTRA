import { useCallback, useEffect, useState } from "react";
import {
  approveAdminVisitor,
  getAdminVisitorDetail,
  listApprovalHistory,
  listPendingAdminVisitors,
  rejectAdminVisitor,
} from "../../../services/adminService";
import { Button } from "../../common";
import { AdminDashboardScreen } from "./AdminDashboardScreen";
import { ApprovalHistoryScreen } from "./ApprovalHistoryScreen";
import { ApproveVisitorScreen } from "./ApproveVisitorScreen";
import { PendingVisitorListScreen } from "./PendingVisitorListScreen";
import { RejectVisitorScreen } from "./RejectVisitorScreen";
import { VisitorDetailScreen } from "./VisitorDetailScreen";

const SUB_SCREENS = {
  DASHBOARD: "dashboard",
  PENDING: "pending",
  DETAIL: "detail",
  APPROVE: "approve",
  REJECT: "reject",
  HISTORY: "history",
};

export function AdminApprovalWorkflow({ onNavigateTab }) {
  const [subScreen, setSubScreen] = useState(SUB_SCREENS.DASHBOARD);
  const [pendingItems, setPendingItems] = useState([]);
  const [historyItems, setHistoryItems] = useState([]);
  const [pendingSearch, setPendingSearch] = useState("");
  const [historyStatus, setHistoryStatus] = useState("");

  const [selectedDetail, setSelectedDetail] = useState(null);
  const [approvedResult, setApprovedResult] = useState(null);
  const [rejectedResult, setRejectedResult] = useState(null);

  const [isLoadingLists, setIsLoadingLists] = useState(true);
  const [isLoadingDetail, setIsLoadingDetail] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");

  const loadPending = useCallback(async () => {
    const data = await listPendingAdminVisitors({ search: pendingSearch });
    setPendingItems(data.results || []);
  }, [pendingSearch]);

  const loadHistory = useCallback(async () => {
    const data = await listApprovalHistory({ status: historyStatus });
    setHistoryItems(data.results || []);
  }, [historyStatus]);

  const loadAll = useCallback(async () => {
    setIsLoadingLists(true);
    setErrorMessage("");
    try {
      await Promise.all([loadPending(), loadHistory()]);
    } catch (err) {
      setErrorMessage(err?.response?.data?.detail || "Failed to load admin approval data.");
    } finally {
      setIsLoadingLists(false);
    }
  }, [loadPending, loadHistory]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const openVisitorDetail = async (visitorId, visitId = "", nextScreen = SUB_SCREENS.DETAIL) => {
    setIsLoadingDetail(true);
    setErrorMessage("");
    setApprovedResult(null);
    setRejectedResult(null);
    setSubScreen(nextScreen);
    try {
      const detail = await getAdminVisitorDetail(visitorId, visitId);
      setSelectedDetail(detail);
    } catch (err) {
      setErrorMessage(err?.response?.data?.detail || "Failed to load visitor details.");
    } finally {
      setIsLoadingDetail(false);
    }
  };

  const handleConfirmApprove = async (payload) => {
    if (!selectedDetail) return;
    setIsSubmitting(true);
    setErrorMessage("");
    try {
      const result = await approveAdminVisitor(
        selectedDetail.visitor_id,
        payload,
        selectedDetail.visit_id || ""
      );
      setApprovedResult(result);
      setSelectedDetail(result);
      await loadAll();
    } catch (err) {
      const detailMsg =
        err?.response?.data?.detail ||
        Object.values(err?.response?.data || {}).flat().join(" ") ||
        "Could not approve visitor.";
      setErrorMessage(detailMsg);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleConfirmReject = async (reason) => {
    if (!selectedDetail) return;
    setIsSubmitting(true);
    setErrorMessage("");
    try {
      const result = await rejectAdminVisitor(
        selectedDetail.visitor_id,
        reason,
        selectedDetail.visit_id || ""
      );
      setRejectedResult(result);
      setSelectedDetail(result);
      await loadAll();
    } catch (err) {
      const detailMsg =
        err?.response?.data?.detail ||
        Object.values(err?.response?.data || {}).flat().join(" ") ||
        "Could not reject visitor.";
      setErrorMessage(detailMsg);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-2">
        <Button
          variant={subScreen === SUB_SCREENS.DASHBOARD ? "primary" : "secondary"}
          onClick={() => setSubScreen(SUB_SCREENS.DASHBOARD)}
        >
          Admin Dashboard
        </Button>
        <Button
          variant={subScreen === SUB_SCREENS.PENDING ? "primary" : "secondary"}
          onClick={() => setSubScreen(SUB_SCREENS.PENDING)}
        >
          Pending Visitor List ({pendingItems.length})
        </Button>
        <Button
          variant={subScreen === SUB_SCREENS.HISTORY ? "primary" : "secondary"}
          onClick={() => setSubScreen(SUB_SCREENS.HISTORY)}
        >
          Approval History ({historyItems.length})
        </Button>
      </div>

      {errorMessage && subScreen !== SUB_SCREENS.APPROVE && subScreen !== SUB_SCREENS.REJECT && (
        <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800">
          {errorMessage}
        </div>
      )}

      {subScreen === SUB_SCREENS.DASHBOARD && (
        <AdminDashboardScreen
          pendingItems={pendingItems}
          historyItems={historyItems}
          isLoading={isLoadingLists}
          onOpenPendingList={() => setSubScreen(SUB_SCREENS.PENDING)}
          onOpenHistory={() => setSubScreen(SUB_SCREENS.HISTORY)}
          onInspectVisitor={(visitorId, visitId) =>
            openVisitorDetail(visitorId, visitId, SUB_SCREENS.DETAIL)
          }
          onNavigateTab={onNavigateTab}
        />
      )}

      {subScreen === SUB_SCREENS.PENDING && (
        <PendingVisitorListScreen
          items={pendingItems}
          searchQuery={pendingSearch}
          onSearchChange={setPendingSearch}
          onRefresh={loadAll}
          isLoading={isLoadingLists}
          onInspect={(visitorId, visitId) =>
            openVisitorDetail(visitorId, visitId, SUB_SCREENS.DETAIL)
          }
          onStartApprove={(visitorId, visitId) =>
            openVisitorDetail(visitorId, visitId, SUB_SCREENS.APPROVE)
          }
          onStartReject={(visitorId, visitId) =>
            openVisitorDetail(visitorId, visitId, SUB_SCREENS.REJECT)
          }
          onBackToDashboard={() => setSubScreen(SUB_SCREENS.DASHBOARD)}
        />
      )}

      {subScreen === SUB_SCREENS.DETAIL && (
        <VisitorDetailScreen
          detail={selectedDetail}
          isLoading={isLoadingDetail}
          onBack={() => setSubScreen(SUB_SCREENS.PENDING)}
          onProceedToApprove={(detail) => {
            setSelectedDetail(detail);
            setApprovedResult(null);
            setErrorMessage("");
            setSubScreen(SUB_SCREENS.APPROVE);
          }}
          onProceedToReject={(detail) => {
            setSelectedDetail(detail);
            setRejectedResult(null);
            setErrorMessage("");
            setSubScreen(SUB_SCREENS.REJECT);
          }}
        />
      )}

      {subScreen === SUB_SCREENS.APPROVE && (
        <ApproveVisitorScreen
          detail={selectedDetail}
          isSubmitting={isSubmitting}
          errorMessage={errorMessage}
          approvedResult={approvedResult}
          onConfirmApprove={handleConfirmApprove}
          onCancel={() => setSubScreen(SUB_SCREENS.PENDING)}
        />
      )}

      {subScreen === SUB_SCREENS.REJECT && (
        <RejectVisitorScreen
          detail={selectedDetail}
          isSubmitting={isSubmitting}
          errorMessage={errorMessage}
          rejectedResult={rejectedResult}
          onConfirmReject={handleConfirmReject}
          onCancel={() => setSubScreen(SUB_SCREENS.PENDING)}
        />
      )}

      {subScreen === SUB_SCREENS.HISTORY && (
        <ApprovalHistoryScreen
          items={historyItems}
          statusFilter={historyStatus}
          onStatusFilterChange={setHistoryStatus}
          onRefresh={loadAll}
          isLoading={isLoadingLists}
          onInspect={(visitorId, visitId) =>
            openVisitorDetail(visitorId, visitId, SUB_SCREENS.DETAIL)
          }
          onBackToDashboard={() => setSubScreen(SUB_SCREENS.DASHBOARD)}
        />
      )}
    </div>
  );
}
