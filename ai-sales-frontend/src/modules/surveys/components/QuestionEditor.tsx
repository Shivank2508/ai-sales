import React, { useRef } from "react";
import { IQuestionOption, ISurveyQuestion, QuestionType } from "../../../types";
import {
  Plus,
  Trash2,
  GripVertical,
  Star,
  CircleDot,
  CheckSquare,
  ToggleLeft,
  MessageSquare,
  Hash,
  Calendar,
  Sparkles,
  Bot,
  HelpCircle,
} from "lucide-react";

interface QuestionEditorProps {
  question: ISurveyQuestion;
  onChange: (updates: Partial<ISurveyQuestion>) => void;
}

export const QuestionEditor: React.FC<QuestionEditorProps> = ({
  question,
  onChange,
}) => {
  const options = question.options || [];
  // True while editing an option whose hidden value should follow its label.
  const valueFollowsLabel = useRef(false);

  const handleAddOption = () => {
    const nextIdx = options.length + 1;
    const newOpt: IQuestionOption = {
      value: `opt_${Date.now().toString().slice(-4)}`,
      label: `Option ${nextIdx}`,
    };
    onChange({ options: [...options, newOpt] });
  };

  const handleUpdateOption = (index: number, field: "label" | "value", val: string) => {
    const updated = [...options];
    updated[index] = { ...updated[index], [field]: val };
    if (field === "label" && valueFollowsLabel.current) {
      const slug = val.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "");
      const taken = updated.some((opt, idx) => idx !== index && opt.value === slug);
      updated[index].value = !slug ? `opt_${index + 1}` : taken ? `${slug}_${index + 1}` : slug;
    }
    onChange({ options: updated });
  };

  const handleRemoveOption = (index: number) => {
    onChange({ options: options.filter((_, idx) => idx !== index) });
  };

  return (
    <div className="p-4 d-flex flex-column gap-4 bg-white h-100 overflow-y-auto">
      {/* Question Prompt Text Input */}
      <div>
        <label className="form-label small fw-bold text-dark d-flex justify-content-between">
          <span>Question the AI asks</span>
        </label>
        <textarea
          className="form-control"
          rows={3}
          placeholder="e.g. Do you remember purchasing a Gillette Guard razor?"
          value={question.text}
          onChange={(e) => onChange({ text: e.target.value })}
          style={{ fontSize: "15px", fontWeight: 600 }}
        />
      </div>

      {/* Dynamic Type Specific Content */}
      <div className="card border bg-light-subtle p-3">
        <div className="d-flex justify-content-between align-items-center mb-3">
          <span className="fw-bold small text-dark d-flex align-items-center gap-1">
            <span>Answers</span>
          </span>
        </div>

        {/* 1. SINGLE & MULTIPLE CHOICE */}
        {(question.type === QuestionType.SINGLE_CHOICE ||
          question.type === QuestionType.MULTIPLE_CHOICE) && (
          <div className="d-flex flex-column gap-2">
            <div className="d-flex justify-content-between align-items-center mb-1">
              <span className="text-secondary small fw-semibold">{options.length} choices</span>
              <button
                type="button"
                className="btn btn-outline-primary btn-sm py-1 px-2 d-flex align-items-center gap-1"
                onClick={handleAddOption}
                style={{ fontSize: "12px" }}
              >
                <Plus size={13} />
                <span>Add choice</span>
              </button>
            </div>

            {options.map((opt, idx) => (
              <div key={idx} className="d-flex align-items-center gap-2">
                <span className="text-muted small fw-bold" style={{ width: "20px" }}>
                  {idx + 1}.
                </span>
                <input
                  type="text"
                  className="form-control form-control-sm"
                  placeholder="Choice"
                  value={opt.label}
                  onFocus={() => {
                    valueFollowsLabel.current = !opt.value || opt.value.startsWith("opt_");
                  }}
                  onChange={(e) => handleUpdateOption(idx, "label", e.target.value)}
                />
                <button
                  type="button"
                  className="btn btn-outline-danger btn-sm p-1"
                  disabled={options.length <= 2}
                  onClick={() => handleRemoveOption(idx)}
                  title="Delete choice"
                >
                  <Trash2 size={13} />
                </button>
              </div>
            ))}
          </div>
        )}

        {/* 2. YES / NO */}
        {question.type === QuestionType.YES_NO && (
          <div className="d-flex flex-column gap-2">
            <span className="text-secondary small">The customer answers yes or no.</span>
            <div className="d-flex gap-3">
              <div className="p-3 border rounded-3 bg-white flex-grow-1 text-center fw-bold text-success">
                Yes
              </div>
              <div className="p-3 border rounded-3 bg-white flex-grow-1 text-center fw-bold text-danger">
                No
              </div>
            </div>
          </div>
        )}

        {/* 3. RATING SCALE */}
        {question.type === QuestionType.RATING && (
          <div className="d-flex flex-column gap-2">
            <span className="text-secondary small">The customer gives a rating.</span>
            <div className="d-flex justify-content-center gap-2 py-2">
              {[1, 2, 3, 4, 5].map((score) => (
                <div
                  key={score}
                  className="rounded-circle border bg-white p-3 d-flex align-items-center justify-content-center fw-bold text-primary shadow-xs"
                  style={{ width: "42px", height: "42px" }}
                >
                  {score}
                </div>
              ))}
            </div>
          </div>
        )}

        {/* 4. TEXT / OPEN-ENDED */}
        {question.type === QuestionType.TEXT && (
          <div className="d-flex flex-column gap-2">
            <span className="text-secondary small">The customer answers in their own words.</span>
          </div>
        )}

        {/* 5. NUMBER */}
        {question.type === QuestionType.NUMBER && (
          <div className="d-flex flex-column gap-2">
            <span className="text-secondary small">The customer says a number.</span>
            <input type="number" className="form-control form-control-sm" placeholder="e.g. 25" disabled />
          </div>
        )}

        {/* 6. AI CLASSIFICATION / INTENT */}
        {(question.type === QuestionType.AI_CLASSIFICATION || question.type === QuestionType.AI_INTENT) && (
          <div className="d-flex flex-column gap-2">
            <div className="d-flex align-items-center gap-1 text-purple fw-bold small">
              <Bot size={16} />
              <span>Zero-Shot AI Intent Classification</span>
            </div>
            <p className="text-secondary small mb-0">
              The AI conversational model will categorize speech into positive, negative, or custom defined intent tags.
            </p>
          </div>
        )}
      </div>

      <details>
        <summary className="small fw-semibold">More options</summary>
        <div className="d-flex flex-column gap-3 pt-3">
          <div>
            <label className="form-label small" htmlFor="questionNote">Note about this question</label>
            <input
              type="text"
              id="questionNote"
              className="form-control form-control-sm"
              value={question.description || ""}
              onChange={(e) => onChange({ description: e.target.value })}
            />
          </div>
          <div>
            <label className="form-label small" htmlFor="aiInstructions">Extra instructions for the AI</label>
            <textarea
              id="aiInstructions"
              className="form-control form-control-sm"
              rows={2}
              value={question.aiExtractionInstructions || ""}
              onChange={(e) => onChange({ aiExtractionInstructions: e.target.value })}
            />
          </div>
        </div>
      </details>
    </div>
  );
};
