import { useState } from "react";
import { Button, Card } from "../common";

export function QRScanner({ isScanning = false, onScanToken }) {
  const [tokenInput, setTokenInput] = useState("");
  const [cameraNotice, setCameraNotice] = useState("");

  const handleSubmit = (e) => {
    e.preventDefault();
    const trimmed = tokenInput.trim();
    if (!trimmed) return;
    onScanToken(trimmed);
  };

  const handleDetectFromCamera = async () => {
    setCameraNotice("");
    if (typeof window === "undefined" || !("BarcodeDetector" in window) || !navigator.mediaDevices?.getUserMedia) {
      setCameraNotice(
        "Live camera QR detection is not available in this browser. Use a USB/Bluetooth scanner or paste the pass token below."
      );
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: "environment" },
      });
      stream.getTracks().forEach((track) => track.stop());
      setCameraNotice("Camera ready. Scan with hardware reader or paste token below to validate on backend.");
    } catch {
      setCameraNotice(
        "Camera permission was denied. Please scan with a hardware QR reader or paste the pass token below."
      );
    }
  };

  return (
    <Card title="QR Scanner">
      <p className="mb-4 text-xs text-slate-600">
        Scan with a gate QR reader or paste the signed pass token. All validation is performed strictly on the backend.
      </p>

      {cameraNotice && (
        <div role="status" className="mb-4 rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs text-slate-700">
          {cameraNotice}
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label htmlFor="security-qr-token" className="mb-1 block text-xs font-semibold text-slate-700">
            QR Pass Token
          </label>
          <input
            id="security-qr-token"
            type="text"
            value={tokenInput}
            onChange={(e) => setTokenInput(e.target.value)}
            placeholder="v1.<pass-id>.<nonce>.<signature>"
            className="w-full rounded-xl border border-slate-300 px-3 py-2.5 font-mono text-sm focus:border-slate-900 focus:outline-none"
          />
        </div>

        <div className="flex flex-wrap gap-3">
          <Button type="submit" disabled={isScanning || !tokenInput.trim()}>
            {isScanning ? "Validating on Backend..." : "Scan & Validate QR"}
          </Button>
          <Button type="button" variant="secondary" onClick={handleDetectFromCamera}>
            Check Camera Scanner
          </Button>
        </div>
      </form>
    </Card>
  );
}
