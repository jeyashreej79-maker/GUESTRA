import { useCallback, useEffect, useState } from "react";
import { listQrPasses, verifyQrPass } from "../../services/adminService";
import { Button, Card } from "../common";
import { StatusBadge } from "./StatusBadge";

function formatDateTime(value) {
  if (!value) return "—";
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? value : parsed.toLocaleString();
}

export function QrVerificationPanel() {
  const [tokenInput, setTokenInput] = useState("");
  const [isVerifying, setIsVerifying] = useState(false);
  const [verificationResult, setVerificationResult] = useState(null);
  const [passes, setPasses] = useState([]);
  const [isLoadingPasses, setIsLoadingPasses] = useState(true);
  const [listError, setListError] = useState("");

  const loadPasses = useCallback(async () => {
    setIsLoadingPasses(true);
    setListError("");
    try {
      const data = await listQrPasses();
      setPasses(Array.isArray(data) ? data : []);
    } catch (err) {
      setListError(err?.response?.data?.detail || "Failed to load QR pass list.");
    } finally {
      setIsLoadingPasses(false);
    }
  }, []);

  useEffect(() => {
    loadPasses();
  }, [loadPasses]);

  const runVerification = async (consumeCheckin) => {
    const trimmed = tokenInput.trim();
    if (!trimmed) return;
    setIsVerifying(true);
    setVerificationResult(null);
    try {
      const result = await verifyQrPass({ token: trimmed, consumeCheckin });
      setVerificationResult(result);
      if (consumeCheckin && result.checked_in) {
        setTokenInput("");
      }
      await loadPasses();
    } catch (err) {
      const payload = err?.response?.data;
      if (payload && typeof payload === "object" && "valid" in payload) {
        setVerificationResult(payload);
      } else {
        setVerificationResult({
          valid: false,
          reason: "request_error",
          detail: payload?.detail || "QR verification request failed.",
          checked_in: false,
          qr_pass: null,
        });
      }
    } finally {
      setIsVerifying(false);
    }
  };

  return (
    <div className="space-y-6">
      <Card title="QR Pass Verification & Gate Check-In">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            runVerification(true);
          }}
          className="space-y-4"
        >
          <div>
            <label htmlFor="qr-token-input" className="mb-1 block text-xs font-medium text-slate-600">
              Scan or paste visitor QR pass token
            </label>
            <input
              id="qr-token-input"
              type="text"
              value={tokenInput}
              onChange={(e) => setTokenInput(e.target.value)}
              placeholder="v1.<pass-id>.<nonce>.<signature>"
              className="w-full rounded-xl border border-slate-300 px-3 py-2.5 font-mono text-sm focus:border-slate-900 focus:outline-none"
            />
          </div>

          <div className="flex flex-wrap gap-3">
            <Button type="submit" disabled={isVerifying || !tokenInput.trim()}>
              {isVerifying ? "Verifying..." : "Verify & Check In Visitor"}
            </Button>
            <Button
              type="button"
              variant="secondary"
              disabled={isVerifying || !tokenInput.trim()}
              onClick={() => runVerification(false)}
            >
              Verify Only (Do Not Check In)
            </Button>
          </div>
        </form>

        {verificationResult && (
          <div
            role="status"
            className={`mt-5 rounded-xl border p-4 text-sm ${
              verificationResult.valid
                ? "border-emerald-300 bg-emerald-50 text-emerald-950"
                : "border-rose-300 bg-rose-50 text-rose-950"
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <p className="font-semibold">
                {verificationResult.valid ? "Valid QR Pass" : "Invalid / Rejected QR Pass"}
              </p>
              <span className="rounded-full bg-white/80 px-2.5 py-0.5 text-xs font-medium">
                {verificationResult.reason}
              </span>
            </div>
            <p className="mt-1">{verificationResult.detail}</p>

            {verificationResult.qr_pass && (
              <div className="mt-3 grid gap-2 rounded-lg bg-white/80 p-3 text-xs text-slate-800 sm:grid-cols-3">
                <div>
                  <span className="font-medium text-slate-500">Visitor</span>
                  <p className="font-semibold">{verificationResult.qr_pass.visitor_name}</p>
                </div>
                <div>
                  <span className="font-medium text-slate-500">Host</span>
                  <p className="font-semibold">{verificationResult.qr_pass.host_name}</p>
                </div>
                <div>
                  <span className="font-medium text-slate-500">Visit Status</span>
                  <div className="mt-0.5">
                    <StatusBadge status={verificationResult.qr_pass.visit_status} />
                  </div>
                </div>
              </div>
            )}
          </div>
        )}
      </Card>

      <Card title="Issued QR Passes">
        {listError && <p className="mb-3 text-sm text-rose-700">{listError}</p>}
        {isLoadingPasses ? (
          <p className="text-sm text-slate-500">Loading QR passes...</p>
        ) : passes.length === 0 ? (
          <p className="text-sm text-slate-500">No QR passes have been issued yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500">
                  <th className="py-2 pr-3 font-medium">Visitor</th>
                  <th className="py-2 pr-3 font-medium">Host</th>
                  <th className="py-2 pr-3 font-medium">Token</th>
                  <th className="py-2 pr-3 font-medium">Visit Status</th>
                  <th className="py-2 pr-3 font-medium">Expires</th>
                  <th className="py-2 font-medium">Pass State</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {passes.map((pass) => (
                  <tr key={pass.id}>
                    <td className="py-2.5 pr-3 font-medium text-slate-900">
                      {pass.visitor_name}
                      {pass.visitor_organization ? (
                        <span className="block font-normal text-slate-500">
                          {pass.visitor_organization}
                        </span>
                      ) : null}
                    </td>
                    <td className="py-2.5 pr-3 text-slate-700">{pass.host_name}</td>
                    <td className="py-2.5 pr-3 font-mono text-slate-600">{pass.token_preview}</td>
                    <td className="py-2.5 pr-3">
                      <StatusBadge status={pass.visit_status} />
                    </td>
                    <td className="py-2.5 pr-3 text-slate-600">
                      {formatDateTime(pass.expires_at)}
                    </td>
                    <td className="py-2.5">
                      <StatusBadge
                        status={pass.is_used ? "USED" : pass.is_expired ? "EXPIRED" : "ACTIVE"}
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
}
