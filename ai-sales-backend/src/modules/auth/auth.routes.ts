import { Response, Router } from "express";
import { AuthRequest } from "./auth.middleware";
import { AuthUser, changePassword, login, logout } from "./auth.service";

const router = Router();

const MAX_FAILURES = 10;
const FAILURE_WINDOW_MS = 15 * 60 * 1000;
const failures = new Map<string, { count: number; until: number }>();

const publicUser = ({ username, name, role }: AuthUser) => ({ username, name, role });

router.post("/login", async (req: AuthRequest, res: Response) => {
    const username = req.body?.username;
    const password = req.body?.password;
    if (typeof username !== "string" || typeof password !== "string" || !username || !password || password.length > 200) {
        return res.status(400).json({ success: false, message: "Enter your username and password." });
    }

    const key = req.ip || "unknown";
    const now = Date.now();
    for (const [ip, entry] of failures) if (entry.until < now) failures.delete(ip);
    const entry = failures.get(key) || { count: 0, until: now + FAILURE_WINDOW_MS };
    if (entry.count >= MAX_FAILURES) {
        return res.status(429).json({ success: false, message: "Too many wrong attempts. Try again in 15 minutes." });
    }

    // Counted before checking, so parallel guesses cannot slip past the limit
    entry.count++;
    failures.set(key, entry);
    const result = await login(username, password);
    if (!result) return res.status(401).json({ success: false, message: "Wrong username or password." });

    entry.count--;
    return res.json({ success: true, data: { token: result.token, user: publicUser(result.user) } });
});

router.post("/logout", async (req: AuthRequest, res: Response) => {
    const token = /^Bearer ([a-f0-9]{64})$/.exec(req.headers.authorization || "")?.[1];
    if (token) await logout(token);
    res.json({ success: true });
});

export default router;

/** Needs requireLogin first, so the test user cannot reach the password change. */
export const accountRoutes = Router();

accountRoutes.post("/password", async (req: AuthRequest, res: Response) => {
    const { current, next } = req.body || {};
    if (typeof current !== "string" || typeof next !== "string" || next.length < 8 || next.length > 200) {
        return res.status(400).json({ success: false, message: "The new password needs at least 8 characters." });
    }
    if (!(await changePassword(req.user!._id, current, next))) {
        return res.status(400).json({ success: false, message: "The current password is wrong." });
    }
    return res.json({ success: true });
});
