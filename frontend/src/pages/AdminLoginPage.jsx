import { useState } from "react";
import { Link, Navigate, useNavigate } from "react-router-dom";
import { Button, Card } from "../components/common";
import { useAppContext } from "../context/AppContext";

export function AdminLoginPage() {
  const { isAuthenticated, isAuthLoading, login } = useAppContext();
  const navigate = useNavigate();

  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");

  if (isAuthLoading) {
    return (
      <div className="mx-auto max-w-md py-12">
        <Card>
          <p className="text-sm text-slate-500">Checking session...</p>
        </Card>
      </div>
    );
  }

  if (isAuthenticated) {
    return <Navigate to="/admin" replace />;
  }

  const handleSubmit = async (e) => {
    e.preventDefault();
    setErrorMessage("");
    setIsSubmitting(true);
    try {
      await login({ username: username.trim(), password });
      navigate("/admin", { replace: true });
    } catch (err) {
      const status = err?.response?.status;
      if (status === 429) {
        setErrorMessage("Too many login attempts. Please wait a minute and try again.");
      } else {
        setErrorMessage(
          err?.response?.data?.detail || "Invalid username or password."
        );
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="mx-auto max-w-md py-8">
      <Card title="Staff & Admin Sign In">
        <p className="mb-5 text-sm text-slate-600">
          Sign in with your iGrid Laboratory staff account to review visitor approvals, verify QR passes, and access reports.
        </p>

        {errorMessage && (
          <div
            role="alert"
            className="mb-4 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2.5 text-sm text-rose-800"
          >
            {errorMessage}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label htmlFor="login-username" className="mb-1 block text-xs font-medium text-slate-700">
              Username
            </label>
            <input
              id="login-username"
              name="username"
              type="text"
              autoComplete="username"
              required
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              className="w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm focus:border-slate-900 focus:outline-none"
            />
          </div>

          <div>
            <label htmlFor="login-password" className="mb-1 block text-xs font-medium text-slate-700">
              Password
            </label>
            <input
              id="login-password"
              name="password"
              type="password"
              autoComplete="current-password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm focus:border-slate-900 focus:outline-none"
            />
          </div>

          <div className="flex items-center justify-between pt-2">
            <Link to="/" className="text-xs font-medium text-slate-600 hover:text-slate-900">
              Back to Guest Kiosk
            </Link>
            <Button type="submit" disabled={isSubmitting || !username.trim() || !password}>
              {isSubmitting ? "Signing in..." : "Sign In"}
            </Button>
          </div>
        </form>
      </Card>
    </div>
  );
}
