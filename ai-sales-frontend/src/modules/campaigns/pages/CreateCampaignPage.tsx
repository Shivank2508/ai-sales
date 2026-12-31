import React, { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { CampaignType } from "../../../types";
import { useGenerateAISurvey, useUploadSurvey } from "../../surveys/hooks/useSurveys";
import { useCreateCampaign } from "../hooks/useCampaigns";

type Source = "text" | "file" | "ai";

export const CreateCampaignPage: React.FC = () => {
  const navigate = useNavigate();
  const createCampaign = useCreateCampaign();
  const uploadSurvey = useUploadSurvey();
  const generateSurvey = useGenerateAISurvey();

  const [name, setName] = useState("");
  const [source, setSource] = useState<Source>("text");
  const [text, setText] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [topic, setTopic] = useState("");
  const [error, setError] = useState("");
  // Kept after a failed question import so that retrying does not create a second campaign
  const [campaignId, setCampaignId] = useState("");

  const saving = createCampaign.isPending || uploadSurvey.isPending || generateSurvey.isPending;

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    if (name.trim().length < 3) return setError("Enter a campaign name.");
    if (source === "text" && !text.trim()) return setError("Write at least one question.");
    if (source === "file" && !file) return setError("Choose a file with your questions.");
    if (source === "ai" && !topic.trim()) return setError("Tell the AI what you want to ask about.");

    let id = campaignId;
    try {
      if (!id) {
        const campaign = await createCampaign.mutateAsync({ name: name.trim(), type: CampaignType.SURVEY });
        id = campaign._id;
        setCampaignId(id);
      }
      if (source === "ai") {
        await generateSurvey.mutateAsync({ topic: topic.trim(), campaignId: id, channel: "VOICE", questionCount: 5 });
      } else {
        await uploadSurvey.mutateAsync({
          file: source === "file" ? file! : undefined,
          content: source === "text" ? text.trim() : undefined,
          name: name.trim(),
          campaignId: id,
          channel: "VOICE",
        });
      }
      navigate(`/campaigns/${id}`);
    } catch (err: any) {
      setError(id ? `The campaign was created, but its questions were not saved: ${err.message}` : err.message);
    }
  };

  const sources: Array<[Source, string]> = [
    ["text", "Write questions"],
    ["file", "Upload a file"],
    ["ai", "Let AI write them"],
  ];

  return (
    <div style={{ maxWidth: 640 }}>
      <div className="page-head">
        <h1>New campaign</h1>
      </div>

      <form className="card p-4" onSubmit={save} noValidate>
        <label className="form-label" htmlFor="campaign-name">Campaign name</label>
        <input
          id="campaign-name"
          className="form-control mb-4"
          placeholder="Tide customer feedback"
          value={name}
          onChange={(e) => setName(e.target.value)}
          disabled={Boolean(campaignId)}
          autoFocus
        />

        <fieldset className="mb-3">
          <legend className="form-label fs-6">What should the AI ask?</legend>
          {sources.map(([value, label]) => (
            <div className="form-check form-check-inline" key={value}>
              <input
                id={`source-${value}`}
                type="radio"
                className="form-check-input"
                checked={source === value}
                onChange={() => setSource(value)}
              />
              <label className="form-check-label" htmlFor={`source-${value}`}>{label}</label>
            </div>
          ))}
        </fieldset>

        {source === "text" && (
          <textarea
            className="form-control"
            rows={7}
            aria-label="Questions"
            placeholder={"1. Did you buy a detergent in the last month? (Yes / No)\n2. Which brand did you buy?\n3. Will you buy it again?"}
            value={text}
            onChange={(e) => setText(e.target.value)}
          />
        )}
        {source === "file" && (
          <input
            type="file"
            className="form-control"
            aria-label="Questions file"
            accept=".pdf,.docx,.txt,.csv,.json"
            onChange={(e) => setFile(e.target.files?.[0] || null)}
          />
        )}
        {source === "ai" && (
          <textarea
            className="form-control"
            rows={3}
            aria-label="Topic"
            placeholder="Find out if customers liked the free Tide sample and will buy it again"
            value={topic}
            onChange={(e) => setTopic(e.target.value)}
          />
        )}

        {error && (
          <div className="alert alert-danger mt-3 mb-0">
            {error} {campaignId && <Link to={`/campaigns/${campaignId}`}>Open the campaign</Link>}
          </div>
        )}

        <div className="d-flex gap-2 mt-4">
          <button className="btn btn-primary" disabled={saving}>
            {saving ? "Creating, this can take a minute..." : "Create campaign"}
          </button>
          <Link to="/campaigns" className="btn btn-outline-secondary">Cancel</Link>
        </div>
      </form>
    </div>
  );
};
