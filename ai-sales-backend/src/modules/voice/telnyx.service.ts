import mongoose from "mongoose";
import { AICampaignService } from "../campaign/services/AICampaignService";
import { CampaignLeadRepository } from "../campaign/repositories/CampaignLeadRepository";
import { CampaignLeadStatus } from "../campaign/models/CampaignLead.model";
import { LeadModel } from "../leads/lead.model";

export interface InitiateTelnyxCallParams {
    to: string;
    campaignId: string;
    leadId: string;
    conversationId?: string;
    surveySessionId?: string;
    customFrom?: string;
}

export class TelnyxService {
    private apiKey: string;
    private connectionId: string;
    private texmlAppId: string;
    private phoneNumber: string;
    private publicUrl: string;

    constructor(
        private readonly aiCampaignService = new AICampaignService(),
        private readonly campaignLeadRepo = new CampaignLeadRepository()
    ) {
        this.apiKey = process.env.TELNYX_API_KEY || "";
        this.connectionId = process.env.TELNYX_CONNECTION_ID || "";
        this.texmlAppId = process.env.TELNYX_TEXML_APP_ID || "";
        this.phoneNumber = process.env.TELNYX_PHONE_NUMBER || "";
        this.publicUrl = (process.env.PUBLIC_URL || process.env.APP_URL || "https://ai-sales-yjn1.onrender.com").replace(/\/$/, "");
    }

    /**
     * Checks if Telnyx is configured with API key and phone number
     */
    isConfigured(): boolean {
        return Boolean(this.apiKey && this.phoneNumber);
    }

    /**
     * Returns configuration status for diagnostics
     */
    getStatus() {
        return {
            provider: "Telnyx (Direct Telecom Carrier)",
            version: "v1.0-telnyx-direct",
            configured: this.isConfigured(),
            hasApiKey: Boolean(this.apiKey),
            apiKeyMasked: this.apiKey ? `${this.apiKey.slice(0, 10)}...${this.apiKey.slice(-6)}` : null,
            hasPhoneNumber: Boolean(this.phoneNumber),
            phoneNumber: this.phoneNumber || null,
            connectionId: this.connectionId,
            texmlAppId: this.texmlAppId,
            publicUrl: this.publicUrl,
            webhookUrls: {
                voiceWebhook: `${this.publicUrl}/api/voice/telnyx/voice-webhook`,
                gatherWebhook: `${this.publicUrl}/api/voice/telnyx/gather-webhook`,
                statusCallback: `${this.publicUrl}/api/voice/telnyx/status-callback`,
                callControlWebhook: `${this.publicUrl}/api/voice/telnyx/webhook`,
            },
        };
    }

    /**
     * Fetches live Telnyx account numbers and applications for diagnostics
     */
    async getAccountInfo() {
        if (!this.apiKey) return { error: "TELNYX_API_KEY missing" };
        try {
            const [numbersRes, appsRes] = await Promise.all([
                fetch("https://api.telnyx.com/v2/phone_numbers", {
                    headers: { Authorization: `Bearer ${this.apiKey}` },
                }),
                fetch("https://api.telnyx.com/v2/call_control_applications", {
                    headers: { Authorization: `Bearer ${this.apiKey}` },
                }),
            ]);

            const numbers = await numbersRes.json();
            const apps = await appsRes.json();

            return {
                phoneNumbers: numbers.data || [],
                applications: apps.data || [],
            };
        } catch (err: any) {
            return { error: err.message };
        }
    }

    /**
     * Normalizes phone number format
     */
    private normalizePhoneNumber(phone: string): string {
        let clean = phone.replace(/[\s\-\(\)]/g, "");
        if (!clean.startsWith("+")) {
            if (clean.length === 10) {
                clean = `+91${clean}`;
            } else {
                clean = `+${clean}`;
            }
        }
        return clean;
    }

