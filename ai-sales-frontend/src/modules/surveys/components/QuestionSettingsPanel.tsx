import React from "react";
import { ISurveyQuestion, QuestionType } from "../../../types";

interface QuestionSettingsPanelProps {
  question: ISurveyQuestion;
  onChange: (updates: Partial<ISurveyQuestion>) => void;
}

export const QuestionSettingsPanel: React.FC<QuestionSettingsPanelProps> = ({
  question,
  onChange,
}) => {
  return (
    <div className="p-3 d-flex flex-column gap-3 bg-white border-start h-100 overflow-y-auto">
      {/* Header */}
      <div className="d-flex align-items-center gap-2 pb-2 border-bottom">
        <span className="fw-bold small text-dark">Answer settings</span>
      </div>

      {/* 1. Question Type Selector */}
      <div>
        <label className="form-label small fw-bold text-dark">Answer type</label>
        <select
          className="form-select form-select-sm"
          value={question.type}
          onChange={(e) => {
            const newType = e.target.value as QuestionType;
            let options = question.options;
            if (newType === QuestionType.YES_NO) {
              options = [
                { value: "yes", label: "Yes" },
                { value: "no", label: "No" },
              ];
            } else if (
              (newType === QuestionType.SINGLE_CHOICE || newType === QuestionType.MULTIPLE_CHOICE) &&
              (!options || options.length === 0)
            ) {
              options = [
                { value: "opt_1", label: "Option 1" },
                { value: "opt_2", label: "Option 2" },
              ];
            }
            onChange({ type: newType, options });
          }}
        >
          <option value={QuestionType.YES_NO}>Yes / No</option>
          <option value={QuestionType.SINGLE_CHOICE}>Choose one</option>
          <option value={QuestionType.MULTIPLE_CHOICE}>Choose several</option>
          <option value={QuestionType.RATING}>Rating</option>
          <option value={QuestionType.TEXT}>Free answer</option>
          <option value={QuestionType.NUMBER}>Number</option>
          <option value={QuestionType.DATE}>Date</option>
          {question.type === QuestionType.AI_CLASSIFICATION && (
            <option value={QuestionType.AI_CLASSIFICATION}>AI sorts the answer</option>
          )}
          {question.type === QuestionType.AI_INTENT && (
            <option value={QuestionType.AI_INTENT}>AI finds the intent</option>
          )}
        </select>
      </div>

      {/* 2. Required Toggle */}
      <div className="form-check form-switch d-flex justify-content-between align-items-center ps-0 border-bottom pb-2">
        <label className="form-check-label small fw-semibold" htmlFor="requiredSwitch">
          Must be answered
        </label>
        <input
          className="form-check-input ms-0"
          type="checkbox"
          id="requiredSwitch"
          checked={question.required}
          onChange={(e) => onChange({ required: e.target.checked })}
        />
      </div>

      {/* 3. Multiple Choice Constraints */}
      {question.type === QuestionType.MULTIPLE_CHOICE && (
        <div className="d-flex flex-column gap-2 border-bottom pb-2">
          <span className="small fw-bold text-dark">How many can be chosen</span>
          <div className="row g-2">
            <div className="col-6">
              <label className="form-label text-muted small" style={{ fontSize: "11px" }}>Min Selections</label>
              <input
                type="number"
                className="form-control form-control-sm"
                min={0}
                value={question.minSelections || 0}
                onChange={(e) => onChange({ minSelections: Number(e.target.value) })}
              />
            </div>
            <div className="col-6">
              <label className="form-label text-muted small" style={{ fontSize: "11px" }}>Max Selections</label>
              <input
                type="number"
                className="form-control form-control-sm"
                min={1}
                value={question.maxSelections || 10}
                onChange={(e) => onChange({ maxSelections: Number(e.target.value) })}
              />
            </div>
          </div>
        </div>
      )}

      {/* 4. Min/Max for Numbers */}
      {question.type === QuestionType.NUMBER && (
        <div className="d-flex flex-column gap-2 border-bottom pb-2">
          <span className="small fw-bold text-dark">Number Range</span>
          <div className="row g-2">
            <div className="col-6">
              <label className="form-label text-muted small" style={{ fontSize: "11px" }}>Min Value</label>
              <input
                type="number"
                className="form-control form-control-sm"
                value={question.minValue ?? 0}
                onChange={(e) => onChange({ minValue: Number(e.target.value) })}
              />
            </div>
            <div className="col-6">
              <label className="form-label text-muted small" style={{ fontSize: "11px" }}>Max Value</label>
              <input
                type="number"
                className="form-control form-control-sm"
                value={question.maxValue ?? 100}
                onChange={(e) => onChange({ maxValue: Number(e.target.value) })}
              />
            </div>
          </div>
        </div>
      )}

      <details>
        <summary className="small fw-semibold">More options</summary>
        <div className="d-flex flex-column gap-3 pt-3">
      {/* 5. Special Options: "Don't know" and "Prefer not to answer" */}
      <div className="d-flex flex-column gap-2">
        <span className="small fw-bold text-dark">Customer can also say</span>
        <div className="form-check">
          <input
            className="form-check-input"
            type="checkbox"
            id="allowDontKnow"
            checked={question.allowDontKnow || false}
            onChange={(e) => onChange({ allowDontKnow: e.target.checked })}
          />
          <label className="form-check-label small" htmlFor="allowDontKnow">
            "Don't know"
          </label>
        </div>
        <div className="form-check">
          <input
            className="form-check-input"
            type="checkbox"
            id="allowPreferNot"
            checked={question.allowPreferNotToAnswer || false}
            onChange={(e) => onChange({ allowPreferNotToAnswer: e.target.checked })}
          />
          <label className="form-check-label small" htmlFor="allowPreferNot">
            "Prefer not to answer"
          </label>
        </div>
      </div>

          <div>
            <label className="form-label small fw-bold text-dark" htmlFor="answerFormat">Answer format</label>
            <input
              type="text"
              id="answerFormat"
              className="form-control form-control-sm"
              value={question.expectedAnswerFormat || ""}
              onChange={(e) => onChange({ expectedAnswerFormat: e.target.value })}
            />
          </div>
        </div>
      </details>
    </div>
  );
};
