import { model, Schema, Types } from "mongoose";

export type UserRole = "admin" | "test";

export interface IUser {
    username: string;
    name: string;
    passwordHash: string;
    role: UserRole;
    /** The only campaign a test user can see. */
    demoCampaignId?: Types.ObjectId;
}

const UserSchema = new Schema<IUser>(
    {
        username: { type: String, required: true, unique: true, trim: true, lowercase: true },
        name: { type: String, required: true },
        passwordHash: { type: String, required: true, select: false },
        role: { type: String, enum: ["admin", "test"], required: true },
        demoCampaignId: { type: Schema.Types.ObjectId, ref: "Campaign" },
    },
    { timestamps: true }
);

export interface IAuthSession {
    tokenHash: string;
    userId: Types.ObjectId;
    expiresAt: Date;
}

const AuthSessionSchema = new Schema<IAuthSession>({
    tokenHash: { type: String, required: true, unique: true },
    userId: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    // MongoDB removes expired sessions by itself
    expiresAt: { type: Date, required: true, index: { expires: 0 } },
});

export const UserModel = model<IUser>("User", UserSchema);
export const AuthSessionModel = model<IAuthSession>("AuthSession", AuthSessionSchema);
