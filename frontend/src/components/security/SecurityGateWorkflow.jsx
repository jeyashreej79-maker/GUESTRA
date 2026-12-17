import { useCallback, useEffect, useState } from "react";
import {
  downloadQrPassPdf,
  generateQrPass,
  listQrPasses,
  listVisits,
  scanSecurityQr,
  securityCheckIn,
  securityCheckOut,
} from "../../services/adminService";
import { Button, Card } from "../common";
import { StatusBadge } from "../admin/StatusBadge";
import { CheckInConfirmation } from "./CheckInConfirmation";
import { CheckOutConfirmation } from "./CheckOutConfirmation";
import { QRPassDisplay } from "./QRPassDisplay";
import { QRScanner } from "./QRScanner";
import { ScanResult } from "./ScanResult";

export function SecurityGateWorkflow({ canGenerateAndDownload = false }) {
  const [scannedToken, setScannedToken] = useState("");
  const [scanResult, setScanResult] = useState(null);
  const [stage, setStage] = useState("scan"); // "scan" | "result" | "checkin" | "checkout"
  const [checkedInResult, setCheckedInResult] = useState(null);
  const [checkedOutTarget, setCheckedOutTarget] = useState(null);
  const [checkedOutResult, setCheckedOutResult] = useState(null);

  const [passes, setPasses] = useState([]);
  const [checkedInVisits, setCheckedInVisits] = useState([]);
  const [selectedPass, setSelectedPass] = useState(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isBusy, setIsBusy] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");

  const loadGateData = useCallback(async () => {
    setIsLoading(true);
    try {
      const [passList, visitsData] = await Promise.all([
        listQrPasses(),
        listVisits({ status: "CHECKED_IN" }),
      ]);
      const normalizedPasses = Array.isArray(passList) ? passList : [];
      setPasses(normalizedPasses);
      setCheckedInVisits(visitsData?.results || []);
      if (!selectedPass && normalizedPasses.length > 0) {
        setSelectedPass(normalizedPasses[0]);
      }
    } catch (err) {
      setErrorMessage(err?.response?.data?.detail || "Failed to load gate pass records.");
    } finally {
      setIsLoading(false);
    }
  }, [selectedPass]);

  useEffect(() => {
    loadGateData();
  }, [loadGateData]);

  const handleScanToken = async (token) => {
    setScannedToken(token);
    setErrorMessage("");
    setCheckedInResult(null);
    setCheckedOutResult(null);
    setIsBusy(true);
    try {
      const res = await scanSecurityQr(token);
      setScanResult(res);
      setStage("result");
    } catch (err) {
      const payload = err?.response?.data;
      if (payload && typeof payload === "object" && "valid" in payload) {
        setScanResult(payload);
      } else {
        setScanResult({
          valid: false,
          reason: "scan_error",
          detail: payload?.detail || "QR pass validation failed.",
          qr_pass: null,
        });
      }
      setStage("result");
    } finally {
      setIsBusy(false);
    }
  };

  const handleConfirmCheckIn = async ({ token, visitId }) => {
    setIsBusy(true);
    setErrorMessage("");
    try {
      const res = await securityCheckIn({ token, visitId });
      setCheckedInResult(res);
      await loadGateData();
    } catch (err) {
      setErrorMessage(err?.response?.data?.detail || "Check-in failed.");
    } finally {
      setIsBusy(false);
    }
  };

  const handleConfirmCheckOut = async ({ visitId, followUpNotes }) => {
    setIsBusy(true);
    setErrorMessage("");
    try {
      const res = await securityCheckOut({ visitId, followUpNotes });
      setCheckedOutResult(res);
      await loadGateData();
    } catch (err) {
      setErrorMessage(err?.response?.data?.detail || "Check-out failed.");
    } finally {
      setIsBusy(false);
    }
  };

  const handleGenerateForPass = async () => {
    if (!selectedPass?.visit) return;
    setIsBusy(true);
    setErrorMessage("");
    try {
      const generated = await generateQrPass(selectedPass.visit);
      setSelectedPass(generated);
      await loadGateData();
    } catch (err) {
      setErrorMessage(err?.response?.data?.detail || "Could not generate QR pass.");
    } finally {
      setIsBusy(false);
    }
  };

  const handleDownloadForPass = async () => {
    if (!selectedPass?.visit) return;
    setErrorMessage("");
    try {
      await downloadQrPassPdf(selectedPass.visit);
    } catch (err) {
      setErrorMessage(err?.response?.data?.detail || "Could not download QR pass PDF.");
    }
  };

  const resetToScan = () => {
    setScanResult(null);
    setCheckedInResult(null);
    setCheckedOutTarget(null);
    setCheckedOutResult(null);
    setErrorMessage("");
    setStage("scan");
  };

  return (
    <div className="space-y-6">
      {errorMessage && stage === "scan" && (
        <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800">
          {errorMessage}
        </div>
      )}

      {stage === "scan" && <QRScanner isScanning={isBusy} onScanToken={handleScanToken} />}

      {stage === "result" && (
        <ScanResult
          result={scanResult}
          onProceedToCheckIn={() => {
            setErrorMessage("");
            setStage("checkin");
          }}
          onReset={resetToScan}
        />
      )}

      {stage === "checkin" && (
        <CheckInConfirmation
          scanResult={scanResult}
          scannedToken={scannedToken}
          checkedInResult={checkedInResult}
          isSubmitting={isBusy}
          errorMessage={errorMessage}
          onConfirmCheckIn={handleConfirmCheckIn}
          onProceedToCheckOut={(res) => {
            setCheckedOutTarget(res);
            setCheckedOutResult(null);
            setErrorMessage("");
            setStage("checkout");
          }}
          onCancel={resetToScan}
        />
      )}

      {stage === "checkout" && (
        <CheckOutConfirmation
          visitSummary={checkedOutTarget}
          checkedOutResult={checkedOutResult}
          isSubmitting={isBusy}
          errorMessage={errorMessage}
          onConfirmCheckOut={handleConfirmCheckOut}
          onDone={resetToScan}
        />
      )}

      <div className="grid gap-6 lg:grid-cols-12">
        <div className="lg:col-span-6">
          <Card title="Currently Checked-In Visitors (Check-Out)">
            {isLoading ? (
              <p className="text-xs text-slate-500">Loading active visits...</p>
            ) : checkedInVisits.length === 0 ? (
              <p className="text-xs text-slate-500">No visitors are currently checked in.</p>
            ) : (
              <ul className="divide-y divide-slate-100 text-xs">
                {checkedInVisits.map((visit) => (
                  <li key={visit.id} className="flex items-center justify-between gap-2 py-2.5">
                    <div>
                      <p className="font-semibold text-slate-900">{visit.visitor?.full_name}</p>
                      <p className="text-slate-600">Host: {visit.visitor?.host_name}</p>
                    </div>
                    <Button
                      variant="secondary"
                      className="px-3 py-1 text-xs"
                      onClick={() => {
                        setCheckedOutTarget(visit);
                        setCheckedOutResult(null);
                        setErrorMessage("");
                        setStage("checkout");
                      }}
                    >
                      Check Out
                    </Button>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>

        <div className="lg:col-span-6">
          {selectedPass ? (
            <QRPassDisplay
              qrPass={selectedPass}
              canGenerate={canGenerateAndDownload && selectedPass.visit_status === "APPROVED"}
              canDownload={canGenerateAndDownload}
              isGenerating={isBusy}
              onGenerate={handleGenerateForPass}
              onDownload={handleDownloadForPass}
            />
          ) : (
            <Card title="QR Visitor Pass">
              <p className="text-xs text-slate-500">
                {passes.length === 0 ? "No QR passes issued yet." : "Select a pass below."}
              </p>
            </Card>
          )}
        </div>
      </div>

      {passes.length > 0 && (
        <Card title="Recent QR Passes">
          <div className="flex flex-wrap gap-2">
            {passes.slice(0, 8).map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => setSelectedPass(p)}
                className={`flex items-center gap-2 rounded-xl border px-3 py-2 text-xs transition ${
                  selectedPass?.id === p.id
                    ? "border-slate-900 bg-slate-900 text-white"
                    : "border-slate-200 bg-white text-slate-800 hover:bg-slate-50"
                }`}
              >
                <span className="font-semibold">{p.visitor_name}</span>
                <StatusBadge status={p.is_used ? "USED" : p.is_expired ? "EXPIRED" : "ACTIVE"} />
              </button>
            ))}
          </div>
        </Card>
      )}
    </div>
  );
}
