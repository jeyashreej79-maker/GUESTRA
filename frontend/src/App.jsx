import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import { GuestKiosk } from "./components/kiosk";
import { AppProvider } from "./context/AppContext";
import { MainLayout } from "./layouts/MainLayout";
import { AdminLoginPage } from "./pages/AdminLoginPage";
import { AdminPortalPage } from "./pages/AdminPortalPage";
import { HomePage } from "./pages/HomePage";
import { PdfRegistrationPage } from "./pages/PdfRegistrationPage";
import { PrivacyPortalPage } from "./pages/PrivacyPortalPage";

export default function App() {
  return (
    <AppProvider>
      <BrowserRouter>
        <Routes>
          <Route element={<MainLayout />}>
            <Route path="/" element={<HomePage />} />
            <Route path="/kiosk" element={<GuestKiosk />} />
            <Route path="/pdf-registration" element={<PdfRegistrationPage />} />
            <Route path="/privacy" element={<PrivacyPortalPage />} />
            <Route path="/admin/login" element={<AdminLoginPage />} />
            <Route path="/admin" element={<AdminPortalPage />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Route>
        </Routes>
      </BrowserRouter>
    </AppProvider>
  );
}
