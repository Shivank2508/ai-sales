import React, { useState } from "react";
import { axiosInstance } from "../../services/api/apiClient";
import { endSession } from "./session";

export const ChangePasswordCard: React.FC = () => {
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setSaving(true);
    try {
      await axiosInstance.post("/api/account/password", { current, next });
      endSession();
    } catch (err: any) {
      setError(err.message);
      setSaving(false);
    }
  };

  return (
    <form className="card shadow-sm border p-4" onSubmit={save}>
      <h2 className="h6 fw-bold mb-3">Change password</h2>
      <div className="row g-3">
        <div className="col-12 col-md-6">
          <label className="form-label" htmlFor="current-password">Current password</label>
          <input id="current-password" type="password" className="form-control" autoComplete="current-password" required value={current} onChange={(e) => setCurrent(e.target.value)} />
        </div>
        <div className="col-12 col-md-6">
          <label className="form-label" htmlFor="new-password">New password (at least 8 characters)</label>
          <input id="new-password" type="password" className="form-control" autoComplete="new-password" required minLength={8} value={next} onChange={(e) => setNext(e.target.value)} />
        </div>
      </div>
      {error && <div className="alert alert-danger mt-3 mb-0" role="alert">{error}</div>}
      <div className="mt-3">
        <button className="btn btn-primary" disabled={saving}>{saving ? "Saving..." : "Change password"}</button>
        <span className="text-secondary small ms-3">You will log in again with the new password.</span>
      </div>
    </form>
  );
};
