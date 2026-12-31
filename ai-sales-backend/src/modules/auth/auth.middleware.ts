import { NextFunction, Request, Response } from "express";
import { CampaignModel } from "../campaign/models/Campaign.model";
import { SurveyModel } from "../survey/models/Survey.model";
import { AuthUser, getUserByToken } from "./auth.service";

export interface AuthRequest extends Request {
    user?: AuthUser;
    token?: string;
}

// The phone providers call these during a real call and cannot log in
const PROVIDER_CALLBACKS = new Set([
    "/voice/exotel/passthru",
    "/voice/exotel/gather",
    "/voice/exotel/status-callback",
    "/voice/telnyx/voice-webhook",
    "/voice/telnyx/gather-webhook",
    "/voice/telnyx/status-callback",
    "/voice/telnyx/webhook",
    "/voice/twilio/voice-webhook",
    "/voice/twilio/gather-webhook",
    "/voice/twilio/status-callback",
]);

/** Routes are served with and without the /api prefix. */
const routePath = (req: Request) =>
    req.path.toLowerCase().replace(/^\/api(?=\/)/, "").replace(/\/+$/, "") || "/";

export async function requireLogin(req: AuthRequest, res: Response, next: NextFunction) {
    if (PROVIDER_CALLBACKS.has(routePath(req))) return next();

    const token = /^Bearer (\S+)$/i.exec(req.headers.authorization || "")?.[1];
    const user = await getUserByToken(token);
    if (!user) return res.status(401).json({ success: false, message: "Please log in." });

    req.user = user;
    req.token = token!;
    return user.role === "admin" ? next() : limitTestUser(req, res, next, user);
}

/**
 * The test login is public, so everything is refused except reading the demo
 * campaign. Calls go through the realtime voice gateway, which has its own limits.
 */
async function limitTestUser(req: AuthRequest, res: Response, next: NextFunction, user: AuthUser) {
    const path = routePath(req);
    const demoId = user.demoCampaignId;
    const refuse = (message = "The test login can only view the demo campaign.") =>
        res.status(403).json({ success: false, message });

    if (/^\/campaigns\/[^/]+\/call-lead$/.test(path)) {
        return refuse("The test call could not be started. Please try again later.");
    }
    if (!demoId || req.method !== "GET") return refuse();

    if (path === "/campaigns") {
        const data = await CampaignModel.find({ _id: demoId }).lean();
        return res.json({ success: true, data });
    }
    if (path === `/campaigns/${demoId}` || path === `/surveys/campaign/${demoId}`) return next();

    const surveyId = /^\/surveys\/([a-f0-9]{24})$/.exec(path)?.[1];
    if (surveyId) {
        return (await SurveyModel.exists({ _id: surveyId, campaignId: demoId })) ? next() : refuse();
    }

    // Lists are always narrowed to the demo campaign, whatever was asked for
    if (path === "/leads" || path === "/surveys" || path === "/reports/calls") {
        const query = new URLSearchParams({ campaignId: demoId });
        for (const key of ["from", "to"]) {
            const value = req.query[key];
            if (typeof value === "string") query.set(key, value);
        }
        req.url = `${req.path}?${query}`;
        return next();
    }
    return refuse();
}
