import { Request, Response, Router } from "express";
import mongoose from "mongoose";
import { CallReportService } from "./call-report.service";

const router = Router();
const service = new CallReportService();

const parseDate = (value: unknown): Date | undefined => {
    if (!value) return undefined;
    const date = new Date(String(value));
    if (Number.isNaN(date.getTime())) throw new Error("Invalid date");
    return date;
};

// GET /api/reports/calls?campaignId=&from=&to=
router.get("/calls", async (req: Request, res: Response) => {
    const campaignId = req.query.campaignId ? String(req.query.campaignId) : undefined;
    if (campaignId && !mongoose.Types.ObjectId.isValid(campaignId)) {
        return res.status(400).json({ success: false, message: "Invalid campaign" });
    }

    let from: Date | undefined;
    let to: Date | undefined;
    try {
        from = parseDate(req.query.from);
        to = parseDate(req.query.to);
    } catch {
        return res.status(400).json({ success: false, message: "Invalid date" });
    }

    try {
        return res.json({ success: true, data: await service.getCalls({ campaignId, from, to }) });
    } catch (error: any) {
        console.error("[Reports] Could not build call report:", error.message);
        return res.status(500).json({ success: false, message: "Could not load the call report" });
    }
});

export default router;
