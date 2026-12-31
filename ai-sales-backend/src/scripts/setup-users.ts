import "dotenv/config";
import { randomBytes } from "node:crypto";
import { Types } from "mongoose";
import { connectToMongoDB, disconnectFromMongoDB } from "../db/mongodb";
import { hashPassword } from "../modules/auth/auth.service";
import { AuthSessionModel, UserModel } from "../modules/auth/user.model";
import { CampaignModel, CampaignType } from "../modules/campaign/models/Campaign.model";
import { CampaignActionType, CampaignLeadModel } from "../modules/campaign/models/CampaignLead.model";
import { LeadModel } from "../modules/leads/lead.model";
import { SurveyService } from "../modules/survey/services/SurveyService";

/**
 * Creates the admin, the public test user and its demo campaign. Safe to run again:
 * whatever exists is kept. "--reset-admin" gives the admin a new password.
 */

// Shown on the login screen (LoginPage.tsx), so it is public on purpose
const TEST_USERNAME = "test";
const TEST_PASSWORD = "test1234";

const choice = (...labels: string[]) =>
    labels.map((label) => ({ label, value: label.toLowerCase().replace(/[^a-z0-9]+/g, "_") }));

async function createDemoCampaign(createdBy: Types.ObjectId): Promise<Types.ObjectId> {
    const campaign = await CampaignModel.create({
        name: "Demo Coffee Shop",
        description: "Sample campaign for the test login. It contains no real customers.",
        businessId: new Types.ObjectId(),
        type: CampaignType.SURVEY,
        action: "CALL",
        createdBy,
    });
    const survey = await new SurveyService().createSurvey({
        campaignId: campaign._id.toString(),
        name: "Demo Coffee Shop Survey",
        createdBy: createdBy.toString(),
        questions: [
            { questionId: "q_1", type: "yes_no", required: true, text: "Did you visit our coffee shop in the last month?", options: choice("Yes", "No") },
            { questionId: "q_2", type: "single_choice", required: true, text: "What do you usually order: coffee, tea or snacks?", options: choice("Coffee", "Tea", "Snacks") },
            { questionId: "q_3", type: "single_choice", required: true, text: "How was our service: good, average or poor?", options: choice("Good", "Average", "Poor") },
            { questionId: "q_4", type: "text", required: true, text: "What is one thing we could do better?" },
        ],
    });
    const lead = await LeadModel.create({ firstName: "Demo", lastName: "Customer", source: "Test login" });
    await CampaignLeadModel.create({ campaignId: campaign._id, leadId: lead._id, action: CampaignActionType.CALL });
    await CampaignModel.updateOne(
        { _id: campaign._id },
        { surveyId: survey!._id, "audience.leadIds": [lead._id], "stats.totalLeads": 1, "stats.eligibleLeads": 1 }
    );
    return campaign._id as Types.ObjectId;
}

async function main() {
    await connectToMongoDB();
    await UserModel.init();

    let admin = await UserModel.findOne({ role: "admin" });
    if (!admin || process.argv.includes("--reset-admin")) {
        const password = randomBytes(9).toString("base64url");
        const passwordHash = await hashPassword(password);
        if (admin) {
            await UserModel.updateOne({ _id: admin._id }, { passwordHash });
            await AuthSessionModel.deleteMany({ userId: admin._id });
        } else {
            admin = await UserModel.create({ username: "admin", name: "Admin", role: "admin", passwordHash });
        }
        console.log(`Admin login: ${admin.username} / ${password}`);
    } else {
        console.log("Admin already exists. Use --reset-admin for a new password.");
    }

    const testUser = await UserModel.findOne({ username: TEST_USERNAME });
    if (!testUser || !(await CampaignModel.exists({ _id: testUser.demoCampaignId }))) {
        const demoCampaignId = await createDemoCampaign(admin._id);
        await UserModel.updateOne(
            { username: TEST_USERNAME },
            { name: "Test user", role: "test", passwordHash: await hashPassword(TEST_PASSWORD), demoCampaignId },
            { upsert: true, runValidators: true }
        );
        console.log(`Test login: ${TEST_USERNAME} / ${TEST_PASSWORD}`);
    } else {
        console.log("Test user already exists.");
    }
}

main()
    .catch((error) => {
        console.error("Setup failed:", error.message);
        process.exitCode = 1;
    })
    .finally(() => disconnectFromMongoDB());
