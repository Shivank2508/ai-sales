import mongoose from "mongoose";
import { CampaignModel } from "../campaign/models/Campaign.model";
import { ConversationModel } from "../chat/chat.model";
import { LeadModel } from "../leads/lead.model";
import { SurveyQuestionModel } from "../survey/models/SurveyQuestion.model";
import { SurveyResponseModel, SurveyResponseStatus } from "../survey/models/SurveyResponse.model";

const MAX_CALLS = 1000;

export type CallResult = "completed" | "busy" | "not_interested" | "not_finished";

export interface CallReportRow {
    id: string;
    startedAt: Date;
    durationSeconds: number;
    campaignId: string;
    campaignName: string;
    leadName: string;
    phone: string;
    result: CallResult;
    answers: Array<{ questionId: string; order: number; question: string; answer: string }>;
    transcript: Array<{ speaker: "AI" | "Customer"; text: string }>;
}

export interface CallReportFilter {
    campaignId?: string;
    from?: Date;
    to?: Date;
}

export class CallReportService {
    /** Newest first. `truncated` is true when more calls match than are returned. */
    async getCalls(filter: CallReportFilter): Promise<{ calls: CallReportRow[]; truncated: boolean }> {
        // A conversation is only attached to a session when it was an actual call
        const query: Record<string, any> = { conversationId: { $exists: true, $ne: null } };
        if (filter.campaignId) query.campaignId = new mongoose.Types.ObjectId(filter.campaignId);
        if (filter.from || filter.to) {
            query.startedAt = {
                ...(filter.from ? { $gte: filter.from } : {}),
                ...(filter.to ? { $lte: filter.to } : {}),
            };
        }

        const found: any[] = await SurveyResponseModel.find(query)
            .sort({ startedAt: -1 })
            .limit(MAX_CALLS + 1)
            .lean();
        const sessions = found.slice(0, MAX_CALLS);

        const ids = (key: string) => [...new Set(sessions.map((s) => s[key]?.toString()).filter(Boolean))];
        const [campaigns, leads, conversations, questions]: [any[], any[], any[], any[]] = await Promise.all([
            CampaignModel.find({ _id: { $in: ids("campaignId") } }).select("name").lean(),
            LeadModel.find({ _id: { $in: ids("leadId") } }).select("firstName lastName phone").lean(),
            ConversationModel.find({ _id: { $in: ids("conversationId") } }).select("messages channel").lean(),
            SurveyQuestionModel.find({ surveyId: { $in: ids("surveyId") } }).lean(),
        ]);

        const byId = (docs: any[]) => new Map(docs.map((d) => [d._id.toString(), d]));
        const campaignById = byId(campaigns);
        const leadById = byId(leads);
        const conversationById = byId(conversations);
        const questionByKey = new Map(questions.map((q) => [`${q.surveyId}:${q.questionId}`, q]));

        const calls = sessions
            .filter((s) => conversationById.get(s.conversationId.toString())?.channel !== "CHAT")
            .map((s) => this.toRow(
                s,
                campaignById.get(s.campaignId?.toString()),
                leadById.get(s.leadId?.toString()),
                conversationById.get(s.conversationId.toString()),
                questionByKey
            ));

        return { calls, truncated: found.length > MAX_CALLS };
    }

    private toRow(session: any, campaign: any, lead: any, conversation: any, questionByKey: Map<string, any>): CallReportRow {
        const messages: any[] = conversation?.messages || [];
        const lastMessageAt = messages[messages.length - 1]?.createdAt;
        const endedAt = lastMessageAt || session.completedAt || session.startedAt;

        return {
            id: session._id.toString(),
            startedAt: session.startedAt,
            durationSeconds: Math.max(
                0,
                Math.round((new Date(endedAt).getTime() - new Date(session.startedAt).getTime()) / 1000)
            ),
            campaignId: session.campaignId?.toString() || "",
            campaignName: campaign?.name || "Deleted campaign",
            leadName: [lead?.firstName, lead?.lastName].filter(Boolean).join(" ") || "Deleted lead",
            phone: lead?.phone || "",
            result: this.toResult(session),
            answers: (session.answers || [])
                .map((answer: any) => {
                    const question = questionByKey.get(`${session.surveyId}:${answer.questionId}`);
                    return {
                        questionId: answer.questionId,
                        order: question?.order ?? 999,
                        question: question?.text || "Deleted question",
                        answer: answer.skipped ? "Skipped" : this.answerText(answer, question),
                    };
                })
                .sort((a: any, b: any) => a.order - b.order),
            transcript: messages.map((m) => ({
                speaker: m.role === "USER" ? "Customer" : "AI",
                text: m.content,
            })),
        };
    }

    private toResult(session: any): CallResult {
        if (session.status === SurveyResponseStatus.COMPLETED) return "completed";
        if (session.status === SurveyResponseStatus.ABANDONED) {
            const reason = String(session.metadata?.abandonReason || "");
            if (/busy|callback/i.test(reason)) return "busy";
            if (/opted out|not interested/i.test(reason)) return "not_interested";
        }
        return "not_finished";
    }

    /** Prefers the readable option label over internal values such as "not_affordable". */
    private answerText(answer: any, question: any): string {
        const value = answer.normalizedAnswer ?? answer.rawAnswer ?? "";
        const label = (v: any) => {
            const option = question?.options?.find((o: any) => o.value === v);
            const text = option ? option.label.replace(/^[a-z][.)]\s*/i, "").split(/\s+[–-]\s+/)[0] : String(v);
            return option ? text : text.replace(/_/g, " ");
        };
        return Array.isArray(value) ? value.map(label).join(", ") : label(value);
    }
}
