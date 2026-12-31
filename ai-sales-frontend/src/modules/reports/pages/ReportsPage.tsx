import React, { useState } from "react";
import { useSearchParams } from "react-router-dom";
import { Download } from "lucide-react";
import { ErrorState } from "../../../components/common/ErrorState";
import { LoadingSpinner } from "../../../components/common/LoadingSpinner";
import { useCampaigns } from "../../campaigns/hooks/useCampaigns";
import {
  CallResult,
  downloadCallReport,
  formatDuration,
  ICallReport,
  RESULT_LABELS,
  useCallReports,
} from "../api/reportApi";

export const ReportsPage: React.FC = () => {
  const [searchParams, setSearchParams] = useSearchParams();
  const campaignId = searchParams.get("campaignId") || "";
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [result, setResult] = useState<CallResult | "">("");
  const [openCall, setOpenCall] = useState<ICallReport | null>(null);

  const { data: campaigns } = useCampaigns();
  const { data, isLoading, isError, error, refetch } = useCallReports({ campaignId, from, to });

  const allCalls = data?.calls || [];
  const calls = result ? allCalls.filter((c) => c.result === result) : allCalls;
  const completed = allCalls.filter((c) => c.result === "completed").length;
  const campaignName = campaigns?.find((c) => c._id === campaignId)?.name;

  return (
    <div>
      <div className="page-head">
        <h1>Reports</h1>
        <button
          className="btn btn-primary d-inline-flex align-items-center gap-2"
          onClick={() => downloadCallReport(calls, campaignName || "all campaigns")}
          disabled={calls.length === 0}
        >
          <Download size={16} />
          Download report
        </button>
      </div>

      <div className="row g-2 mb-3">
        <div className="col-12 col-md-4">
          <label className="form-label" htmlFor="report-campaign">Campaign</label>
          <select
            id="report-campaign"
            className="form-select"
            value={campaignId}
            onChange={(e) => setSearchParams(e.target.value ? { campaignId: e.target.value } : {})}
          >
            <option value="">All campaigns</option>
            {campaigns?.map((c) => (
              <option key={c._id} value={c._id}>{c.name}</option>
            ))}
          </select>
        </div>
        <div className="col-12 col-md-2">
          <label className="form-label" htmlFor="report-result">Result</label>
          <select
            id="report-result"
            className="form-select"
            value={result}
            onChange={(e) => setResult(e.target.value as CallResult | "")}
          >
            <option value="">All results</option>
            {Object.entries(RESULT_LABELS).map(([value, label]) => (
              <option key={value} value={value}>{label.text}</option>
            ))}
          </select>
        </div>
        <div className="col-6 col-md-3">
          <label className="form-label" htmlFor="report-from">From</label>
          <input id="report-from" type="date" className="form-control" value={from} max={to || undefined} onChange={(e) => setFrom(e.target.value)} />
        </div>
        <div className="col-6 col-md-3">
          <label className="form-label" htmlFor="report-to">To</label>
          <input id="report-to" type="date" className="form-control" value={to} min={from || undefined} onChange={(e) => setTo(e.target.value)} />
        </div>
      </div>

      {isLoading ? (
        <LoadingSpinner message="Loading calls..." />
      ) : isError ? (
        <ErrorState title="Could not load the report" message={error.message} onRetry={() => refetch()} />
      ) : (
        <>
          <p className="text-secondary mb-2">
            {allCalls.length} {allCalls.length === 1 ? "call" : "calls"}, {completed} completed
            {result && `. Showing ${calls.length} with result "${RESULT_LABELS[result].text}"`}
            {data?.truncated && ". Only the latest 1,000 are shown; choose dates to see older calls"}
          </p>
          {calls.length === 0 ? (
            <div className="card empty-note">No calls found. Try another campaign or date.</div>
          ) : (
            <div className="card table-responsive">
              <table className="table align-middle mb-0">
                <thead>
                  <tr>
                    <th>Date</th>
                    <th>Lead</th>
                    <th>Campaign</th>
                    <th>Result</th>
                    <th>Duration</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {calls.map((call) => (
                    <tr key={call.id}>
                      <td className="text-nowrap">
                        {new Date(call.startedAt).toLocaleString([], { dateStyle: "medium", timeStyle: "short" })}
                      </td>
                      <td>
                        {call.leadName}
                        <div className="text-secondary small">{call.phone}</div>
                      </td>
                      <td>{call.campaignName}</td>
                      <td>
                        <span className={`badge ${RESULT_LABELS[call.result].className}`}>
                          {RESULT_LABELS[call.result].text}
                        </span>
                      </td>
                      <td className="text-nowrap">{formatDuration(call.durationSeconds)}</td>
                      <td className="text-end">
                        <button className="btn btn-outline-secondary btn-sm" onClick={() => setOpenCall(call)}>
                          View
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}

      {openCall && <CallDialog call={openCall} onClose={() => setOpenCall(null)} />}
    </div>
  );
};

const CallDialog: React.FC<{ call: ICallReport; onClose: () => void }> = ({ call, onClose }) => (
  <div
    className="modal d-block"
    style={{ background: "rgba(0,0,0,.4)" }}
    role="dialog"
    aria-modal="true"
    aria-label={`Call with ${call.leadName}`}
    onClick={onClose}
    onKeyDown={(e) => e.key === "Escape" && onClose()}
  >
    <div className="modal-dialog modal-dialog-scrollable modal-lg" onClick={(e) => e.stopPropagation()}>
      <div className="modal-content">
        <div className="modal-header">
          <div>
            <h2 className="h5 mb-0">{call.leadName}</h2>
            <span className="text-secondary small">
              {call.campaignName}, {new Date(call.startedAt).toLocaleString()}
            </span>
          </div>
          <button className="btn-close" onClick={onClose} aria-label="Close" autoFocus />
        </div>
        <div className="modal-body">
          <h3 className="h6">Answers</h3>
          {call.answers.length === 0 && <p className="text-secondary">No questions were answered.</p>}
          {call.answers.map((a) => (
            <div key={a.questionId} className="mb-3">
              <div className="text-secondary small">{a.question}</div>
              <div className="fw-semibold">{a.answer}</div>
            </div>
          ))}
          <h3 className="h6 mt-4">Conversation</h3>
          {call.transcript.map((line, i) => (
            <p key={i} className="mb-2">
              <strong>{line.speaker}:</strong> {line.text}
            </p>
          ))}
        </div>
        <div className="modal-footer">
          <button
            className="btn btn-outline-primary d-inline-flex align-items-center gap-2"
            onClick={() => downloadCallReport([call], call.leadName)}
          >
            <Download size={16} />
            Download this call
          </button>
        </div>
      </div>
    </div>
  </div>
);
