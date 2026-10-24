import React, { useState } from "react";
import { Settings, Shield, Key, Bell, Globe, PhoneCall, Radio, CheckCircle2, AlertCircle, Copy, Check, Send, Zap, Award } from "lucide-react";
import { useTwilioStatus, useTelnyxStatus, useExotelStatus } from "../../campaigns/hooks/useCampaigns";
import { axiosInstance } from "../../../services/api/apiClient";

export const SettingsPage: React.FC = () => {
  const { data: exotelStatus, refetch: refetchExotel } = useExotelStatus();
  const { data: telnyxStatus, refetch: refetchTelnyx } = useTelnyxStatus();
  const { data: twilioStatus, refetch: refetchTwilio } = useTwilioStatus();
  const [activeProvider, setActiveProvider] = useState<"exotel" | "telnyx" | "twilio">("exotel");
  const [testPhoneNumber, setTestPhoneNumber] = useState("+918923212675");
  const [callingState, setCallingState] = useState<{ loading: boolean; message?: string; success?: boolean } | null>(null);
  const [copiedUrl, setCopiedUrl] = useState<string | null>(null);

  const copyToClipboard = (text: string, id: string) => {
    navigator.clipboard.writeText(text);
    setCopiedUrl(id);
    setTimeout(() => setCopiedUrl(null), 2500);
  };

  const handleTestCall = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!testPhoneNumber.trim()) return;

    setCallingState({ loading: true });
    try {
      let endpoint = "/api/voice/exotel/call";
      if (activeProvider === "telnyx") endpoint = "/api/voice/telnyx/call";
      else if (activeProvider === "twilio") endpoint = "/api/voice/twilio/call";

      const res = await axiosInstance.post(endpoint, {
        to: testPhoneNumber.trim(),
      });
      setCallingState({
        loading: false,
        success: true,
        message: res.data?.message || `Call initiated successfully to ${testPhoneNumber}`,
      });
      if (activeProvider === "exotel") refetchExotel();
      else if (activeProvider === "telnyx") refetchTelnyx();
      else refetchTwilio();
    } catch (err: any) {
      setCallingState({
        loading: false,
        success: false,
        message: err.response?.data?.message || err.message || "Failed to initiate test call",
      });
    }
  };

  const publicUrl = exotelStatus?.publicUrl || telnyxStatus?.publicUrl || "https://ai-sales-yjn1.onrender.com";

  // Exotel URLs
  const exotelPassthruUrl = `${publicUrl}/api/voice/exotel/passthru`;
  const exotelGatherUrl = `${publicUrl}/api/voice/exotel/gather`;
  const exotelStatusCallbackUrl = `${publicUrl}/api/voice/exotel/status-callback`;

  // Telnyx URLs
  const telnyxVoiceWebhookUrl = `${publicUrl}/api/voice/telnyx/voice-webhook`;
  const telnyxStatusCallbackUrl = `${publicUrl}/api/voice/telnyx/status-callback`;

  return (
    <div className="d-flex flex-column gap-3" style={{ maxWidth: "940px" }}>
      {/* Page Header */}
      <div className="card shadow-sm border p-3">
        <div className="d-flex justify-content-between align-items-center">
          <div>
            <h1 className="h5 fw-bold mb-0 text-dark">Platform &amp; Telephony Settings</h1>
            <span className="text-muted small" style={{ fontSize: "11px" }}>
              Indian Cloud Telephony (Exotel), Wholesale Carrier (Telnyx), and AI Outreach Webhooks.
            </span>
          </div>
          <div className="btn-group btn-group-sm" role="group">
            <button
              type="button"
              className={`btn ${activeProvider === "exotel" ? "btn-primary" : "btn-outline-secondary"}`}
              onClick={() => setActiveProvider("exotel")}
            >
              <Award size={13} className="me-1" />
              Exotel (India #1)
            </button>
            <button
              type="button"
              className={`btn ${activeProvider === "telnyx" ? "btn-primary" : "btn-outline-secondary"}`}
              onClick={() => setActiveProvider("telnyx")}
            >
              <Zap size={13} className="me-1" />
              Telnyx
            </button>
            <button
              type="button"
              className={`btn ${activeProvider === "twilio" ? "btn-primary" : "btn-outline-secondary"}`}
              onClick={() => setActiveProvider("twilio")}
            >
              Twilio
            </button>
          </div>
        </div>
      </div>

      {/* EXOTEL PROVIDER CARD */}
      {activeProvider === "exotel" && (
        <div className="card shadow-sm border p-4">
          <div className="d-flex justify-content-between align-items-center mb-3">
            <div className="d-flex align-items-center gap-2">
              <div className="p-2 rounded-circle bg-primary bg-opacity-10 text-primary">
                <PhoneCall size={20} />
              </div>
              <div>
                <h5 className="fw-bold mb-0 fs-6">Exotel Indian Cloud Telephony</h5>
                <div className="text-muted small">
                  Native Indian Virtual Numbers (`+91`) &bull; ~₹0.40/min &bull; Zero foreign regulatory friction
                </div>
              </div>
            </div>
            <span
              className={`badge ${
                exotelStatus?.hasApiToken && exotelStatus?.hasAccountSid && exotelStatus?.hasCallerId
                  ? "bg-success text-white"
                  : exotelStatus?.hasApiToken
                  ? "bg-info text-white"
                  : "bg-warning-subtle text-warning border border-warning"
              }`}
            >
              <Radio size={12} className="me-1" />
              {exotelStatus?.hasApiToken
                ? exotelStatus?.hasCallerId
                  ? `Active: ${exotelStatus.callerId}`
                  : "Token Saved (Awaiting SID & Caller ID)"
                : "Not Configured"}
            </span>
          </div>

          {/* Exotel Live Status Summary */}
          <div className="p-3 bg-light rounded-3 mb-4 border">
            <div className="row g-2 small">
              <div className="col-12 col-md-3">
                <span className="text-muted d-block">Exotel API Token</span>
                <strong className={exotelStatus?.hasApiToken ? "text-success" : "text-danger"}>
                  {exotelStatus?.hasApiToken ? "Configured & Saved" : "Missing"}
                </strong>
              </div>
              <div className="col-12 col-md-3">
                <span className="text-muted d-block">Account SID</span>
                <strong className={exotelStatus?.hasAccountSid ? "text-success font-monospace" : "text-warning"}>
                  {exotelStatus?.accountSid || "Pending (Add to .env)"}
                </strong>
              </div>
              <div className="col-12 col-md-3">
                <span className="text-muted d-block">API Key</span>
                <strong className={exotelStatus?.hasApiKey ? "text-success" : "text-warning"}>
                  {exotelStatus?.hasApiKey ? "Configured" : "Pending (Add to .env)"}
                </strong>
              </div>
              <div className="col-12 col-md-3">
                <span className="text-muted d-block">ExoPhone (Caller ID)</span>
                <strong className={exotelStatus?.hasCallerId ? "text-success font-monospace" : "text-warning"}>
                  {exotelStatus?.callerId || "Pending Number"}
                </strong>
              </div>
            </div>
          </div>

          {/* Exotel Webhook Endpoints */}
          <div className="mb-4">
            <h6 className="fw-bold small text-uppercase text-secondary mb-2" style={{ letterSpacing: "0.5px" }}>
              Exotel Passthru &amp; Callback Webhook URLs
            </h6>
            <div className="d-flex flex-column gap-2">
              <div className="d-flex align-items-center justify-content-between p-2 bg-white rounded border">
                <div>
                  <span className="badge bg-primary-subtle text-primary me-2">Passthru URL</span>
                  <code className="text-dark small">{exotelPassthruUrl}</code>
                </div>
                <button
                  type="button"
                  className="btn btn-outline-secondary btn-sm d-flex align-items-center gap-1 py-1"
                  onClick={() => copyToClipboard(exotelPassthruUrl, "exotel-passthru")}
                >
                  {copiedUrl === "exotel-passthru" ? <Check size={13} className="text-success" /> : <Copy size={13} />}
                  <span>{copiedUrl === "exotel-passthru" ? "Copied" : "Copy"}</span>
                </button>
              </div>

              <div className="d-flex align-items-center justify-content-between p-2 bg-white rounded border">
                <div>
                  <span className="badge bg-secondary-subtle text-secondary me-2">Status Callback</span>
                  <code className="text-dark small">{exotelStatusCallbackUrl}</code>
                </div>
                <button
                  type="button"
                  className="btn btn-outline-secondary btn-sm d-flex align-items-center gap-1 py-1"
                  onClick={() => copyToClipboard(exotelStatusCallbackUrl, "exotel-status")}
                >
                  {copiedUrl === "exotel-status" ? <Check size={13} className="text-success" /> : <Copy size={13} />}
                  <span>{copiedUrl === "exotel-status" ? "Copied" : "Copy"}</span>
                </button>
              </div>
            </div>
          </div>

          {/* Test Call Dialing Form */}
          <div className="border-top pt-3">
            <h6 className="fw-bold small mb-2">Test Live Indian Outbound Call via Exotel</h6>
            <p className="text-muted small mb-3">
              Dial an Indian mobile number to verify the AI sales conversation flow.
            </p>

            <form onSubmit={handleTestCall} className="row g-2 align-items-center">
              <div className="col-12 col-sm-6">
                <input
                  type="text"
                  className="form-control form-control-sm font-monospace"
                  placeholder="+918923212675"
                  value={testPhoneNumber}
                  onChange={(e) => setTestPhoneNumber(e.target.value)}
                  disabled={callingState?.loading}
                />
              </div>
              <div className="col-12 col-sm-6 d-flex gap-2">
                <button
                  type="submit"
                  className="btn btn-primary btn-sm d-inline-flex align-items-center gap-2"
                  disabled={callingState?.loading || !testPhoneNumber.trim()}
                >
                  {callingState?.loading ? (
                    <>
                      <span className="spinner-border spinner-border-sm" role="status"></span>
                      <span>Calling via Exotel...</span>
                    </>
                  ) : (
                    <>
                      <PhoneCall size={14} />
                      <span>Dial with Exotel</span>
                    </>
                  )}
                </button>
                <button
                  type="button"
                  className="btn btn-outline-secondary btn-sm"
                  onClick={() => refetchExotel()}
                >
                  Refresh
                </button>
              </div>
            </form>

            {callingState?.message && (
              <div
                className={`alert ${
                  callingState.success ? "alert-success" : "alert-warning"
                } d-flex align-items-center gap-2 mt-3 mb-0 py-2 small`}
              >
                {callingState.success ? <CheckCircle2 size={16} /> : <AlertCircle size={16} />}
                <span>{callingState.message}</span>
              </div>
            )}
          </div>
        </div>
      )}

      {/* TELNYX PROVIDER CARD */}
      {activeProvider === "telnyx" && (
        <div className="card shadow-sm border p-4">
          <div className="d-flex justify-content-between align-items-center mb-3">
            <div className="d-flex align-items-center gap-2">
              <div className="p-2 rounded-circle bg-success bg-opacity-10 text-success">
                <PhoneCall size={20} />
              </div>
              <div>
                <h5 className="fw-bold mb-0 fs-6">Telnyx Direct Telecom Carrier</h5>
                <div className="text-muted small">Wholesale Tier-1 Carrier &bull; TeXML &amp; Call Control</div>
              </div>
            </div>
            <span className="badge bg-success text-white">
              <Radio size={12} className="me-1" />
              API Key Connected
            </span>
          </div>

          <div className="p-3 bg-light rounded-3 mb-4 border">
            <div className="row g-2 small">
              <div className="col-12 col-md-4">
                <span className="text-muted d-block">Telnyx API Key</span>
                <strong className="text-success">Connected</strong>
              </div>
              <div className="col-12 col-md-4">
                <span className="text-muted d-block">Call Control App ID</span>
                <strong className="text-dark font-monospace">{telnyxStatus?.connectionId || "3076459788595365181"}</strong>
              </div>
              <div className="col-12 col-md-4">
                <span className="text-muted d-block">TeXML App ID</span>
                <strong className="text-dark font-monospace">{telnyxStatus?.texmlAppId || "3076464779573856207"}</strong>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TWILIO PROVIDER CARD */}
      {activeProvider === "twilio" && (
        <div className="card shadow-sm border p-4">
          <div className="d-flex justify-content-between align-items-center mb-3">
            <div className="d-flex align-items-center gap-2">
              <div className="p-2 rounded-circle bg-secondary bg-opacity-10 text-secondary">
                <PhoneCall size={20} />
              </div>
              <div>
                <h5 className="fw-bold mb-0 fs-6">Twilio Telephony (Fallback)</h5>
                <div className="text-muted small">Legacy Twilio integration</div>
              </div>
            </div>
          </div>

          <div className="p-3 bg-light rounded-3 border">
            <div className="row g-2 small">
              <div className="col-12 col-md-6">
                <span className="text-muted d-block">Account SID</span>
                <strong>{twilioStatus?.hasAccountSid ? "Configured" : "Missing"}</strong>
              </div>
              <div className="col-12 col-md-6">
                <span className="text-muted d-block">Phone Number</span>
                <strong>{twilioStatus?.phoneNumber || "Missing"}</strong>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Organization Profile Card */}
      <div className="card shadow-sm border p-4">
        <h6 className="fw-bold fs-6 mb-3">Organization Profile</h6>
        <div className="row g-3">
          <div className="col-12 col-md-6">
            <label className="form-label small fw-bold">Company / Business Name</label>
            <input type="text" className="form-control form-control-sm" defaultValue="AI Enterprise Labs" />
          </div>
          <div className="col-12 col-md-6">
            <label className="form-label small fw-bold">Default Timezone</label>
            <input type="text" className="form-control form-control-sm" defaultValue="Asia/Kolkata (IST)" />
          </div>
        </div>
      </div>
    </div>
  );
};
