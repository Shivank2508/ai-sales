import { Request, Response, NextFunction } from "express";
import { ExotelService } from "./exotel.service";
import { LeadModel } from "../leads/lead.model";
import { CampaignModel } from "../campaign/models/Campaign.model";

export class ExotelController {
    constructor(
        private readonly exotelService = new ExotelService()
    ) {}

    /**
     * GET /api/voice/exotel/status
     */
    getStatus = async (req: Request, res: Response) => {
        const status = this.exotelService.getStatus();
        return res.json({
            success: true,
            data: status,
        });
    };

    /**
     * POST /api/voice/exotel/call
     */
    initiateCall = async (req: Request, res: Response, next: NextFunction) => {
        try {
            let { to, campaignId, leadId, conversationId, surveySessionId, customCallerId } = req.body;

            if (!to && leadId) {
                const lead = await LeadModel.findById(leadId);
                if (lead?.phone) {
                    to = lead.phone;
                }
            }

            if (!to) {
                return res.status(400).json({
                    success: false,
                    message: "Destination Indian phone number ('to') is required",
                });
            }

            const result = await this.exotelService.initiateCall({
                to,
                campaignId: campaignId || "",
                leadId: leadId || "",
                conversationId,
                surveySessionId,
                customCallerId,
            });

            return res.json({
                success: true,
                message: result.message,
                data: result,
            });
        } catch (error: any) {
            console.error("[ExotelController] initiateCall error:", error.message);
            return res.status(500).json({
                success: false,
                message: error.message || "Exotel call failed",
            });
        }
    };

    /**
     * Helper to parse query, CustomField, or look up lead/campaign from caller number
     */
    private async resolveCallContext(req: Request) {
        let campaignId = String(req.query.campaignId || "");
        let leadId = String(req.query.leadId || "");
        let conversationId = String(req.query.conversationId || "");
        let surveySessionId = String(req.query.surveySessionId || "");

        const rawCustomField = req.body?.CustomField || req.query?.CustomField;
        if (rawCustomField && typeof rawCustomField === "string") {
            try {
                if (rawCustomField.startsWith("{")) {
                    const parsedJson = JSON.parse(rawCustomField);
                    campaignId = parsedJson.campaignId || campaignId;
                    leadId = parsedJson.leadId || leadId;
                    conversationId = parsedJson.conversationId || conversationId;
                    surveySessionId = parsedJson.surveySessionId || surveySessionId;
                } else if (rawCustomField.includes("=")) {
                    const parsedParams = new URLSearchParams(rawCustomField);
                    campaignId = parsedParams.get("campaignId") || campaignId;
                    leadId = parsedParams.get("leadId") || leadId;
                    conversationId = parsedParams.get("conversationId") || conversationId;
                    surveySessionId = parsedParams.get("surveySessionId") || surveySessionId;
                } else if (/^[a-fA-F0-9]{24}$/.test(rawCustomField)) {
                    campaignId = rawCustomField;
                }
            } catch (err: any) {
                console.warn("[ExotelController] Error parsing CustomField:", err.message);
            }
        }

        // If leadId is still missing, lookup by caller/callee phone number
        if (!leadId) {
            const rawPhone = String(
                req.body?.From ||
                req.query?.From ||
                req.body?.CallFrom ||
                req.query?.CallFrom ||
                req.body?.DialWhomNumber ||
                req.body?.To ||
                ""
            );
            const digits = rawPhone.replace(/\D/g, "");
            const last10 = digits.slice(-10);

            if (last10.length === 10) {
                const lead: any = await LeadModel.findOne({
                    phone: { $regex: last10 },
                }).sort({ updatedAt: -1 });

                if (lead) {
                    leadId = lead._id.toString();
                    if (!campaignId && lead.campaignId) {
                        campaignId = lead.campaignId.toString();
                    }
                }
            }
        }

        // If campaignId is still missing, find active Tide campaign or latest active campaign
        if (!campaignId) {
            const tideCampaign = await CampaignModel.findOne({
                name: { $regex: /tide/i },
            }).sort({ updatedAt: -1 });

            if (tideCampaign) {
                campaignId = tideCampaign._id.toString();
            } else {
                const latestCampaign = await CampaignModel.findOne().sort({ updatedAt: -1 });
                if (latestCampaign) {
                    campaignId = latestCampaign._id.toString();
                }
            }
        }

        return { campaignId, leadId, conversationId, surveySessionId };
    }

    /**
     * POST|GET /api/voice/exotel/passthru
     */
    passthruWebhook = async (req: Request, res: Response) => {
        try {
            console.log("[ExotelController] passthru called:", {
                method: req.method,
                query: req.query,
                body: req.body,
            });

            const queryParams = await this.resolveCallContext(req);
            console.log("[ExotelController] resolved context for passthru:", queryParams);

            const exoml = await this.exotelService.handlePassthruWebhook(queryParams);
            res.type("text/xml");
            return res.status(200).send(exoml);
        } catch (error: any) {
            console.error("[ExotelController] passthru error:", error.message);
            res.type("text/xml");
            return res.status(200).send(
                `<?xml version="1.0" encoding="UTF-8"?><Response><Say voice="female" language="hi-IN">Namaste! Call connect hone ke liye dhanyavaad.</Say><Hangup/></Response>`
            );
        }
    };

    /**
     * POST /api/voice/exotel/gather
     */
    gatherWebhook = async (req: Request, res: Response) => {
        try {
            console.log("[ExotelController] gather called:", {
                query: req.query,
                body: req.body,
            });

            const queryParams = await this.resolveCallContext(req);
            const exoml = await this.exotelService.handleGatherWebhook(req.body || {}, queryParams);
            res.type("text/xml");
            return res.status(200).send(exoml);
        } catch (error: any) {
            console.error("[ExotelController] gather error:", error.message);
            res.type("text/xml");
            return res.status(200).send(
                `<?xml version="1.0" encoding="UTF-8"?><Response><Say voice="female" language="hi-IN">Dhanyavaad. Alvida!</Say><Hangup/></Response>`
            );
        }
    };

    /**
     * POST|GET /api/voice/exotel/status-callback
     */
    statusCallback = async (req: Request, res: Response) => {
        try {
            const queryParams = await this.resolveCallContext(req);
            await this.exotelService.handleStatusCallback(req.body || {}, queryParams);
            return res.sendStatus(200);
        } catch (error: any) {
            console.error("[ExotelController] statusCallback error:", error.message);
            return res.sendStatus(200);
        }
    };
}

