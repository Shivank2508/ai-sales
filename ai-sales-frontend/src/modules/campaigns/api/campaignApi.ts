import { axiosInstance } from "../../../services/api/apiClient";
import { mockStore } from "../../../services/api/mockDataStore";
import { CampaignStatus, ICampaign } from "../../../types";

export const campaignApi = {
  // GET all campaigns
  async getCampaigns(): Promise<ICampaign[]> {
    const res = await axiosInstance.get("/api/campaigns");
    return res.data?.data || [];
  },

  // GET single campaign by ID
  async getCampaignById(id: string): Promise<ICampaign> {
    const res = await axiosInstance.get(`/api/campaigns/${id}`);
    return res.data.data;
  },

  // CREATE campaign
  async createCampaign(payload: Partial<ICampaign>): Promise<ICampaign> {
    const res = await axiosInstance.post("/api/campaigns", payload);
    return res.data.data;
  },

  // UPDATE campaign
  async updateCampaign(id: string, updates: Partial<ICampaign>): Promise<ICampaign> {
    try {
      const res = await axiosInstance.put(`/api/campaigns/${id}`, updates);
      if (res.data?.data) {
        return res.data.data;
      }
    } catch {
      // Fallback
    }

    const list = mockStore.getCampaigns();
    const idx = list.findIndex((c) => c._id === id);
    if (idx !== -1) {
      list[idx] = { ...list[idx], ...updates, updatedAt: new Date().toISOString() };
      mockStore.saveCampaigns(list);
      return list[idx];
    }
    throw new Error(`Campaign with ID ${id} not found.`);
  },

  // PUBLISH campaign
  async publishCampaign(id: string): Promise<ICampaign> {
    try {
      const res = await axiosInstance.post(`/api/campaigns/${id}/publish`);
      if (res.data?.data) {
        return res.data.data;
      }
    } catch {
      // Fallback
    }
    return this.updateCampaign(id, { status: CampaignStatus.ACTIVE });
  },

  // PAUSE campaign
  async pauseCampaign(id: string): Promise<ICampaign> {
    try {
      const res = await axiosInstance.post(`/api/campaigns/${id}/pause`);
      if (res.data?.data) {
        return res.data.data;
      }
    } catch {
      // Fallback
    }
    return this.updateCampaign(id, { status: CampaignStatus.PAUSED });
  },

  // ARCHIVE campaign
  async archiveCampaign(id: string): Promise<ICampaign> {
    try {
      const res = await axiosInstance.post(`/api/campaigns/${id}/archive`);
      if (res.data?.data) {
        return res.data.data;
      }
    } catch {
      // Fallback
    }
    return this.updateCampaign(id, { status: CampaignStatus.ARCHIVED });
  },

  // DELETE campaign
  async deleteCampaign(id: string): Promise<boolean> {
    await axiosInstance.delete(`/api/campaigns/${id}`);
    return true;
  },

  // ATTACH survey
  async attachSurvey(campaignId: string, surveyId: string): Promise<ICampaign> {
    try {
      const res = await axiosInstance.post(`/api/campaigns/${campaignId}/survey`, { surveyId });
      if (res.data?.data) {
        return res.data.data;
      }
    } catch {
      // Fallback
    }
    return this.updateCampaign(campaignId, { surveyId });
  },

  // AI GENERATE campaign
  async generateAICampaign(payload: {
    goal: string;
    targetAudience?: string;
    action?: string;
    productContext?: string;
    productId?: string;
    createLinkedSurvey?: boolean;
    businessName?: string;
  }): Promise<{ campaign: ICampaign; linkedSurvey?: any; outreachScript?: string; attachedLeadsCount?: number }> {
    const res = await axiosInstance.post("/api/campaigns/generate", payload);
    return res.data?.data;
  },

  // AI EDIT campaign
  async editAICampaign(campaignId: string, instructions: string): Promise<ICampaign> {
    const res = await axiosInstance.put(`/api/campaigns/${campaignId}/ai-edit`, { instructions });
    return res.data?.data;
  },

  // ADD LEADS to campaign
  async addLeadsToCampaign(campaignId: string, leadIds: string[]): Promise<{ addedCount: number; totalLeadsInCampaign: number }> {
    const res = await axiosInstance.post(`/api/campaigns/${campaignId}/leads`, { leadIds });
    return res.data?.data;
  },

  // CALL LEAD with AI Voice
  async callLeadWithAI(payload: {
    campaignId: string;
    leadId: string;
    customerReply?: string;
    conversationId?: string;
    surveySessionId?: string;
    surveyId?: string;
  }): Promise<{
    campaignId?: string;
    leadId?: string;
    leadName?: string;
    leadPhone?: string;
    conversationId: string;
    surveyId?: string;
    surveyName?: string;
    surveySessionId?: string;
    currentQuestionId?: string;
    currentQuestionIndex?: number;
    totalQuestions?: number;
    completed?: boolean;
    answers?: any[];
    questions?: any[];
    openingSpeech: string;
    audioBase64: string;
    mimeType: string;
    sources?: any[];
    toolsUsed?: string[];
    status: string;
  }> {
    const res = await axiosInstance.post(
      `/api/campaigns/${payload.campaignId}/call-lead`,
      {
        leadId: payload.leadId,
        customerReply: payload.customerReply,
        conversationId: payload.conversationId,
        surveySessionId: payload.surveySessionId,
        surveyId: payload.surveyId,
      },
      { timeout: 60000 }
    );
    return res.data?.data;
  },

  // CALL LEAD with Real Twilio Phone Call
  async callLeadWithTwilio(payload: {
    campaignId: string;
    leadId?: string;
    to?: string;
  }): Promise<{
    success: boolean;
    callSid?: string;
    simulated?: boolean;
    message: string;
    to: string;
  }> {
    const res = await axiosInstance.post(`/api/campaigns/${payload.campaignId}/twilio-call`, payload);
    return res.data;
  },

  // GET Twilio status
  async getTwilioStatus(): Promise<{
    configured: boolean;
    hasAccountSid: boolean;
    hasAuthToken: boolean;
    hasPhoneNumber: boolean;
    phoneNumber?: string | null;
    publicUrl: string;
  }> {
    const res = await axiosInstance.get("/api/voice/twilio/status");
    return res.data?.data;
  },

  // GET Telnyx Direct Carrier status
  async getTelnyxStatus(): Promise<{
    configured: boolean;
    provider: string;
    hasApiKey: boolean;
    hasPhoneNumber: boolean;
    phoneNumber?: string | null;
    connectionId?: string;
    texmlAppId?: string;
    publicUrl: string;
    webhookUrls?: Record<string, string>;
  }> {
    const res = await axiosInstance.get("/api/voice/telnyx/status");
    return res.data?.data;
  },

  // CALL with Telnyx
  async callWithTelnyx(payload: { to: string; campaignId?: string; leadId?: string }) {
    const res = await axiosInstance.post("/api/voice/telnyx/call", payload);
    return res.data;
  },

  // GET Exotel Indian Telephony status
  async getExotelStatus(): Promise<{
    configured: boolean;
    provider: string;
    hasAccountSid: boolean;
    accountSid?: string | null;
    hasApiKey: boolean;
    hasApiToken: boolean;
    hasCallerId: boolean;
    callerId?: string | null;
    appId?: string | null;
    subdomain: string;
    publicUrl: string;
    webhookUrls?: Record<string, string>;
  }> {
    const res = await axiosInstance.get("/api/voice/exotel/status");
    return res.data?.data;
  },

  // CALL with Exotel
  async callWithExotel(payload: { to: string; campaignId?: string; leadId?: string }) {
    const res = await axiosInstance.post("/api/voice/exotel/call", payload);
    return res.data;
  },
};
