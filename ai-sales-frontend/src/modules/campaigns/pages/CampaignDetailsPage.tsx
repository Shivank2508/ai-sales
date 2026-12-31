import React, { useState } from "react";
import { Link, useParams } from "react-router-dom";
import { Download, Phone, Plus } from "lucide-react";
import { ConfirmModal } from "../../../components/common/ConfirmModal";
import { ErrorState } from "../../../components/common/ErrorState";
import { LoadingSpinner } from "../../../components/common/LoadingSpinner";
import { isTestUser } from "../../auth/session";
import { ILead } from "../../leads/api/leadApi";
import { AddLeadsModal } from "../../leads/components/AddLeadsModal";
import { useLeads } from "../../leads/hooks/useLeads";
import { downloadCallReport, useCallReports } from "../../reports/api/reportApi";
import { useSurveyByCampaign } from "../../surveys/hooks/useSurveys";
import { useCallLeadWithTwilio, useCampaign } from "../hooks/useCampaigns";

const LEAD_STATUS: Record<string, string> = {
  PENDING: "Not called",
  IN_PROGRESS: "Calling",
  CONTACTED: "Called",
  COMPLETED: "Completed",
  SKIPPED: "Not interested",
  FAILED: "Call failed",
};

export const CampaignDetailsPage: React.FC = () => {
  const { campaignId = "" } = useParams<{ campaignId: string }>();
  const { data: campaign, isLoading, isError, error, refetch } = useCampaign(campaignId);
  const { data: survey, isLoading: surveyLoading } = useSurveyByCampaign(campaignId);
  const { data: leads = [], isLoading: leadsLoading, refetch: refetchLeads } = useLeads(campaignId);
  const { data: report } = useCallReports({ campaignId });
  const phoneCall = useCallLeadWithTwilio();

  const [addingLeads, setAddingLeads] = useState(false);
  const [toDial, setToDial] = useState<ILead | null>(null);
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);

  if (isLoading) return <LoadingSpinner message="Loading campaign..." />;
  if (isError || !campaign) {
    return <ErrorState title="Campaign not found" message={error?.message || ""} onRetry={() => refetch()} />;
  }

  const questions = survey?.questions || [];
  const calls = report?.calls || [];
  const completed = calls.filter((c) => c.result === "completed").length;

  const dial = async () => {
    const lead = toDial;
    if (!lead) return;
    try {
      const res = await phoneCall.mutateAsync({ campaignId, leadId: lead._id, to: lead.phone });
      setNotice({ ok: true, text: res.message || `Calling ${lead.phone}` });
      refetchLeads();
    } catch (err: any) {
      setNotice({ ok: false, text: err.message || "The phone call could not be started." });
    }
    setToDial(null);
  };

  return (
    <div>
      <div className="page-head">
        <div>
          <Link to="/campaigns" className="small">All campaigns</Link>
          <h1>{campaign.name}</h1>
        </div>
      </div>

      {notice && (
        <div className={`alert alert-${notice.ok ? "success" : "danger"} d-flex justify-content-between`}>
          {notice.text}
          <button className="btn-close" onClick={() => setNotice(null)} aria-label="Close" />
        </div>
      )}

      <section className="card p-4 mb-3">
        <div className="section-head">
          <h2>1. Questions</h2>
          {!isTestUser() && (
            <Link to={`/campaigns/${campaignId}/survey`} className="btn btn-outline-primary btn-sm">
              {questions.length ? "Edit questions" : "Add questions"}
            </Link>
          )}
        </div>
        {surveyLoading ? (
          <span className="text-secondary">Loading...</span>
        ) : questions.length === 0 ? (
          <p className="text-secondary mb-0">Add questions first. The AI asks these on the call.</p>
        ) : (
          <ol className="mb-0 ps-3">
            {[...questions].sort((a, b) => a.order - b.order).map((q) => (
              <li key={q.questionId} className="mb-1">{q.text}</li>
            ))}
          </ol>
        )}
      </section>

      <section className="card p-4 mb-3">
        <div className="section-head">
          <h2>2. Leads to call</h2>
          {!isTestUser() && (
            <button
              className="btn btn-outline-primary btn-sm d-inline-flex align-items-center gap-1"
              onClick={() => setAddingLeads(true)}
            >
              <Plus size={15} />
              Add leads
            </button>
          )}
        </div>
        {leadsLoading ? (
          <span className="text-secondary">Loading...</span>
        ) : leads.length === 0 ? (
          <p className="text-secondary mb-0">Add the people you want to call.</p>
        ) : (
          <div className="table-responsive">
            <table className="table align-middle mb-0">
              <thead>
                <tr>
                  <th>Name</th>
                  <th>Phone</th>
                  <th>Status</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {leads.map((lead) => (
                  <tr key={lead._id}>
                    <td>{lead.firstName} {lead.lastName}</td>
                    <td className="text-nowrap">{lead.phone || "No phone"}</td>
                    <td>{LEAD_STATUS[lead.campaignStatus || "PENDING"] || lead.campaignStatus}</td>
                    <td className="text-end text-nowrap">
                      {questions.length > 0 && (
                        <>
                          <Link
                            to={`/call?campaignId=${campaignId}&leadId=${lead._id}`}
                            className="btn btn-primary btn-sm d-inline-flex align-items-center gap-1 me-2"
                          >
                            <Phone size={14} />
                            Call in browser
                          </Link>
                          {!isTestUser() && (
                            <button
                              className="btn btn-outline-secondary btn-sm"
                              onClick={() => setToDial(lead)}
                              disabled={!lead.phone}
                            >
                              Call phone
                            </button>
                          )}
                        </>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="card p-4">
        <div className="section-head">
          <h2>3. Results</h2>
          <div className="d-flex gap-2">
            <Link to={`/reports?campaignId=${campaignId}`} className="btn btn-outline-primary btn-sm">View report</Link>
            <button
              className="btn btn-outline-primary btn-sm d-inline-flex align-items-center gap-1"
              onClick={() => downloadCallReport(calls, campaign.name)}
              disabled={calls.length === 0}
            >
              <Download size={15} />
              Download
            </button>
          </div>
        </div>
        <p className="text-secondary mb-0">
          {calls.length === 0
            ? "Results appear here after the first call."
            : `${calls.length} ${calls.length === 1 ? "call" : "calls"} made, ${completed} completed.`}
        </p>
      </section>

      {addingLeads && <AddLeadsModal campaignId={campaignId} onClose={() => setAddingLeads(false)} />}
      <ConfirmModal
        isOpen={Boolean(toDial)}
        title="Call this phone now?"
        message={`This dials ${toDial?.firstName || ""} on ${toDial?.phone || ""}. It is a real phone call and may cost money.`}
        confirmText="Call now"
        variant="primary"
        isLoading={phoneCall.isPending}
        onConfirm={dial}
        onCancel={() => setToDial(null)}
      />
    </div>
  );
};

export default CampaignDetailsPage;
