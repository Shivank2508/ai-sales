import { Request, Response, NextFunction } from "express";
import { TelnyxService } from "./telnyx.service";
import { LeadModel } from "../leads/lead.model";

export class TelnyxController {
    constructor(
        private readonly telnyxService = new TelnyxService()
    ) {}

    /**
     * GET /api/voice/telnyx/status
     */
    getStatus = async (req: Request, res: Response) => {
        const status = this.telnyxService.getStatus();
        return res.json({
            success: true,
            data: status,
        });
    };

    /**
     * GET /api/voice/telnyx/account
     */
    getAccount = async (req: Request, res: Response) => {
        const info = await this.telnyxService.getAccountInfo();
        return res.json({
            success: true,
            data: info,
        });
    };

    /**
     * POST /api/voice/telnyx/call
     */
    initiateCall = async (req: Request, res: Response, next: NextFunction) => {
        try {
            let { to, campaignId, leadId, conversationId, surveySessionId, customFrom } = req.body;

            if (!to && leadId) {
                const lead = await LeadModel.findById(leadId);
                if (lead?.phone) {
                    to = lead.phone;
                }
            }

            if (!to) {
                return res.status(400).json({
                    success: false,
                    message: "Destination phone number ('to') or valid leadId with phone is required",
                });
            }

            const result = await this.telnyxService.initiateCall({
                to,
                campaignId: campaignId || "",
                leadId: leadId || "",
                conversationId,
                surveySessionId,
                customFrom,
            });

            return res.json({
                success: true,
                message: result.message,
                data: result,
            });
        } catch (error: any) {
            console.error("[TelnyxController] initiateCall error:", error.message);
            return res.status(500).json({
                success: false,
                message: error.message || "Telnyx call failed",
            });
        }
    };

    /**
     * POST|GET /api/voice/telnyx/voice-webhook
     */
    voiceWebhook = async (req: Request, res: Response) => {
        try {
            const queryParams = {
                campaignId: String(req.query.campaignId || req.body?.campaignId || ""),
                leadId: String(req.query.leadId || req.body?.leadId || ""),
                conversationId: String(req.query.conversationId || req.body?.conversationId || ""),
                surveySessionId: String(req.query.surveySessionId || req.body?.surveySessionId || ""),
            };

            const texml = await this.telnyxService.handleVoiceWebhook(queryParams);
            res.type("text/xml");
            return res.send(texml);
        } catch (error: any) {
            console.error("[TelnyxController] voiceWebhook error:", error.message);
            res.type("text/xml");
            return res.send(
                `<?xml version="1.0" encoding="UTF-8"?><Response><Say voice="female" language="en-IN">Hello! Thank you for taking our call. Goodbye.</Say><Hangup/></Response>`
            );
        }
    };

    /**
     * POST /api/voice/telnyx/gather-webhook
     */
    gatherWebhook = async (req: Request, res: Response) => {
        try {
            const queryParams = {
                campaignId: String(req.query.campaignId || req.body?.campaignId || ""),
                leadId: String(req.query.leadId || req.body?.leadId || ""),
                conversationId: String(req.query.conversationId || req.body?.conversationId || ""),
                surveySessionId: String(req.query.surveySessionId || req.body?.surveySessionId || ""),
                retryCount: String(req.query.retryCount || req.body?.retryCount || "0"),
            };

            const texml = await this.telnyxService.handleGatherWebhook(req.body || {}, queryParams);
            res.type("text/xml");
            return res.send(texml);
        } catch (error: any) {
            console.error("[TelnyxController] gatherWebhook error:", error.message);
            res.type("text/xml");
            return res.send(
                `<?xml version="1.0" encoding="UTF-8"?><Response><Say voice="female" language="en-IN">Thank you for your response. Goodbye.</Say><Hangup/></Response>`
            );
        }
    };

    /**
     * POST /api/voice/telnyx/status-callback & webhook
     */
    statusCallback = async (req: Request, res: Response) => {
        try {
            const queryParams = {
                campaignId: String(req.query.campaignId || req.body?.campaignId || req.body?.data?.payload?.client_state || ""),
                leadId: String(req.query.leadId || req.body?.leadId || ""),
            };

            await this.telnyxService.handleStatusCallback(req.body || {}, queryParams);
            return res.sendStatus(200);
        } catch (error: any) {
            console.error("[TelnyxController] statusCallback error:", error.message);
            return res.sendStatus(200);
        }
    };
}
