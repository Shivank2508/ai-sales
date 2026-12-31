import React, { useState } from "react";
import { Link } from "react-router-dom";
import { Plus, Trash2 } from "lucide-react";
import { ConfirmModal } from "../../../components/common/ConfirmModal";
import { ErrorState } from "../../../components/common/ErrorState";
import { LoadingSpinner } from "../../../components/common/LoadingSpinner";
import { ICampaign } from "../../../types";
import { isTestUser } from "../../auth/session";
import { useCampaigns, useDeleteCampaign } from "../hooks/useCampaigns";

export const CampaignListPage: React.FC = () => {
  const { data: campaigns = [], isLoading, isError, error, refetch } = useCampaigns();
  const deleteCampaign = useDeleteCampaign();
  const [toDelete, setToDelete] = useState<ICampaign | null>(null);

  const confirmDelete = async () => {
    if (!toDelete) return;
    try {
      await deleteCampaign.mutateAsync(toDelete._id);
    } catch {
      // The message is shown below through deleteCampaign.error
    }
    setToDelete(null);
  };

  return (
    <div>
      <div className="page-head">
        <h1>Campaigns</h1>
        {!isTestUser() && (
          <Link to="/campaigns/create" className="btn btn-primary d-inline-flex align-items-center gap-2">
            <Plus size={16} />
            New campaign
          </Link>
        )}
      </div>

      {deleteCampaign.isError && (
        <div className="alert alert-danger">Could not delete the campaign: {deleteCampaign.error.message}</div>
      )}

      {isLoading ? (
        <LoadingSpinner message="Loading campaigns..." />
      ) : isError ? (
        <ErrorState title="Could not load campaigns" message={error.message} onRetry={() => refetch()} />
      ) : campaigns.length === 0 ? (
        <div className="card empty-note">No campaigns yet. Create one to start calling.</div>
      ) : (
        <div className="card table-responsive">
          <table className="table align-middle mb-0">
            <thead>
              <tr>
                <th>Name</th>
                <th>Created</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {campaigns.map((c) => (
                <tr key={c._id}>
                  <td>
                    <Link to={`/campaigns/${c._id}`} className="fw-semibold">{c.name}</Link>
                  </td>
                  <td className="text-nowrap">{c.createdAt ? new Date(c.createdAt).toLocaleDateString() : "-"}</td>
                  <td className="text-end text-nowrap">
                    <Link to={`/campaigns/${c._id}`} className="btn btn-outline-primary btn-sm me-2">Open</Link>
                    {!isTestUser() && (
                      <button
                        className="btn btn-outline-secondary btn-sm"
                        onClick={() => setToDelete(c)}
                        aria-label={`Delete ${c.name}`}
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
        </div>
      )}

      <ConfirmModal
        isOpen={Boolean(toDelete)}
        title="Delete campaign?"
        message={`"${toDelete?.name || ""}" will be removed permanently.`}
        confirmText="Delete"
        isLoading={deleteCampaign.isPending}
        onConfirm={confirmDelete}
        onCancel={() => setToDelete(null)}
      />
    </div>
  );
};