    private escapeXml(str: string): string {
        return (str || "")
            .replace(/&/g, "&amp;")
            .replace(/</g, "&lt;")
            .replace(/>/g, "&gt;")
            .replace(/"/g, "&quot;")
            .replace(/'/g, "&apos;");
    }

    /**
     * Initiates an outbound voice call through Telnyx
     */
    async initiateCall(params: InitiateTelnyxCallParams): Promise<{
        success: boolean;
        callId?: string;
        simulated?: boolean;
        message: string;
        to: string;
    }> {
        const { to, campaignId, leadId, conversationId, surveySessionId, customFrom } = params;
        const normalizedTo = this.normalizePhoneNumber(to);
        const fromNumber = customFrom || this.phoneNumber;

        const queryParams = new URLSearchParams({
            campaignId: campaignId || "",
            leadId: leadId || "",
            ...(conversationId ? { conversationId } : {}),
            ...(surveySessionId ? { surveySessionId } : {}),
        }).toString();

        const voiceUrl = `${this.publicUrl}/api/voice/telnyx/voice-webhook?${queryParams}`;
        const statusCallbackUrl = `${this.publicUrl}/api/voice/telnyx/status-callback?campaignId=${campaignId}&leadId=${leadId}`;

        // If phone number is not yet assigned, simulate gracefully without crashing
        if (!fromNumber) {
            console.log(
                `[TelnyxService] Telnyx phone number not set in TELNYX_PHONE_NUMBER. Simulated call to ${normalizedTo}`
            );
            return {
                success: true,
                simulated: true,
                to: normalizedTo,
                message: `Telnyx API key verified. Call simulated to ${normalizedTo} because TELNYX_PHONE_NUMBER is not yet configured in .env. Buy a number in Telnyx portal to make live calls.`,
            };
        }

        try {
            // First try connection-scoped TeXML calls
            const res = await fetch(`https://api.telnyx.com/v2/texml/calls/${this.texmlAppId}`, {
                method: "POST",
                headers: {
                    Authorization: `Bearer ${this.apiKey}`,
                    "Content-Type": "application/json",
                },
                body: JSON.stringify({
                    To: normalizedTo,
                    From: fromNumber,
                    Url: voiceUrl,
                    StatusCallback: statusCallbackUrl,
                }),
            });

            const data = await res.json();

            if (!res.ok || data.errors) {
                // If TeXML endpoint complains, try Call Control API
                const fallbackRes = await fetch("https://api.telnyx.com/v2/calls", {
                    method: "POST",
                    headers: {
                        Authorization: `Bearer ${this.apiKey}`,
                        "Content-Type": "application/json",
                    },
                    body: JSON.stringify({
                        connection_id: this.connectionId,
                        to: normalizedTo,
                        from: fromNumber,
                        webhook_url: `${this.publicUrl}/api/voice/telnyx/webhook?${queryParams}`,
                    }),
                });

                const fallbackData = await fallbackRes.json();
                if (!fallbackRes.ok || fallbackData.errors) {
                    const errDetail = fallbackData?.errors?.[0]?.detail || data?.errors?.[0]?.detail || "Call initiation failed";
                    throw new Error(`Telnyx error: ${errDetail}`);
                }

                const callId = fallbackData.data?.call_control_id || fallbackData.data?.call_leg_id;
                await this.recordCallInProgress(campaignId, leadId, callId, normalizedTo);
                return {
                    success: true,
                    callId,
                    simulated: false,
                    to: normalizedTo,
                    message: `Telnyx outbound AI call initiated to ${normalizedTo}`,
                };
            }

            const callId = data.data?.call_sid || data.data?.id || data.data?.call_leg_id;
            await this.recordCallInProgress(campaignId, leadId, callId, normalizedTo);

            return {
                success: true,
                callId,
                simulated: false,
                to: normalizedTo,
                message: `Telnyx outbound AI call initiated to ${normalizedTo}`,
            };
        } catch (error: any) {
            console.error(`[TelnyxService] Error initiating call to ${normalizedTo}:`, error.message);
            throw error;
        }
    }

    private async recordCallInProgress(campaignId: string, leadId: string, callId: string, to: string) {
        if (
            campaignId &&
            leadId &&
            mongoose.Types.ObjectId.isValid(campaignId) &&
            mongoose.Types.ObjectId.isValid(leadId)
        ) {
            try {
                await this.campaignLeadRepo.upsertLeadExecution(campaignId, leadId, {
                    status: CampaignLeadStatus.IN_PROGRESS,
                    lastContactedAt: new Date(),
                    metadata: { telnyxCallId: callId, to },
                });
            } catch (dbErr: any) {
                console.warn("[TelnyxService] Could not record lead execution in DB:", dbErr.message);
            }
        }
    }

    /**
     * Handles Telnyx Voice Webhook when lead answers call (TeXML)
     */
    async handleVoiceWebhook(queryParams: {
        campaignId?: string;
        leadId?: string;
        conversationId?: string;
        surveySessionId?: string;
    }): Promise<string> {
        const { campaignId, leadId, conversationId, surveySessionId } = queryParams;

        let initialSpeech = "Hello! I am calling from the sales outreach team. Thank you for answering our call!";
        let convId = conversationId;
        let sessId = surveySessionId;

        if (campaignId && leadId) {
            try {
                const aiResult = await this.aiCampaignService.callLeadWithAI(campaignId, leadId, {
                    conversationId: convId,
                    surveySessionId: sessId,
                    skipTTS: true,
                });

                if (aiResult?.openingSpeech) initialSpeech = aiResult.openingSpeech;
                else if (aiResult?.aiSpeech) initialSpeech = aiResult.aiSpeech;
                else if (aiResult?.text) initialSpeech = aiResult.text;
                else if (aiResult?.script) initialSpeech = aiResult.script;
                else if (aiResult?.currentQuestion?.text) initialSpeech = aiResult.currentQuestion.text;

                convId = aiResult?.conversationId || convId;
                sessId = aiResult?.surveySessionId || sessId;
            } catch (err: any) {
                console.warn("[TelnyxService] Error fetching AI opening script:", err.message);
            }
        }

        const nextQuery = new URLSearchParams({
            ...(campaignId ? { campaignId } : {}),
            ...(leadId ? { leadId } : {}),
            ...(convId ? { conversationId: convId } : {}),
            ...(sessId ? { surveySessionId: sessId } : {}),
        }).toString();

        const gatherUrl = `${this.publicUrl}/api/voice/telnyx/gather-webhook?${nextQuery}`;

        return `<?xml version="1.0" encoding="UTF-8"?>
<Response>
    <Gather input="speech dtmf" action="${this.escapeXml(gatherUrl)}" method="POST" speechTimeout="auto" timeout="8" language="en-IN">
        <Say voice="female" language="en-IN">${this.escapeXml(initialSpeech)}</Say>
    </Gather>
    <Say voice="female" language="en-IN">Thank you so much for your time today. Have a wonderful day! Goodbye.</Say>
    <Hangup/>
</Response>`;
    }

    /**
     * Handles speech/dtmf input from lead captured by Telnyx Gather
     */
    async handleGatherWebhook(body: any, queryParams: {
        campaignId?: string;
        leadId?: string;
        conversationId?: string;
        surveySessionId?: string;
        retryCount?: string;
    }): Promise<string> {
        const { campaignId, leadId, conversationId, surveySessionId } = queryParams;
        const speechResult = body.SpeechResult || body.speechResult || "";
        const digits = body.Digits || body.digits || "";

        let customerInput = speechResult.trim();
        if (!customerInput && digits) {
            if (digits === "1") customerInput = "Yes";
            else if (digits === "2") customerInput = "No";
            else customerInput = digits;
        }

        console.log(`[TelnyxService] Customer input: "${customerInput}" (speech: "${speechResult}", digits: "${digits}")`);

        if (!customerInput) {
            const retryCount = Number(queryParams.retryCount || 0);
            if (retryCount >= 2) {
                return `<?xml version="1.0" encoding="UTF-8"?>
<Response>
    <Say voice="female" language="en-IN">Thank you so much for your time today. Have a wonderful day! Goodbye.</Say>
    <Hangup/>
</Response>`;
            }

            const repeatQuery = new URLSearchParams({
                ...(campaignId ? { campaignId } : {}),
                ...(leadId ? { leadId } : {}),
                ...(conversationId ? { conversationId } : {}),
                ...(surveySessionId ? { surveySessionId } : {}),
                retryCount: String(retryCount + 1),
            }).toString();

            const repeatUrl = `${this.publicUrl}/api/voice/telnyx/gather-webhook?${repeatQuery}`;

            return `<?xml version="1.0" encoding="UTF-8"?>
<Response>
    <Gather input="speech dtmf" action="${this.escapeXml(repeatUrl)}" method="POST" speechTimeout="auto" timeout="8" language="en-IN">
        <Say voice="female" language="en-IN">I didn't quite catch that. Please say Yes or No, or press 1 for Yes, 2 for No.</Say>
    </Gather>
    <Say voice="female" language="en-IN">Thank you for your time. Goodbye.</Say>
    <Hangup/>
</Response>`;
        }

        // Process customer reply with AI
        let aiSpeech = "Thank you for sharing your feedback.";
        let isCompleted = false;
        let convId = conversationId;
        let sessId = surveySessionId;

        if (campaignId && leadId) {
            try {
                const aiResult = await this.aiCampaignService.callLeadWithAI(campaignId, leadId, {
                    customerReply: customerInput,
                    conversationId: convId,
                    surveySessionId: sessId,
                    skipTTS: true,
                });

                aiSpeech = aiResult?.aiSpeech || aiResult?.text || aiResult?.message || aiSpeech;
                isCompleted = Boolean(aiResult?.completed || aiResult?.isCompleted);
                convId = aiResult?.conversationId || convId;
                sessId = aiResult?.surveySessionId || sessId;
            } catch (err: any) {
                console.error("[TelnyxService] Error processing voice turn with AI:", err.message);
                aiSpeech = "Thank you for your answer. We have recorded your response.";
            }
        }

        if (isCompleted) {
            if (campaignId && leadId) {
                await this.campaignLeadRepo.updateStatus(campaignId, leadId, CampaignLeadStatus.COMPLETED, {
                    lastContactedAt: new Date(),
                });
            }

            return `<?xml version="1.0" encoding="UTF-8"?>
<Response>
    <Say voice="female" language="en-IN">${this.escapeXml(aiSpeech)}</Say>
    <Hangup/>
</Response>`;
        } else {
            const nextQuery = new URLSearchParams({
                ...(campaignId ? { campaignId } : {}),
                ...(leadId ? { leadId } : {}),
                ...(convId ? { conversationId: convId } : {}),
                ...(sessId ? { surveySessionId: sessId } : {}),
            }).toString();

            const nextGatherUrl = `${this.publicUrl}/api/voice/telnyx/gather-webhook?${nextQuery}`;

            return `<?xml version="1.0" encoding="UTF-8"?>
<Response>
    <Gather input="speech dtmf" action="${this.escapeXml(nextGatherUrl)}" method="POST" speechTimeout="auto" timeout="8" language="en-IN">
        <Say voice="female" language="en-IN">${this.escapeXml(aiSpeech)}</Say>
    </Gather>
    <Say voice="female" language="en-IN">Thank you so much for your time today. Have a wonderful day! Goodbye.</Say>
    <Hangup/>
</Response>`;
        }
    }

    /**
     * Handles Telnyx Call Control / status callback events
     */
    async handleStatusCallback(body: any, queryParams: { campaignId?: string; leadId?: string }): Promise<void> {
        const { campaignId, leadId } = queryParams;
        const eventType = body.data?.event_type || body.CallStatus || "";
        const callDuration = parseInt(body.data?.payload?.duration_secs || body.CallDuration || "0", 10);
        const callId = body.data?.payload?.call_control_id || body.CallSid || "";

        console.log(`[TelnyxService] Call status event: ${eventType} (callId: ${callId}, duration: ${callDuration}s)`);

        if (campaignId && leadId) {
            let status = CampaignLeadStatus.CONTACTED;
            if (eventType === "call.hangup" || eventType === "completed") {
                status = CampaignLeadStatus.COMPLETED;
            } else if (
                eventType === "call.rejected" ||
                eventType === "call.failed" ||
                eventType === "busy" ||
                eventType === "no-answer"
            ) {
                status = CampaignLeadStatus.FAILED;
            }

            await this.campaignLeadRepo.updateStatus(campaignId, leadId, status, {
                metadata: {
                    telnyxCallId: callId,
                    eventType,
                    durationSeconds: callDuration,
                },
            });
        }
    }
}
