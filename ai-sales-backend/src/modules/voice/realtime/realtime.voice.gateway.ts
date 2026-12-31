import {
    WebSocket,
    WebSocketServer,
} from "ws";

import {
    RealtimeVoiceService,
} from "./realtime.voice.service";

import {
    RealtimeClientMessage,
    RealtimeServerMessage,
} from "./realtime.voice.types";

import {
    SarvamTTSStreamService,
    toSarvamLanguage,
} from "./sarvam-tts-stream.service";

import {
    SarvamSTTStreamService,
} from "./sarvam-stt-stream.service";

import {
    AICampaignService,
} from "../../campaign/services/AICampaignService";
import { CampaignLeadModel } from "../../campaign/models/CampaignLead.model";
import { AuthUser, getUserByToken } from "../../auth/auth.service";

const LOGIN_TIMEOUT_MS = 15 * 1000;

// The test login is public and every call costs AI credits
const TEST_CALLS_PER_DAY = 40;
const TEST_CALLS_AT_ONCE = 3;
const TEST_CALL_MAX_MS = 5 * 60 * 1000;
const TEST_CALL_MAX_REPLIES = 30;
const TEST_REPLY_MAX_LENGTH = 500;

interface TestCall {
    replies: number;
    timer: NodeJS.Timeout;
}

interface VoiceConnectionState {
    isTestUser?: boolean;
    productId?: string;
    campaignId?: string;
    leadId?: string;
    surveyId?: string;
    surveySessionId?: string;
    conversationId?: string;
    languageCode: string;
    transcript: string;
    processing?: boolean;
    stt?: SarvamSTTStreamService;
    tts?: SarvamTTSStreamService;
}

export class RealtimeVoiceGateway {
    private readonly voiceService = new RealtimeVoiceService();
    private readonly aiCampaignService = new AICampaignService();
    private readonly connections = new Map<WebSocket, VoiceConnectionState>();
    private readonly users = new Map<WebSocket, AuthUser>();
    private readonly testCalls = new Map<WebSocket, TestCall>();
    private testCallsToday = { day: "", count: 0 };

    register(wss: WebSocketServer) {
        wss.on("connection", (socket) => {
            console.log("Realtime voice client connected");

            const loginTimer = setTimeout(() => {
                if (!this.users.has(socket)) socket.close();
            }, LOGIN_TIMEOUT_MS);

            socket.on("message", async (raw) => {
                try {
                    const message = JSON.parse(raw.toString()) as RealtimeClientMessage;
                    if (!(await this.authorize(socket, message))) return;
                    await this.handleMessage(socket, message);
                } catch (error) {
                    console.error("Realtime voice error:", error);
                    this.send(socket, {
                        type: "error",
                        message: error instanceof Error ? error.message : "Realtime voice error",
                    });
                }
            });

            socket.on("close", () => {
                console.log("Realtime voice client disconnected");
                const state = this.connections.get(socket);
                state?.stt?.close();
                state?.tts?.close();
                this.connections.delete(socket);
                clearTimeout(loginTimer);
                clearTimeout(this.testCalls.get(socket)?.timer);
                this.testCalls.delete(socket);
                this.users.delete(socket);
            });

            socket.on("error", (error) => {
                console.error("Realtime voice socket error:", error);
            });
        });
    }

    /** The login token arrives with "start"; nothing else is accepted before it. */
    private async authorize(socket: WebSocket, message: RealtimeClientMessage): Promise<boolean> {
        let user = this.users.get(socket);
        if (!user) {
            const found = message.type === "start" ? await getUserByToken(message.token) : null;
            if (!found) {
                this.send(socket, { type: "error", message: "Please log in." });
                socket.close();
                return false;
            }
            if (socket.readyState !== WebSocket.OPEN) return false;
            this.users.set(socket, found);
            user = found;
        }
        return user.role === "admin" || this.authorizeTestUser(socket, message, user);
    }

