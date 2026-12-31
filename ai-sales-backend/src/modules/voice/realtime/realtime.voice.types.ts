import { VoiceLatencyResult } from "./voice-latency.types";

export type RealtimeClientMessage =
    | {
          type: "start";
          token?: string;
          productId?: string;
          campaignId?: string;
          leadId?: string;
          surveyId?: string;
          surveySessionId?: string;
          conversationId?: string;
          languageCode?: string;
      }
    | {
          type: "user_message";
          text: string;
      }
    | {
          type: "audio";
          audio: string;
      }
    | {
          type: "stop";
      }
    | {
          type: "interrupt";
      };

export type RealtimeServerMessage =
    | {
          type: "ready";
          conversationId: string;
          surveySessionId?: string;
          surveyId?: string;
          surveyName?: string;
          initialSpeech?: string;
      }
    | {
          type: "survey_state";
          currentQuestionIndex?: number;
          currentQuestionId?: string;
          totalQuestions?: number;
          completed?: boolean;
          answers?: any[];
          status?: string;
      }
    | {
          type: "transcript";
          text: string;
          final: boolean;
      }
    | {
          type: "thinking";
      }
    | {
          type: "answer";
          text: string;
          currentQuestionIndex?: number;
          completed?: boolean;
      }
    | {
          type: "audio";
          audio: string;
          mimeType: string;
      }
    | {
          type: "error";
          message: string;
      }
    | {
          type: "done";
          latency?: VoiceLatencyResult;
      }
    | {
          type: "interrupt";
      };


