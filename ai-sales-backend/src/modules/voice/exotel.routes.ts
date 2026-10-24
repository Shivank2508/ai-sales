import { Router } from "express";
import { ExotelController } from "./exotel.controller";

const router = Router();
const controller = new ExotelController();

router.get("/status", controller.getStatus);
router.post("/call", controller.initiateCall);

// Exotel Webhook endpoints
router.all("/passthru", controller.passthruWebhook);
router.all("/gather", controller.gatherWebhook);
router.all("/status-callback", controller.statusCallback);

export default router;
