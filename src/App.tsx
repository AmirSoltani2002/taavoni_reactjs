import { ActionRoute } from "./components/app/permissions"
import { BrowserRouter as Router, Routes, Route } from "react-router-dom";
import Welcome from "./pages/welcome";
import {Signin} from "./pages/signin";
import {Signup} from "./pages/_signup";
import Layout, {SimpleLayout} from "./components/app/layout";
import LockedPage from "./components/app/locked-page";
import ErrorBoundary from "./components/app/ErrorBoundry";
import ProjectCreate from "./pages/projects/newCreate";
import ProjectsList from "./pages/projects/list";
import UsersList from "./pages/users/userList";
import UserCreate from "./pages/users/create";
import ChatPage from "./pages/tickets/chat";
import TicketsList from "./pages/tickets/ticketList";
import TransactionsList from "./pages/transactions/list";
import PresellingTransactionsList from "./pages/transactions/preselling-list";
import TransactionSummaryList from "./pages/transactions/sum-list";
import FinalTransactionsList from "./pages/transactions/final-list";
import { Suspense } from "react";
import { PageLoader } from "./components/ui/loader";
import ProfilePage from "./pages/users/profile";
import AssignProject from "./pages/users/assignProject";
import SubProjectDetail from "./pages/subprojects/detail";
import ProjectUnits from "./pages/projects/units";
import PreSellingList from "./pages/preselling/list";
import ScoresList from "./pages/scores/list";
import GuidePage from "./pages/guide";
import AccessManagement from "./pages/access-management";

function App() {
  return (
    <Router>
      <Suspense fallback={<PageLoader />}>
        <Routes>
          <Route path="/" element={<ErrorBoundary><Welcome /></ErrorBoundary>} />
          <Route path="/signin" element={<SimpleLayout><Signin /></SimpleLayout>} />
          <Route path="/signup" element={<SimpleLayout><Signup /></SimpleLayout>} />
          <Route path="/*" element={
            <ErrorBoundary>
              <Layout>
                <Routes>
                  <Route path="/dashboard" element={<ProfilePage />} />
                  <Route path="/projects/create" element={<ActionRoute action="projects.manage"><ProjectCreate /></ActionRoute>} />
                  <Route path="/projects/edit/:projectId" element={<ActionRoute action="projects.manage"><ProjectCreate /></ActionRoute>} />
                  <Route path="/projects/list" element={<ProjectsList />} />
                  <Route path="/projects/:projectId/units" element={<ProjectUnits />} />
                  <Route path="/projects/preselling/list" element={<PreSellingList />} />
                  <Route path="/projects/preselling/*" element={<PreSellingList />} />
                  <Route path="/tickets/list" element={<TicketsList />} />
                  <Route path="/tickets/:ticketType/:ticketId" element={<ChatPage />} />
                  <Route path="/transactions/list" element={<TransactionsList />} />
                  <Route path="/transactions/preselling/list" element={<PresellingTransactionsList />} />
                  <Route path="/transactions/preselling/sumlist" element={<TransactionSummaryList key="preselling" type="preselling" />} />
                  <Route path="/transactions/final/sumlist" element={<TransactionSummaryList key="final" type="final" />} />
                  <Route path="/transactions/final/list" element={<FinalTransactionsList />} />
                  <Route path="/users/list" element={<UsersList />} />
                  <Route path="/users/create" element={<ActionRoute action="users.manage"><UserCreate /></ActionRoute>} />
                  <Route path="/users/:userId" element={<ProfilePage />} />
                  <Route path="/users/:userId/assign-project" element={<ActionRoute action="units.assign"><AssignProject /></ActionRoute>} />
                  <Route path="/users/:userId/assign-project/:subProjectId" element={<ActionRoute action="units.assign"><AssignProject /></ActionRoute>} />
                  <Route path="/unit/:id" element={<SubProjectDetail />} />
                  <Route path="/scores/list" element={<ScoresList />} />
                  <Route path="/guide" element={<GuidePage />} />
                  <Route path="/access-management" element={<AccessManagement />} />
                  <Route path="/*" element={<LockedPage />} />
                </Routes>
              </Layout>
            </ErrorBoundary>
          } />
        </Routes>
      </Suspense>
    </Router>
  );
}

export default App;
