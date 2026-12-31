import React, { useState } from "react";
import { Navigate } from "react-router-dom";
import { VoiceWave } from "../../components/common/VoiceWave";
import { axiosInstance } from "../../services/api/apiClient";
import { getUser, saveSession } from "./session";

// Public on purpose: this user only sees the demo campaign (see backend setup-users.ts)
const TEST_LOGIN = { username: "test", password: "test1234" };

export const LoginPage: React.FC = () => {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  if (getUser()) return <Navigate to="/campaigns" replace />;

  const logIn = async (credentials: { username: string; password: string }) => {
    setError("");
    setLoading(true);
    try {
      const res = await axiosInstance.post("/api/auth/login", credentials);
      saveSession(res.data.data);
      window.location.replace("/campaigns");
    } catch (err: any) {
      setError(err.message || "Could not log in.");
      setLoading(false);
    }
  };

  return (
    <main className="login-page">
      <div className="card p-4">
        <VoiceWave />
        <h1 className="h4 fw-bold mt-3 mb-4">Log in to AgentFlow</h1>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            logIn({ username, password });
          }}
        >
          <label className="form-label" htmlFor="username">Username</label>
          <input
            id="username"
            className="form-control mb-3"
            autoComplete="username"
            autoCapitalize="none"
            required
            value={username}
            onChange={(e) => setUsername(e.target.value)}
          />
          <label className="form-label" htmlFor="password">Password</label>
          <input
            id="password"
            type="password"
            className="form-control mb-3"
            autoComplete="current-password"
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
          {error && <div className="alert alert-danger" role="alert">{error}</div>}
          <button className="btn btn-primary w-100" disabled={loading}>{loading ? "Logging in..." : "Log in"}</button>
          {loading && <p className="text-secondary small mt-2 mb-0">The first login can take up to a minute.</p>}
        </form>

        <div className="border-top mt-4 pt-3">
          <h2 className="h6 fw-bold">Just want to look around?</h2>
          <p className="text-secondary mb-2">
            Username: <strong>{TEST_LOGIN.username}</strong><br />
            Password: <strong>{TEST_LOGIN.password}</strong>
          </p>
          <button className="btn btn-outline-primary w-100" disabled={loading} onClick={() => logIn(TEST_LOGIN)}>
            Log in as test user
          </button>
        </div>
      </div>
    </main>
  );
};
