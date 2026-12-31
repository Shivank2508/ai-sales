import React from "react";
import { createBrowserRouter, Navigate, useParams } from "react-router-dom";
import { LoginPage } from "../../modules/auth/LoginPage";
import { getUser, isTestUser } from "../../modules/auth/session";
import { MainLayout } from "../layouts/MainLayout";

import { CampaignListPage } from "../../modules/campaigns/pages/CampaignListPage";
import { CreateCampaignPage } from "../../modules/campaigns/pages/CreateCampaignPage";
import { CampaignDetailsPage } from "../../modules/campaigns/pages/CampaignDetailsPage";
import { EditCampaignPage } from "../../modules/campaigns/pages/EditCampaignPage";

import { SurveyBuilderPage } from "../../modules/surveys/pages/SurveyBuilderPage";
import { SurveyFlowPage } from "../../modules/surveys/pages/SurveyFlowPage";
import { SurveyPreviewPage } from "../../modules/surveys/pages/SurveyPreviewPage";
import { SurveysListPage } from "../../modules/surveys/pages/SurveysListPage";



import { AgentsListPage } from "../../modules/ai-agents/pages/AgentsListPage";
import { AgentDetailPage } from "../../modules/ai-agents/pages/AgentDetailPage";
import { AgentExecutionPage } from "../../modules/ai-agents/pages/AgentExecutionPage";

import { LeadListPage } from "../../modules/leads/pages/LeadListPage";
import { LeadDetailPage } from "../../modules/leads/pages/LeadDetailPage";
import { KnowledgeListPage } from "../../modules/knowledge/pages/KnowledgeListPage";
import { ProductListPage } from "../../modules/products/pages/ProductListPage";
import { FollowUpListPage } from "../../modules/follow-ups/pages/FollowUpListPage";
import { ReportsPage } from "../../modules/reports/pages/ReportsPage";
import { SettingsPage } from "../../modules/settings/pages/SettingsPage";
import { InsightsDashboardPage } from "../../modules/insights/pages/InsightsDashboardPage";

const CampaignReportRedirect: React.FC = () => {
  const { campaignId } = useParams();
  return <Navigate to={`/reports?campaignId=${campaignId}`} replace />;
};

const RequireLogin: React.FC = () => (getUser() ? <MainLayout /> : <Navigate to="/login" replace />);

const AdminOnly: React.FC<{ children: React.ReactNode }> = ({ children }) =>
  isTestUser() ? <Navigate to="/campaigns" replace /> : <>{children}</>;

export const router = createBrowserRouter([
  { path: "/login", element: <LoginPage /> },
  {
    path: "/",
    element: <RequireLogin />,
    children: [
      { index: true, element: <Navigate to="/campaigns" replace /> },

      // Campaign Routes
      { path: "campaigns", element: <CampaignListPage /> },
      { path: "campaigns/create", element: <AdminOnly><CreateCampaignPage /></AdminOnly> },
      { path: "campaigns/:campaignId", element: <CampaignDetailsPage /> },
      { path: "campaigns/:campaignId/edit", element: <AdminOnly><EditCampaignPage /></AdminOnly> },

      // Survey Builder Routes
      { path: "campaigns/:campaignId/survey", element: <AdminOnly><SurveyBuilderPage /></AdminOnly> },
      { path: "campaigns/:campaignId/survey/flow", element: <AdminOnly><SurveyFlowPage /></AdminOnly> },
      { path: "campaigns/:campaignId/survey/preview", element: <AdminOnly><SurveyPreviewPage /></AdminOnly> },

      // Old pages that showed sample data now open the real call report
      { path: "campaigns/:campaignId/responses/*", element: <CampaignReportRedirect /> },
      { path: "campaigns/:campaignId/conversations", element: <CampaignReportRedirect /> },
      { path: "campaigns/:campaignId/analytics", element: <CampaignReportRedirect /> },
      { path: "conversations/*", element: <Navigate to="/reports" replace /> },
      { path: "analytics", element: <Navigate to="/reports" replace /> },

      // AI Business Insights
      { path: "insights", element: <AdminOnly><InsightsDashboardPage /></AdminOnly> },

      // Survey Overview
      { path: "surveys", element: <AdminOnly><SurveysListPage /></AdminOnly> },

      // AI Agents
      { path: "call", element: <AgentExecutionPage /> },
      { path: "ai-agents", element: <AdminOnly><AgentsListPage /></AdminOnly> },
      { path: "ai-agents/live-execution", element: <AgentExecutionPage /> },
      { path: "ai-agents/:agentId", element: <AdminOnly><AgentDetailPage /></AdminOnly> },

      // Auxiliary Modules
      { path: "leads", element: <LeadListPage /> },
      { path: "leads/:leadId", element: <AdminOnly><LeadDetailPage /></AdminOnly> },
      { path: "knowledge", element: <AdminOnly><KnowledgeListPage /></AdminOnly> },
      { path: "products", element: <AdminOnly><ProductListPage /></AdminOnly> },
      { path: "follow-ups", element: <AdminOnly><FollowUpListPage /></AdminOnly> },
      { path: "reports", element: <ReportsPage /> },
      { path: "settings", element: <AdminOnly><SettingsPage /></AdminOnly> },

      { path: "*", element: <Navigate to="/campaigns" replace /> },
    ],
  },
]);
