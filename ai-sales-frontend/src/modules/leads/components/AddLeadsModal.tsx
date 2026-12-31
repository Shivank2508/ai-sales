import React, { useState } from "react";
import { downloadCsv, parseCsv } from "../../../utils/csv";
import { useAddLeadsToCampaign } from "../../campaigns/hooks/useCampaigns";
import { ILead } from "../api/leadApi";
import { useImportLeads, useLeads } from "../hooks/useLeads";

type Tab = "one" | "file" | "existing";

const PHONE = /^\+?[\d\s()-]{7,18}$/;

/** Reads leads by column name, or as "name, phone, email, company" without a header. */
function leadsFromCsv(text: string): { leads: Array<Partial<ILead>>; skipped: number } {
  const rows = parseCsv(text);
  const first = rows[0]?.map((c) => c.toLowerCase()) || [];
  const hasHeader = rows.length > 0 && !first.some((c) => PHONE.test(c));
  const find = (names: RegExp, fallback: number) => (hasHeader ? first.findIndex((c) => names.test(c)) : fallback);
  const column = {
    name: find(/name|lead|contact/, 0),
    phone: find(/phone|mobile|number/, 1),
    email: find(/mail/, 2),
    company: find(/company|organi/, 3),
  };

  const body = hasHeader ? rows.slice(1) : rows;
  const leads = body
    .map((row) => {
      const [firstName, ...rest] = (row[column.name] || "").split(/\s+/);
      return {
        firstName,
        lastName: rest.join(" ") || undefined,
        phone: row[column.phone] || "",
        email: row[column.email] || undefined,
        companyName: row[column.company] || undefined,
      };
    })
    .filter((lead) => lead.firstName && PHONE.test(lead.phone));
  return { leads, skipped: body.length - leads.length };
}

export const AddLeadsModal: React.FC<{ campaignId?: string; onClose: () => void }> = ({ campaignId, onClose }) => {
  const [tab, setTab] = useState<Tab>("one");
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [selected, setSelected] = useState<string[]>([]);
  const [error, setError] = useState("");

  const importLeads = useImportLeads();
  const addExisting = useAddLeadsToCampaign();
  const { data: allLeads = [] } = useLeads();
  const { data: enrolled = [] } = useLeads(campaignId);
  const available = allLeads.filter((l) => !enrolled.some((e) => e._id === l._id));
  const saving = importLeads.isPending || addExisting.isPending;

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    try {
      if (tab === "existing") {
        if (!selected.length) return setError("Select at least one lead.");
        await addExisting.mutateAsync({ campaignId: campaignId!, leadIds: selected });
      } else if (tab === "file") {
        if (!file) return setError("Choose a CSV file.");
        const { leads, skipped } = leadsFromCsv(await file.text());
        if (!leads.length) return setError("No leads found. Each row needs a name and a phone number.");
        await importLeads.mutateAsync({ leads, campaignId });
        if (skipped) {
          setFile(null);
          return setError(`Leads added: ${leads.length}. Rows skipped because the name or phone was missing or not valid: ${skipped}.`);
        }
      } else {
        const [firstName, ...rest] = name.trim().split(/\s+/);
        if (!firstName) return setError("Enter a name.");
        if (!PHONE.test(phone.trim())) return setError("Enter a valid phone number, for example +91 98765 43210.");
        await importLeads.mutateAsync({
          leads: [{ firstName, lastName: rest.join(" ") || undefined, phone: phone.trim() }],
          campaignId,
        });
      }
      onClose();
    } catch (err: any) {
      setError(err.message || "Could not add leads.");
    }
  };

  const tabs: Array<[Tab, string]> = [
    ["one", "One lead"],
    ["file", "CSV file"],
    ...(campaignId ? ([["existing", "Saved leads"]] as Array<[Tab, string]>) : []),
  ];

  return (
    <div
      className="modal d-block"
      style={{ background: "rgba(0,0,0,.4)" }}
      role="dialog"
      aria-modal="true"
      aria-label="Add leads"
      onKeyDown={(e) => e.key === "Escape" && onClose()}
    >
      <div className="modal-dialog modal-dialog-scrollable">
        <form className="modal-content" onSubmit={save} noValidate>
          <div className="modal-header">
            <h2 className="h5 mb-0">Add leads</h2>
            <button type="button" className="btn-close" onClick={onClose} aria-label="Close" />
          </div>
          <div className="modal-body">
            <ul className="nav nav-tabs mb-3">
              {tabs.map(([value, label]) => (
                <li className="nav-item" key={value}>
                  <button
                    type="button"
                    className={`nav-link ${tab === value ? "active" : ""}`}
                    onClick={() => {
                      setTab(value);
                      setError("");
                    }}
                  >
                    {label}
                  </button>
                </li>
              ))}
            </ul>

            {tab === "one" && (
              <>
                <label className="form-label" htmlFor="lead-name">Name</label>
                <input id="lead-name" className="form-control mb-3" value={name} onChange={(e) => setName(e.target.value)} autoFocus />
                <label className="form-label" htmlFor="lead-phone">Phone number</label>
                <input
                  id="lead-phone"
                  type="tel"
                  className="form-control"
                  placeholder="+91 98765 43210"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                />
              </>
            )}

            {tab === "file" && (
              <>
                <label className="form-label" htmlFor="lead-file">CSV file with name and phone columns</label>
                <input
                  key={file ? "chosen" : "empty"}
                  id="lead-file"
                  type="file"
                  accept=".csv,.txt"
                  className="form-control"
                  onChange={(e) => e.target.files?.[0] && setFile(e.target.files[0])}
                />
                {file && <div className="mt-2">Selected: {file.name}</div>}
                <button
                  type="button"
                  className="btn btn-link px-0"
                  onClick={() =>
                    downloadCsv("sample-leads.csv", [
                      ["Name", "Phone", "Email", "Company"],
                      ["Sample Name", "+91 00000 00000", "name@example.com", "Company"],
                    ])
                  }
                >
                  Download a sample file
                </button>
              </>
            )}

            {tab === "existing" &&
              (available.length === 0 ? (
                <p className="text-secondary mb-0">All saved leads are already in this campaign.</p>
              ) : (
                available.map((lead) => (
                  <label key={lead._id} className="d-flex gap-2 py-2 border-bottom">
                    <input
                      type="checkbox"
                      className="form-check-input"
                      checked={selected.includes(lead._id)}
                      onChange={(e) =>
                        setSelected(e.target.checked ? [...selected, lead._id] : selected.filter((id) => id !== lead._id))
                      }
                    />
                    <span>
                      {lead.firstName} {lead.lastName} <span className="text-secondary">{lead.phone}</span>
                    </span>
                  </label>
                ))
              ))}

            {error && <div className="alert alert-warning mt-3 mb-0">{error}</div>}
          </div>
          <div className="modal-footer">
            <button type="button" className="btn btn-outline-secondary" onClick={onClose}>Close</button>
            <button className="btn btn-primary" disabled={saving}>{saving ? "Adding..." : "Add leads"}</button>
          </div>
        </form>
      </div>
    </div>
  );
};
