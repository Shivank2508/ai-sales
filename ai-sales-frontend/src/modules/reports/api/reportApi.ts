import { useQuery } from "@tanstack/react-query";
import { axiosInstance } from "../../../services/api/apiClient";
import { downloadCsv } from "../../../utils/csv";

export type CallResult = "completed" | "busy" | "not_interested" | "not_finished";

export interface ICallReport {
  id: string;
  startedAt: string;
  durationSeconds: number;
  campaignId: string;
  campaignName: string;
  leadName: string;
  phone: string;
  result: CallResult;
  answers: Array<{ questionId: string; order: number; question: string; answer: string }>;
  transcript: Array<{ speaker: "AI" | "Customer"; text: string }>;
}

export const RESULT_LABELS: Record<CallResult, { text: string; className: string }> = {
  completed: { text: "Completed", className: "text-bg-success" },
  busy: { text: "Busy", className: "text-bg-warning" },
  not_interested: { text: "Not interested", className: "text-bg-danger" },
  not_finished: { text: "Not finished", className: "text-bg-secondary" },
};

/** Dates are yyyy-mm-dd in the user's own time zone; both days are included. */
export interface CallReportFilter {
  campaignId?: string;
  from?: string;
  to?: string;
}

export function useCallReports(filter: CallReportFilter) {
  return useQuery({
    queryKey: ["call-reports", filter],
    queryFn: async (): Promise<{ calls: ICallReport[]; truncated: boolean }> => {
      const res = await axiosInstance.get("/api/reports/calls", {
        params: {
          campaignId: filter.campaignId || undefined,
          from: filter.from ? new Date(`${filter.from}T00:00:00`).toISOString() : undefined,
          to: filter.to ? new Date(`${filter.to}T23:59:59.999`).toISOString() : undefined,
        },
      });
      return res.data.data;
    },
    refetchOnMount: "always",
  });
}

export const formatDuration = (seconds: number) => `${Math.floor(seconds / 60)}m ${seconds % 60}s`;

/** One row per call. A single campaign gets one column per question. */
export function downloadCallReport(calls: ICallReport[], name: string): void {
  const singleCampaign = new Set(calls.map((c) => c.campaignId)).size === 1;
  const questions = new Map<string, { order: number; text: string }>();
  if (singleCampaign) {
    calls.forEach((c) =>
      c.answers.forEach((a) => questions.set(a.questionId, { order: a.order, text: a.question }))
    );
  }
  const columns = [...questions.entries()].sort((a, b) => a[1].order - b[1].order);

  const header = ["Date", "Time", "Lead", "Phone", "Campaign", "Result", "Duration"];
  const rows = calls.map((c) => {
    const date = new Date(c.startedAt);
    return [
      date.toLocaleDateString(),
      date.toLocaleTimeString(),
      c.leadName,
      c.phone,
      c.campaignName,
      RESULT_LABELS[c.result].text,
      formatDuration(c.durationSeconds),
      ...(singleCampaign
        ? columns.map(([id]) => c.answers.find((a) => a.questionId === id)?.answer || "")
        : [c.answers.map((a) => `${a.question}: ${a.answer}`).join("\n")]),
      c.transcript.map((t) => `${t.speaker}: ${t.text}`).join("\n"),
    ];
  });

  const safeName = name.replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-|-$/g, "").toLowerCase();
  downloadCsv(`call-report-${safeName}-${new Date().toISOString().slice(0, 10)}.csv`, [
    [...header, ...(singleCampaign ? columns.map(([, q]) => q.text) : ["Answers"]), "Conversation"],
    ...rows,
  ]);
}
