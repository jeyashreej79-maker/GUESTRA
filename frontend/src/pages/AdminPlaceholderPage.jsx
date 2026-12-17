import { Link } from "react-router-dom";
import { Button, Card } from "../components/common";

export function AdminPlaceholderPage() {
  return (
    <Card title="Admin Portal">
      <p className="mb-6 text-sm text-slate-600">
        Admin authentication, approvals, QR verification, and reports will be implemented in upcoming phases.
      </p>
      <Link to="/">
        <Button variant="secondary">Back to Kiosk Root</Button>
      </Link>
    </Card>
  );
}