    /** Test users can only make short demo calls, never reach another campaign or lead. */
    private async authorizeTestUser(socket: WebSocket, message: RealtimeClientMessage, user: AuthUser): Promise<boolean> {
        const call = this.testCalls.get(socket);

        if (message.type === "start" && !call) {
            const today = new Date().toISOString().slice(0, 10);
            if (this.testCallsToday.day !== today) this.testCallsToday = { day: today, count: 0 };
            if (this.testCallsToday.count >= TEST_CALLS_PER_DAY || this.testCalls.size >= TEST_CALLS_AT_ONCE) {
                this.send(socket, { type: "error", message: "The test call limit is reached. Please try again later." });
                socket.close();
                return false;
            }
            this.testCallsToday.count++;
            this.testCalls.set(socket, {
                replies: 0,
                timer: setTimeout(() => socket.close(), TEST_CALL_MAX_MS),
            });

            const demoLead = user.demoCampaignId
                ? await CampaignLeadModel.findOne({ campaignId: user.demoCampaignId }).lean()
                : null;
            if (!demoLead) throw new Error("The demo campaign is not available.");
            message.campaignId = user.demoCampaignId;
            message.leadId = demoLead.leadId.toString();
            delete message.surveyId;
            delete message.surveySessionId;
            delete message.conversationId;
            delete message.productId;
            return true;
        }

        if (call && message.type === "interrupt") return true;
        if (call && message.type === "user_message" && typeof message.text === "string") {
            if (++call.replies > TEST_CALL_MAX_REPLIES) {
                socket.close();
                return false;
            }
            message.text = message.text.slice(0, TEST_REPLY_MAX_LENGTH);
            return true;
        }
        return false;
    }

    private async handleMessage(socket: WebSocket, message: RealtimeClientMessage) {
        switch (message.type) {
            /*
             * START VOICE SESSION (Survey Call or Generic Agent Q&A)
             */
            case "start": {
                const languageCode = toSarvamLanguage(message.languageCode);

                // Close any existing STT / TTS sessions on this socket
                const existingState = this.connections.get(socket);
                existingState?.stt?.close();
                existingState?.tts?.close();

                // 1. Initialize Sarvam STT stream
                const stt = new SarvamSTTStreamService({
                    languageCode,
                    onTranscript: (transcript, isFinal) => {
                        const state = this.connections.get(socket);
                        if (!state) return;

                        if (isFinal) {
                            state.transcript += " " + transcript;
                        }

                        this.send(socket, {
                            type: "transcript",
                            text: transcript,
                            final: isFinal,
                        });
                    },
                    onSpeechStart: () => {
                        console.log("User started speaking");
                    },
                    onSpeechEnd: async () => {
                        console.log("User stopped speaking, processing turn...");
                        await this.processTurn(socket);
                    },
                    onError: (error) => {
                        console.warn("Sarvam STT notice:", error.message);
                    },
                });

                // 2. Initialize Sarvam TTS stream
                const tts = new SarvamTTSStreamService({
                    languageCode,
                    speaker: "ritu",
                    onAudio: (audio, mimeType) => {
                        this.send(socket, {
                            type: "audio",
                            audio,
                            mimeType,
                        });
                    },
                    onComplete: () => {
                        this.send(socket, {
                            type: "done",
                        });
                    },
                    onError: (error) => {
                        // The turn still ends with "done"; the client voices the text itself
                        console.warn("Sarvam TTS stream notice:", error.message);
                    },
                });

                // 3. Store connection state
                const state: VoiceConnectionState = {
                    isTestUser: this.users.get(socket)?.role === "test",
                    productId: message.productId,
                    campaignId: message.campaignId,
                    leadId: message.leadId,
                    surveyId: message.surveyId,
                    surveySessionId: message.surveySessionId,
                    conversationId: message.conversationId,
                    languageCode,
                    transcript: "",
                    stt,
                    tts,
                };
                this.connections.set(socket, state);

                // 4. Campaign survey call: greet the lead and ask the first question
                if (message.campaignId && message.leadId) {
                    // The browser transcribes survey replies, so only speech output is
                    // needed. It warms up in parallel and never blocks the greeting.
                    const ttsReady = tts.connect().catch((err) => {
                        console.warn("Sarvam TTS connection warning:", err.message);
                    });

                    await this.runSurveyTurn(socket, state, undefined, ttsReady);
                } else {
                    // Generic voice agent needs live transcription before it is ready
                    tts.connect().catch((err) => {
                        console.warn("Sarvam TTS connection warning:", err.message);
                    });
                    await stt.connect();
                    this.send(socket, {
                        type: "ready",
                        conversationId: message.conversationId || "",
                    });
                }
                break;
            }

            /*
             * USER TEXT MESSAGE (From typed reply or quick response chip in UI)
             */
            case "user_message": {
                if (message.text && message.text.trim()) {
                    await this.processTurn(socket, message.text.trim());
                }
                break;
            }

            /*
             * AUDIO FROM CLIENT (Microphone PCM stream)
             */
            case "audio": {
                const state = this.connections.get(socket);
                if (!state) {
                    throw new Error("Voice session has not started");
                }
                state.stt?.sendAudio(message.audio);
                break;
            }

            /*
             * STOP CURRENT USER TURN
             */
            case "stop": {
                await this.processTurn(socket);
                break;
            }

            /*
             * INTERRUPT TTS
             */
            case "interrupt": {
                const state = this.connections.get(socket);
                if (!state) return;
                state.tts?.close();
                break;
            }

            default: {
                throw new Error("Unknown realtime voice message type");
            }
        }
    }

