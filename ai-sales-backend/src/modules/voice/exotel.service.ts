import mongoose from "mongoose";
import { AICampaignService } from "../campaign/services/AICampaignService";
import { CampaignLeadRepository } from "../campaign/repositories/CampaignLeadRepository";
import { CampaignLeadStatus } from "../campaign/models/CampaignLead.model";
import { LeadModel } from "../leads/lead.model";

export interface InitiateExotelCallParams {
    to: string;
    campaignId: string;
    leadId: string;
    conversationId?: string;
    surveySessionId?: string;
    customCallerId?: string;
}

export class ExotelService {
    private accountSid: string;
    private apiKey: string;
    private apiToken: string;
    private callerId: string;
    private appId?: string;
    private subdomain: string;
    private publicUrl: string;

    constructor(
        private readonly aiCampaignService = new AICampaignService(),
        private readonly campaignLeadRepo = new CampaignLeadRepository()
    ) {
        this.accountSid = process.env.EXOTEL_ACCOUNT_SID || "";
        this.apiKey = process.env.EXOTEL_API_KEY || "";
        this.apiToken = process.env.EXOTEL_API_TOKEN || "";
        this.callerId = process.env.EXOTEL_CALLER_ID || "";
        this.appId = process.env.EXOTEL_APP_ID || "";
        this.subdomain = process.env.EXOTEL_SUBDOMAIN || "api.exotel.com";
        this.publicUrl = (process.env.PUBLIC_URL || process.env.APP_URL || "https://ai-sales-yjn1.onrender.com").replace(/\/$/, "");
    }

    /**
     * Checks if Exotel is fully configured with required credentials
     */
    isConfigured(): boolean {
        return Boolean(this.accountSid && this.apiKey && this.apiToken && this.callerId);
    }

    /**
     * Returns configuration status for diagnostics & Settings UI
     */
    getStatus() {
        return {
            provider: "Exotel (Indian Cloud Telephony)",
            version: "v1.0-exotel-india",
            configured: this.isConfigured(),
            hasAccountSid: Boolean(this.accountSid),
            accountSid: this.accountSid || null,
            hasApiKey: Boolean(this.apiKey),
            apiKeyMasked: this.apiKey ? `${this.apiKey.slice(0, 4)}...${this.apiKey.slice(-4)}` : null,
            hasApiToken: Boolean(this.apiToken),
            apiTokenMasked: this.apiToken ? `${this.apiToken.slice(0, 6)}...${this.apiToken.slice(-6)}` : null,
            hasCallerId: Boolean(this.callerId),
            callerId: this.callerId || null,
            appId: this.appId || null,
            subdomain: this.subdomain,
            publicUrl: this.publicUrl,
            webhookUrls: {
                passthruUrl: `${this.publicUrl}/api/voice/exotel/passthru`,
                gatherUrl: `${this.publicUrl}/api/voice/exotel/gather`,
                statusCallback: `${this.publicUrl}/api/voice/exotel/status-callback`,
            },
        };
    }

