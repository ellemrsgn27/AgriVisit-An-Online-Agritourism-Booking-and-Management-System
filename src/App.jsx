import { Routes, Route, Navigate, useLocation, useNavigate } from 'react-router-dom';
import HomePage from './pages/HomePage.jsx';
import StoryPage from './pages/StoryPage.jsx';
import DiscoveryPage from './pages/DiscoveryPage.jsx';
import ExperiencesPage from './pages/ExperiencesPage.jsx';
import LoginPage from './pages/LoginPage.jsx';
import ResetPasswordPage from './pages/ResetPasswordPage.jsx';
import TouristRegisterPage from './pages/TouristRegisterPage.jsx';
import OwnerRegisterPage from './pages/OwnerRegisterPage.jsx';
import PendingApprovalPage from './pages/PendingApprovalPage.jsx';
import OwnerOverviewPage from './pages/owner/OwnerOverviewPage.jsx';
import OwnerFarmProfilePage from './pages/owner/OwnerFarmProfilePage.jsx';
import OwnerExperiencesPage from './pages/owner/OwnerExperiencesPage.jsx';
import OwnerBookingsPage from './pages/owner/OwnerBookingsPage.jsx';
import OwnerQrCheckinPage from './pages/owner/OwnerQrCheckinPage.jsx';
import OwnerReviewsPage from './pages/owner/OwnerReviewsPage.jsx';
import OwnerRevenuePage from './pages/owner/OwnerRevenuePage.jsx';
import AdminSignInPage from './pages/admin/AdminSignInPage.jsx';
import AdminOverviewPage from './pages/admin/AdminOverviewPage.jsx';
import AdminApprovalsPage from './pages/admin/AdminApprovalsPage.jsx';
import AdminUsersPage from './pages/admin/AdminUsersPage.jsx';
import AdminCategoriesPage from './pages/admin/AdminCategoriesPage.jsx';
import AdminModerationPage from './pages/admin/AdminModerationPage.jsx';
import AdminReportsPage from './pages/admin/AdminReportsPage.jsx';
import AdminSettingsPage from './pages/admin/AdminSettingsPage.jsx';
import FarmPage from './pages/FarmPage.jsx';
import CheckoutPage from './pages/CheckoutPage.jsx';
import BookingsPage from './pages/BookingsPage.jsx';
import LegalPage from './pages/LegalPage.jsx';
import ErrorBoundary from './components/ErrorBoundary.jsx';
import ProtectedRoute from './components/ProtectedRoute.jsx';

const TouristOnly = ({ children }) => (
  <ProtectedRoute allowedRoles={['tourist']} redirectTo="/login">
    {children}
  </ProtectedRoute>
);

const OwnerOnly = ({ children }) => (
  <ProtectedRoute allowedRoles={['owner']} redirectTo="/login">
    {children}
  </ProtectedRoute>
);

const AdminOnly = ({ children }) => (
  <ProtectedRoute allowedRoles={['admin']} redirectTo="/admin/sign-in">
    {children}
  </ProtectedRoute>
);

function RedirectToExplore() {
  const { search } = useLocation();
  return <Navigate to={`/${search || ''}`} replace />;
}

export default function App() {
  const location = useLocation();
  const navigate = useNavigate();

  return (
    <ErrorBoundary
      resetKey={`${location.pathname}${location.search}`}
      onGoHome={() => navigate('/', { replace: true })}
    >
      <Routes>
        <Route path="/" element={<DiscoveryPage />} />
        <Route path="/about" element={<HomePage />} />
        <Route path="/terms" element={<LegalPage section="terms" />} />
        <Route path="/privacy" element={<LegalPage section="privacy" />} />
        <Route path="/discovery" element={<RedirectToExplore />} />
        <Route path="/explore" element={<RedirectToExplore />} />
        <Route path="/farms" element={<RedirectToExplore />} />
        <Route path="/story" element={<StoryPage />} />
        <Route path="/experiences" element={<ExperiencesPage />} />
        <Route path="/farm" element={<FarmPage />} />
        <Route path="/farm/:farmId" element={<FarmPage />} />
        <Route path="/checkout" element={<TouristOnly><CheckoutPage /></TouristOnly>} />
        <Route path="/bookings" element={<TouristOnly><BookingsPage /></TouristOnly>} />
        <Route path="/login" element={<LoginPage />} />
        <Route path="/reset-password" element={<ResetPasswordPage />} />
        <Route path="/register/tourist" element={<TouristRegisterPage />} />
        <Route path="/register/owner" element={<OwnerRegisterPage />} />
        <Route path="/owner/register" element={<Navigate to="/register/owner" replace />} />
        <Route path="/pending" element={<PendingApprovalPage />} />
        <Route path="/owner" element={<OwnerOnly><Navigate to="/owner/overview" replace /></OwnerOnly>} />
        <Route path="/owner/overview" element={<OwnerOnly><OwnerOverviewPage /></OwnerOnly>} />
        <Route path="/owner/farm-profile" element={<OwnerOnly><OwnerFarmProfilePage /></OwnerOnly>} />
        <Route path="/owner/experiences" element={<OwnerOnly><OwnerExperiencesPage /></OwnerOnly>} />
        <Route path="/owner/bookings" element={<OwnerOnly><OwnerBookingsPage /></OwnerOnly>} />
        <Route path="/owner/checkin" element={<OwnerOnly><OwnerQrCheckinPage /></OwnerOnly>} />
        <Route path="/owner/qr-checkin" element={<OwnerOnly><OwnerQrCheckinPage /></OwnerOnly>} />
        <Route path="/owner/reviews" element={<OwnerOnly><OwnerReviewsPage /></OwnerOnly>} />
        <Route path="/owner/revenue" element={<OwnerOnly><OwnerRevenuePage /></OwnerOnly>} />
        <Route path="/admin" element={<AdminOnly><Navigate to="/admin/overview" replace /></AdminOnly>} />
        <Route path="/admin/sign-in" element={<AdminSignInPage />} />
        <Route path="/admin/overview" element={<AdminOnly><AdminOverviewPage /></AdminOnly>} />
        <Route path="/admin/approvals" element={<AdminOnly><AdminApprovalsPage /></AdminOnly>} />
        <Route path="/admin/users" element={<AdminOnly><AdminUsersPage /></AdminOnly>} />
        <Route path="/admin/categories" element={<AdminOnly><AdminCategoriesPage /></AdminOnly>} />
        <Route path="/admin/moderation" element={<AdminOnly><AdminModerationPage /></AdminOnly>} />
        <Route path="/admin/reports" element={<AdminOnly><AdminReportsPage /></AdminOnly>} />
        <Route path="/admin/settings" element={<AdminOnly><AdminSettingsPage /></AdminOnly>} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </ErrorBoundary>
  );
}
