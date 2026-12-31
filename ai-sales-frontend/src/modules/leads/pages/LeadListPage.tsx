import React, { useState } from "react";
import { Link } from "react-router-dom";
import { Plus, Trash2 } from "lucide-react";
import { ConfirmModal } from "../../../components/common/ConfirmModal";
import { ErrorState } from "../../../components/common/ErrorState";
import { LoadingSpinner } from "../../../components/common/LoadingSpinner";
import { isTestUser } from "../../auth/session";
import { ILead } from "../api/leadApi";
import { AddLeadsModal } from "../components/AddLeadsModal";
import { useDeleteLead, useLeads } from "../hooks/useLeads";

export const LeadListPage: React.FC = () => {
  const { data: leads = [], isLoading, isError, error, refetch } = useLeads();
  const deleteLead = useDeleteLead();
  const [search, setSearch] = useState("");
  const [adding, setAdding] = useState(false);
  const [toDelete, setToDelete] = useState<ILead | null>(null);

  const term = search.trim().toLowerCase();
  const visible = leads.filter((l) =>
    [l.firstName, l.lastName, l.phone, l.companyName, l.email].filter(Boolean).join(" ").toLowerCase().includes(term)
  );

  const confirmDelete = async () => {
    if (!toDelete) return;
    try {
      await deleteLead.mutateAsync(toDelete._id);
      setToDelete(null);
    } catch {
      // The message is shown below through deleteLead.error
      setToDelete(null);
    }
  };

  return (
    <div>
      <div className="page-head">
        <h1>Leads</h1>
        {!isTestUser() && (
          <button className="btn btn-primary d-inline-flex align-items-center gap-2" onClick={() => setAdding(true)}>
            <Plus size={16} />
            Add leads
          </button>
        )}
      </div>

      {deleteLead.isError && <div className="alert alert-danger">Could not delete the lead: {deleteLead.error.message}</div>}

      {isLoading ? (
        <LoadingSpinner message="Loading leads..." />
      ) : isError ? (
        <ErrorState title="Could not load leads" message={error.message} onRetry={() => refetch()} />
      ) : leads.length === 0 ? (
        <div className="card empty-note">No leads yet. Add the people you want to call.</div>
      ) : (
        <>
          <input
            className="form-control mb-3"
            style={{ maxWidth: 360 }}
            placeholder="Search name, phone or company"
            aria-label="Search leads"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          <div className="card table-responsive">
            <table className="table align-middle mb-0">
              <thead>
                <tr>
                  <th>Name</th>
                  <th>Phone</th>
                  <th>Company</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {visible.map((lead) => (
                  <tr key={lead._id}>
                    <td>
                      {isTestUser() ? (
                        `${lead.firstName} ${lead.lastName || ""}`
                      ) : (
                        <Link to={`/leads/${lead._id}`}>{lead.firstName} {lead.lastName}</Link>
                      )}
                    </td>
                    <td className="text-nowrap">{lead.phone || "No phone"}</td>
                    <td>{lead.companyName || "-"}</td>
                    <td className="text-end">
                      {!isTestUser() && (
                        <button
                          className="btn btn-outline-secondary btn-sm"
                          onClick={() => setToDelete(lead)}
                          aria-label={`Delete ${lead.firstName}`}
                          title="Delete"
                        >
                          <Trash2 size={15} />
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {visible.length === 0 && <div className="empty-note">No leads match "{search}".</div>}
          </div>
        </>
      )}

      {adding && <AddLeadsModal onClose={() => setAdding(false)} />}
      <ConfirmModal
        isOpen={Boolean(toDelete)}
        title="Delete lead?"
        message={`${toDelete?.firstName || ""} ${toDelete?.lastName || ""} will be removed permanently.`}
        confirmText="Delete"
        isLoading={deleteLead.isPending}
        onConfirm={confirmDelete}
        onCancel={() => setToDelete(null)}
      />
    </div>
  );
};
