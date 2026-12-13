import { Navigate, Route, Routes } from "react-router";
import HomePage from "../pages/home/HomePage";
import AppTest from "../pages/test/AppTest";
import Login from "../pages/auth/Login";
import Register from "../pages/auth/Register";
import TermsOfUse from "../pages/legal/TermsOfUse";
import PrivacyPolicy from "../pages/legal/PrivacyPolicy";
import Header from "../components/Header";
import Opportunities from "../pages/opportunities/Opportunities";
import MyWalletPage from "../pages/wallet/MyWalletPage";
import WalletDepositPage from "../pages/wallet/WalletDepositPage";
import WalletWithdrawalPage from "../pages/wallet/WalletWithdrawalPage";
import RequireAuth from "../components/RequireAuth";
import RealEstateDetail from "../pages/opportunities/real-estate/RealEstateDetail";
import BusinessDetail from "../pages/opportunities/business/BusinessDetail";
import MyOpportunitiesPage from "../pages/my-opportunities/MyOpportunitiesPage";
import MyInvestmentsPage from "../pages/investments/MyInvestmentsPage";
import CreateOpportunityPage from "../pages/my-opportunities/create/CreateOpportunityPage";
import EditOpportunityPage from "../pages/my-opportunities/edit/EditOpportunityPage";
import MySpaceLayout from "../pages/my-space/MySpaceLayout";
import MyDataPage from "../pages/my-data/MyDataPage";
import SavedOpportunitiesPage from "../pages/saved-opportunities/SavedOpportunitiesPage";
import ModerationPanelPage from "../pages/moderation/ModerationPanelPage";
import ModerationSectionPage from "../pages/moderation/ModerationSectionPage";
import PendingAcquisitionsPage from "../pages/moderation/PendingAcquisitionsPage";

import NotificationsPage from "../pages/notifications/NotificationsPage";
import NotificationList from "../pages/notifications/NotificationList";
import NotificationDetail from "../pages/notifications/NotificationDetail";

import { useAuthStore } from "../store/useAuthStore";

export default function App() {
  const account = useAuthStore((state) => state.active_account);
  return (
    <div className="flex min-h-dvh flex-col">
      <Header />
      <main className="flex flex-1 flex-col">
        <Routes>
          <Route path="/" element={<HomePage />} />
          <Route path="/test" element={<AppTest />} />
          <Route path="/login" element={account ? <Navigate to="/" replace /> : <Login />} />
          <Route path="/register" element={account ? <Navigate to="/" replace /> : <Register />} />
          <Route path="/legal/condiciones-de-uso" element={<TermsOfUse />} />
          <Route path="/legal/politica-de-privacidad" element={<PrivacyPolicy />} />
          <Route path="/opportunities" element={<Opportunities />} />
          <Route path="/opportunities/real-estate/:id" element={<RealEstateDetail />} />
          <Route path="/opportunities/equity/:id" element={<BusinessDetail />} />
          {/* «Mi espacio» (US01.10): les seccions personals comparteixen títol i barra de pestanyes. */}
          <Route element={<RequireAuth><MySpaceLayout /></RequireAuth>}>
            <Route path="/my-data" element={<MyDataPage />} />
            <Route path="/my-balance" element={<MyWalletPage />} />
            <Route path="/my-investments" element={<MyInvestmentsPage />} />
            <Route path="/saved-opportunities" element={<SavedOpportunitiesPage />} />
            {/* La llista i el detall comparteixen títol i la llista ja carregada (US05.3). */}
            <Route path="/notifications" element={<NotificationsPage />}>
              <Route index element={<NotificationList />} />
              <Route path=":id" element={<NotificationDetail />} />
            </Route>
            <Route path="/my-opportunities" element={<RequireAuth promoter><MyOpportunitiesPage /></RequireAuth>} />
            {/* L'edició (US06.2) manté la barra de «Mi espacio» amb «Mis oportunidades» seleccionada. */}
            <Route path="/my-opportunities/:id/edit" element={<RequireAuth promoter><EditOpportunityPage /></RequireAuth>} />
          </Route>
          {/* Els fluxos que pengen d'una secció queden fora de la barra: són pantalles enfocades. */}
          <Route path="/my-balance/deposit" element={<RequireAuth><WalletDepositPage /></RequireAuth>} />
          <Route path="/my-balance/withdraw" element={<RequireAuth><WalletWithdrawalPage /></RequireAuth>} />
          <Route
            path="/my-opportunities/new/real-estate"
            element={<RequireAuth promoter><CreateOpportunityPage key="real_estate" type="real_estate" /></RequireAuth>}
          />
          <Route
            path="/my-opportunities/new/equity"
            element={<RequireAuth promoter><CreateOpportunityPage key="equity" type="equity" /></RequireAuth>}
          />
          {/* Panell de moderació (US07.0): fora de la barra de «Mi espacio», només per a moderadors. */}
          <Route path="/moderation" element={<RequireAuth moderator><ModerationPanelPage /></RequireAuth>} />
          <Route
            path="/moderation/reviews"
            element={<RequireAuth moderator><ModerationSectionPage key="reviews" activity="pending_review" /></RequireAuth>}
          />
          {/* US07.2: l'accés directe d'un compte sense permisos es denega sense cap missatge. */}
          <Route path="/moderation/acquisitions" element={<RequireAuth moderator quiet><PendingAcquisitionsPage /></RequireAuth>} />
          <Route
            path="/moderation/failed-campaigns"
            element={<RequireAuth moderator><ModerationSectionPage key="failed" activity="failed_campaign" /></RequireAuth>}
          />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </main>
    </div>
  );
}