    /**
     * Normalizes Indian phone numbers (e.g. 09876543210 or +919876543210)
     */
    private normalizePhoneNumber(phone: string): string {
        let clean = phone.replace(/[\s\-\(\)]/g, "");
        if (!clean.startsWith("+") && !clean.startsWith("0")) {
            if (clean.length === 10) {
                clean = `0${clean}`; // Exotel standard Indian format with leading 0 or +91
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
     * Initiates an outbound voice call to an Indian lead via Exotel
     */
    async initiateCall(params: InitiateExotelCallParams): Promise<{
        success: boolean;
        callSid?: string;
        simulated?: boolean;
        message: string;
        to: string;
    }> {
        const { to, campaignId, leadId, conversationId, surveySessionId, customCallerId } = params;
        const normalizedTo = this.normalizePhoneNumber(to);
        const fromCallerId = customCallerId || this.callerId;

        const queryParams = new URLSearchParams({
            campaignId: campaignId || "",
            leadId: leadId || "",
            ...(conversationId ? { conversationId } : {}),
            ...(surveySessionId ? { surveySessionId } : {}),
        }).toString();

        const statusCallbackUrl = `${this.publicUrl}/api/voice/exotel/status-callback?${queryParams}`;

        // If credentials are still pending, run safely in simulation mode
        if (!this.isConfigured()) {
            console.log(
                `[ExotelService] Exotel credentials pending (hasSid: ${Boolean(this.accountSid)}, hasKey: ${Boolean(this.apiKey)}, hasCallerId: ${Boolean(this.callerId)}). Simulated call to ${normalizedTo}`
            );
            return {
                success: true,
                simulated: true,
                to: normalizedTo,
                message: `Exotel token saved. Call simulated for ${normalizedTo} because EXOTEL_ACCOUNT_SID, EXOTEL_API_KEY, or EXOTEL_CALLER_ID are not yet in .env. Enter these to make live calls.`,
            };
        }

        try {
            const authHeader = "Basic " + Buffer.from(`${this.apiKey}:${this.apiToken}`).toString("base64");
            const endpoint = `https://${this.subdomain}/v1/Accounts/${this.accountSid}/Calls/connect.json`;

            const formBody = new URLSearchParams();
            formBody.append("From", normalizedTo);
            formBody.append("CallerId", fromCallerId);
            formBody.append("CallType", "trans");
            formBody.append("StatusCallback", statusCallbackUrl);
            formBody.append("CustomField", queryParams);

            if (this.appId) {
                // If an Exotel Applet flow ID is specified
                formBody.append("Url", `http://my.exotel.com/${this.accountSid}/exoml/start_voice/${this.appId}`);
            } else {
                // Connect to destination number with caller ID displayed
                formBody.append("To", normalizedTo);
            }

            const res = await fetch(endpoint, {
                method: "POST",
                headers: {
                    Authorization: authHeader,
                    "Content-Type": "application/x-www-form-urlencoded",
                },
                body: formBody.toString(),
            });

            const data: any = await res.json();

            if (!res.ok || data.RestException) {
                const errMsg = data.RestException?.Message || `Exotel API error (HTTP ${res.status})`;
                if (errMsg.includes("KYC compliant")) {
                    throw new Error("Exotel KYC Verification Pending: Your credentials and Indian number (09513886363) are successfully verified. Please complete your basic KYC in the Exotel dashboard to activate outbound calling.");
                }
                throw new Error(errMsg);
            }

            const callSid = data.Call?.Sid || data.Call?.sid || data.sid || "";
            await this.recordCallInProgress(campaignId, leadId, callSid, normalizedTo);

            return {
                success: true,
                callSid,
                simulated: false,
                to: normalizedTo,
                message: `Exotel outbound Indian voice call initiated to ${normalizedTo}`,
            };
        } catch (error: any) {
            console.error(`[ExotelService] Error dialing ${normalizedTo}:`, error.message);
            throw error;
        }
    }

    private async recordCallInProgress(campaignId: string, leadId: string, callSid: string, to: string) {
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
                    metadata: { exotelCallSid: callSid, to },
                });
            } catch (dbErr: any) {
                console.warn("[ExotelService] Could not record lead execution in DB:", dbErr.message);
            }
        }
    }

    /**
     * Handles Exotel Passthru Applet webhook when customer answers call
     */
    async handlePassthruWebhook(queryParams: {
        campaignId?: string;
        leadId?: string;
        conversationId?: string;
        surveySessionId?: string;
    }): Promise<string> {
        const { campaignId, leadId, conversationId, surveySessionId } = queryParams;

        let initialSpeech = "Namaste! Main AI sales team se bol rahi hoon. Baat karne ke liye dhanyavaad.";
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
                console.warn("[ExotelService] Error fetching AI opening script:", err.message);
            }
        }

        const nextQuery = new URLSearchParams({
            ...(campaignId ? { campaignId } : {}),
            ...(leadId ? { leadId } : {}),
            ...(convId ? { conversationId: convId } : {}),
            ...(sessId ? { surveySessionId: sessId } : {}),
        }).toString();

        const gatherUrl = `${this.publicUrl}/api/voice/exotel/gather?${nextQuery}`;

        // Return ExoML (Exotel's XML dialect)
        return `<?xml version="1.0" encoding="UTF-8"?>
<Response>
    <GetDigits finishOnKey="#" numDigits="1" timeout="8" action="${this.escapeXml(gatherUrl)}" method="POST">
        <Say voice="female" language="hi-IN">${this.escapeXml(initialSpeech)}</Say>
    </GetDigits>
    <Say voice="female" language="hi-IN">Aapke samay ke liye bahut dhanyavaad. Alvida!</Say>
    <Hangup/>
</Response>`;
    }

    /**
     * Handles customer digits/speech input captured by Exotel GetDigits
     */
    async handleGatherWebhook(body: any, queryParams: {
        campaignId?: string;
        leadId?: string;
        conversationId?: string;
        surveySessionId?: string;
    }): Promise<string> {
        const { campaignId, leadId, conversationId, surveySessionId } = queryParams;
        const digits = body.Digits || body.digits || "";

        let customerInput = digits.trim();
        if (digits === "1") customerInput = "Yes";
        else if (digits === "2") customerInput = "No";

        console.log(`[ExotelService] Lead input received: "${customerInput}" (digits: "${digits}")`);

        let aiSpeech = "Thank you for sharing your feedback.";
        let isCompleted = false;
        let convId = conversationId;
        let sessId = surveySessionId;

        if (campaignId && leadId) {
            try {
                const aiResult = await this.aiCampaignService.callLeadWithAI(campaignId, leadId, {
                    customerReply: customerInput || "Haan",
                    conversationId: convId,
                    surveySessionId: sessId,
                    skipTTS: true,
                });

                aiSpeech = aiResult?.aiSpeech || aiResult?.text || aiResult?.message || aiSpeech;
                isCompleted = Boolean(aiResult?.completed || aiResult?.isCompleted);
                convId = aiResult?.conversationId || convId;
                sessId = aiResult?.surveySessionId || sessId;
            } catch (err: any) {
                console.error("[ExotelService] Error processing AI turn:", err.message);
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
    <Say voice="female" language="hi-IN">${this.escapeXml(aiSpeech)}</Say>
    <Hangup/>
</Response>`;
        } else {
            const nextQuery = new URLSearchParams({
                ...(campaignId ? { campaignId } : {}),
                ...(leadId ? { leadId } : {}),
                ...(convId ? { conversationId: convId } : {}),
                ...(sessId ? { surveySessionId: sessId } : {}),
            }).toString();

            const nextGatherUrl = `${this.publicUrl}/api/voice/exotel/gather?${nextQuery}`;

            return `<?xml version="1.0" encoding="UTF-8"?>
<Response>
    <GetDigits finishOnKey="#" numDigits="1" timeout="8" action="${this.escapeXml(nextGatherUrl)}" method="POST">
        <Say voice="female" language="hi-IN">${this.escapeXml(aiSpeech)}</Say>
    </GetDigits>
    <Say voice="female" language="hi-IN">Aapke samay ke liye bahut dhanyavaad. Alvida!</Say>
    <Hangup/>
</Response>`;
        }
    }

    /**
     * Handles Exotel StatusCallback webhook
     */
    async handleStatusCallback(body: any, queryParams: { campaignId?: string; leadId?: string }): Promise<void> {
        const { campaignId, leadId } = queryParams;
        const status = body.Status || body.CallStatus || "";
        const duration = parseInt(body.RecordingDuration || body.Legs?.[0]?.Duration || body.Duration || "0", 10);
        const callSid = body.CallSid || body.Sid || "";

        console.log(`[ExotelService] Call status update: ${status} (sid: ${callSid}, duration: ${duration}s)`);

        if (campaignId && leadId) {
            let leadStatus = CampaignLeadStatus.CONTACTED;
            if (status === "completed") {
                leadStatus = CampaignLeadStatus.COMPLETED;
            } else if (status === "busy" || status === "no-answer" || status === "failed") {
                leadStatus = CampaignLeadStatus.FAILED;
            }

            await this.campaignLeadRepo.updateStatus(campaignId, leadId, leadStatus, {
                metadata: {
                    exotelCallSid: callSid,
                    callStatus: status,
                    durationSeconds: duration,
                },
            });
        }
    }
}
