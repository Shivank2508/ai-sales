import { createHash, randomBytes, scrypt, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
import { Types } from "mongoose";
import { AuthSessionModel, UserModel, UserRole } from "./user.model";

const scryptAsync = promisify(scrypt) as (password: string, salt: Buffer, length: number) => Promise<Buffer>;

const DAY_MS = 24 * 60 * 60 * 1000;
const SESSION_MS: Record<UserRole, number> = { admin: 7 * DAY_MS, test: DAY_MS };
const CACHE_MS = 60 * 1000;

export interface AuthUser {
    _id: Types.ObjectId;
    username: string;
    name: string;
    role: UserRole;
    demoCampaignId?: string;
}

export async function hashPassword(password: string): Promise<string> {
    const salt = randomBytes(16);
    return `${salt.toString("hex")}:${(await scryptAsync(password, salt, 64)).toString("hex")}`;
}

async function verifyPassword(password: string, stored: string): Promise<boolean> {
    const [salt = "", hash = ""] = stored.split(":");
    const expected = Buffer.from(hash, "hex");
    const actual = await scryptAsync(password, Buffer.from(salt, "hex"), 64);
    return expected.length === actual.length && timingSafeEqual(expected, actual);
}

const hashToken = (token: string) => createHash("sha256").update(token).digest("hex");
// Compared against when the username is unknown, so both cases take the same time
const UNKNOWN_USER_HASH = `${"00".repeat(16)}:${"00".repeat(64)}`;

// Saves a database round trip on every request
const cache = new Map<string, { user: AuthUser; until: number }>();

const toAuthUser = (doc: any): AuthUser => ({
    _id: doc._id,
    username: doc.username,
    name: doc.name,
    role: doc.role,
    demoCampaignId: doc.demoCampaignId?.toString(),
});

export async function login(username: string, password: string): Promise<{ token: string; user: AuthUser } | null> {
    const doc = await UserModel.findOne({ username: username.trim().toLowerCase() }).select("+passwordHash").lean();
    const valid = await verifyPassword(password, doc?.passwordHash || UNKNOWN_USER_HASH);
    if (!doc || !valid) return null;

    const token = randomBytes(32).toString("hex");
    await AuthSessionModel.create({
        tokenHash: hashToken(token),
        userId: doc._id,
        expiresAt: new Date(Date.now() + SESSION_MS[doc.role]),
    });
    return { token, user: toAuthUser(doc) };
}

export async function getUserByToken(token: unknown): Promise<AuthUser | null> {
    if (typeof token !== "string" || !/^[a-f0-9]{64}$/.test(token)) return null;
    const tokenHash = hashToken(token);

    const cached = cache.get(tokenHash);
    if (cached && cached.until > Date.now()) return cached.user;
    cache.delete(tokenHash);

    const session = await AuthSessionModel.findOne({ tokenHash, expiresAt: { $gt: new Date() } }).lean();
    const doc = session && (await UserModel.findById(session.userId).lean());
    if (!doc) return null;

    const user = toAuthUser(doc);
    if (cache.size > 1000) cache.clear();
    cache.set(tokenHash, { user, until: Math.min(Date.now() + CACHE_MS, session.expiresAt.getTime()) });
    return user;
}

export async function logout(token: string): Promise<void> {
    cache.delete(hashToken(token));
    await AuthSessionModel.deleteOne({ tokenHash: hashToken(token) });
}

/** Signs the user out everywhere. Returns false when the current password is wrong. */
export async function changePassword(userId: Types.ObjectId, current: string, next: string): Promise<boolean> {
    const doc = await UserModel.findById(userId).select("+passwordHash").lean();
    if (!doc || !(await verifyPassword(current, doc.passwordHash))) return false;
    await UserModel.updateOne({ _id: userId }, { passwordHash: await hashPassword(next) });
    await AuthSessionModel.deleteMany({ userId });
    cache.clear();
    return true;
}