    private async processTurn(socket: WebSocket, customUserText?: string) {
        const state = this.connections.get(socket);
        if (!state) {
            throw new Error("Voice session has not started");
        }

        // One turn at a time, otherwise two answers are recorded for one question
        if (state.processing) {
            return;
        }

        const userText = (customUserText || state.transcript || "").trim();
        if (!userText) {
            return;
        }

        // The user spoke over the AI: drop the rest of the previous utterance
        if (state.tts?.isSpeaking) {
            state.tts.close();
        }

        // Notify client AI is thinking
        this.send(socket, {
            type: "thinking",
        });

        // Clear transcript for this turn
        state.transcript = "";

        // Check if this is a Campaign Survey Call
        if (state.campaignId && state.leadId) {
            await this.runSurveyTurn(socket, state, userText);
        } else if (state.productId) {
            // Generic product agent
            state.processing = true;
            try {
                const response = await this.voiceService.generateAnswer(
                    state.productId,
                    userText,
                    state.conversationId
                );

                state.conversationId = response.conversationId;

                this.send(socket, {
                    type: "answer",
                    text: response.answer,
                });

                if (state.tts && response.answer) {
                    await state.tts.sendTextAndFlush(response.answer);
                } else {
                    this.send(socket, {
                        type: "done",
                    });
                }
            } catch (err: any) {
                console.error("[RealtimeVoiceGateway] Product Q&A error:", err.message);
                this.send(socket, {
                    type: "error",
                    message: err.message || "Failed to generate answer",
                });
            } finally {
                state.processing = false;
            }
        }
    }

    /**
     * Runs one survey turn. Without a customer reply this is the opening greeting.
     */
    private async runSurveyTurn(
        socket: WebSocket,
        state: VoiceConnectionState,
        customerReply?: string,
        ttsReady?: Promise<void>
    ) {
        state.processing = true;
        try {
            const turn = await this.aiCampaignService.callLeadWithAI(
                state.campaignId!,
                state.leadId!,
                {
                    customerReply,
                    conversationId: state.conversationId,
                    surveySessionId: state.surveySessionId,
                    surveyId: state.surveyId,
                    skipTTS: true,
                    surveyOnly: state.isTestUser,
                }
            );

            // The caller hung up while the turn was being prepared
            if (this.connections.get(socket) !== state) return;

            state.conversationId = turn.conversationId;
            state.surveySessionId = turn.surveySessionId;

            const speech = turn.openingSpeech || turn.text || "";

            if (!customerReply) {
                this.send(socket, {
                    type: "ready",
                    conversationId: turn.conversationId || "",
                    surveySessionId: turn.surveySessionId,
                    surveyId: turn.surveyId,
                    surveyName: turn.surveyName,
                    initialSpeech: speech,
                });
            }

            this.send(socket, {
                type: "survey_state",
                currentQuestionIndex: turn.currentQuestionIndex,
                currentQuestionId: turn.currentQuestionId,
                totalQuestions: turn.totalQuestions,
                completed: turn.completed,
                answers: turn.answers,
                status: turn.status,
            });
            this.send(socket, {
                type: "answer",
                text: speech,
                currentQuestionIndex: turn.currentQuestionIndex,
                completed: turn.completed,
            });

            state.processing = false;
            await ttsReady;
            if (this.connections.get(socket) !== state) return;
            await state.tts?.sendTextAndFlush(speech);
        } catch (err: any) {
            console.error("[RealtimeVoiceGateway] Survey turn error:", err.message);
            this.send(socket, {
                type: "error",
                message: err.message || "Failed to process survey response",
            });
        } finally {
            state.processing = false;
        }
    }

    private send(socket: WebSocket, message: RealtimeServerMessage) {
        if (socket.readyState !== WebSocket.OPEN) {
            return;
        }
        socket.send(JSON.stringify(message));
    }
}