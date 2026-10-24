import { Router } from "express";
import { TelnyxController } from "./telnyx.controller";

const router = Router();
const controller = new TelnyxController();

router.get("/status", controller.getStatus);
router.get("/account", controller.getAccount);
router.post("/call", controller.initiateCall);

// TeXML Webhook routes
router.all("/voice-webhook", controller.voiceWebhook);
router.post("/gather-webhook", controller.gatherWebhook);
router.post("/status-callback", controller.statusCallback);

// Call Control Webhook route
router.post("/webhook", controller.statusCallback);

export default router;
