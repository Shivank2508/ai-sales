import { API_BASE_URL } from "../services/api/apiClient";
import { getToken } from "../modules/auth/session";
import pcmWorkletUrl from "./pcmProcessor.worklet.js?url";

export interface RealtimeSurveyState {
    currentQuestionIndex?: number;
    currentQuestionId?: string;
    totalQuestions?: number;
    completed?: boolean;
    answers?: any[];
    status?: string;
}

export interface RealtimeVoiceCallbacks {
    onReady?: (conversationId: string, details?: any) => void;
    onTranscript?: (text: string, isFinal: boolean) => void;
    onThinking?: () => void;
    onAnswer?: (text: string, state?: any) => void;
    onAudio?: (audioBase64: string, mimeType: string) => void;
    onSurveyState?: (surveyState: RealtimeSurveyState) => void;
    onDone?: () => void;
    onError?: (error: string) => void;
    /** The server dropped an established call. Not fired by disconnect(). */
    onClose?: () => void;
}

export interface RealtimeConnectParams {
    productId?: string;
    campaignId?: string;
    leadId?: string;
    surveyId?: string;
    surveySessionId?: string;
    conversationId?: string;
    languageCode?: string;
}

const OPEN_TIMEOUT_MS = 15000;
const START_TIMEOUT_MS = 25000;

/** Decodes one streamed chunk. PCM chunks carry their rate in the MIME type. */
export async function decodeAudioChunk(
    ctx: AudioContext,
    base64Audio: string,
    mimeType = "audio/mpeg"
): Promise<AudioBuffer> {
    const binary = atob(base64Audio);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
        bytes[i] = binary.charCodeAt(i);
    }

    if (!mimeType.startsWith("audio/pcm")) {
        return ctx.decodeAudioData(bytes.buffer);
    }

    const sampleRate = Number(/rate=(\d+)/.exec(mimeType)?.[1]) || 24000;
    const view = new DataView(bytes.buffer);
    const sampleCount = Math.floor(bytes.length / 2);
    const buffer = ctx.createBuffer(1, Math.max(1, sampleCount), sampleRate);
    const channel = buffer.getChannelData(0);
    for (let i = 0; i < sampleCount; i++) {
        channel[i] = view.getInt16(i * 2, true) / 0x8000;
    }
    return buffer;
}

/**
 * Gapless player for streamed TTS chunks. Chunks play strictly in arrival order,
 * and onPlayEnd fires once per utterance: after markEnd() and the last chunk.
 */
export class AudioStreamPlayer {
    private audioContext?: AudioContext;
    private nextPlayTime = 0;
    private activeSources = new Set<AudioBufferSourceNode>();
    private queue: Promise<void> = Promise.resolve();
    private generation = 0;
    private ended = false;
    private onPlayEnd?: () => void;

    /** Call from a click handler so the browser allows audio playback. */
    unlock(): void {
        this.getContext();
    }

    private getContext(): AudioContext {
        if (!this.audioContext || this.audioContext.state === "closed") {
            const AudioContextClass = window.AudioContext || (window as any).webkitAudioContext;
            this.audioContext = new AudioContextClass() as AudioContext;
        }
        if (this.audioContext.state === "suspended") {
            this.audioContext.resume().catch(() => {});
        }
        return this.audioContext;
    }

    enqueueChunk(base64Audio: string, mimeType?: string): void {
        const generation = this.generation;
        this.queue = this.queue.then(async () => {
            if (generation !== this.generation) return;
            try {
                const ctx = this.getContext();
                const buffer = await decodeAudioChunk(ctx, base64Audio, mimeType);
                if (generation !== this.generation) return;

                const source = ctx.createBufferSource();
                source.buffer = buffer;
                source.connect(ctx.destination);
                const startTime = Math.max(ctx.currentTime, this.nextPlayTime);
                this.nextPlayTime = startTime + buffer.duration;
                this.activeSources.add(source);
                source.onended = () => {
                    this.activeSources.delete(source);
                    if (generation === this.generation) this.checkEnd();
                };
                source.start(startTime);
            } catch (err) {
                console.warn("[AudioStreamPlayer] Skipped undecodable chunk:", err);
            }
        });
    }

    /** No more chunks are coming for this utterance. */
    markEnd(): void {
        const generation = this.generation;
        this.queue = this.queue.then(() => {
            if (generation !== this.generation) return;
            this.ended = true;
            this.checkEnd();
        });
    }

    private checkEnd(): void {
        if (!this.ended || this.activeSources.size > 0) return;
        this.ended = false;
        this.onPlayEnd?.();
    }

    /** Silences playback and drops queued audio without firing onPlayEnd. */
    stop(): void {
        this.generation++;
        this.ended = false;
        this.nextPlayTime = 0;
        for (const source of this.activeSources) {
            try {
                source.stop();
                source.disconnect();
            } catch {
                // Already stopped
            }
        }
        this.activeSources.clear();
    }

    close(): void {
        this.stop();
        this.audioContext?.close().catch(() => {});
        this.audioContext = undefined;
    }

    setOnPlayEnd(cb: () => void) {
        this.onPlayEnd = cb;
    }
}

export class RealtimeVoiceClient {
    private socket?: WebSocket;
    private audioContext?: AudioContext;
    private microphoneStream?: MediaStream;
    private workletNode?: AudioWorkletNode;
    private sourceNode?: MediaStreamAudioSourceNode;
    private conversationId?: string;
    private surveySessionId?: string;
    private settleStart?: (error?: Error) => void;
    private awaitingGreeting = false;

    constructor(
        private readonly callbacks: RealtimeVoiceCallbacks = {}
    ) {}

    /**
     * Resolves once the call is really live: the AI has spoken its greeting
     * (campaign calls) or the server is ready (product agent). Rejects on any
     * error, close or timeout so callers can fall back instead of waiting forever.
     */
    async connect(
        paramOrProductId: string | RealtimeConnectParams,
        conversationId?: string,
        languageCode = "hi-IN"
    ): Promise<void> {
        let payload: RealtimeConnectParams;

        if (typeof paramOrProductId === "string") {
            payload = {
                productId: paramOrProductId,
                conversationId,
                languageCode,
            };
        } else {
            payload = paramOrProductId;
        }

        this.conversationId = payload.conversationId;
        this.surveySessionId = payload.surveySessionId;

        // Dynamically derive WebSocket URL from API base URL
        const wsProtocol = API_BASE_URL.startsWith("https") ? "wss:" : "ws:";
        const wsHost = API_BASE_URL.replace(/^https?:\/\//, "").replace(/\/$/, "");
        const wsUrl = `${wsProtocol}//${wsHost}/api/voice/realtime`;

        const socket = new WebSocket(wsUrl);
        this.socket = socket;
        this.awaitingGreeting = Boolean(payload.campaignId);

        try {
            await new Promise<void>((resolve, reject) => {
                let timer = setTimeout(
                    () => reject(new Error("Voice server did not respond")),
                    OPEN_TIMEOUT_MS
                );
                this.settleStart = (error) => {
                    clearTimeout(timer);
                    this.settleStart = undefined;
                    if (error) reject(error);
                    else resolve();
                };

                socket.onopen = () => {
                    clearTimeout(timer);
                    timer = setTimeout(
                        () => reject(new Error("Voice call took too long to start")),
                        START_TIMEOUT_MS
                    );
                    socket.send(JSON.stringify({ type: "start", token: getToken(), ...payload }));
                };
                socket.onmessage = (event) => {
                    if (this.socket === socket) this.handleMessage(event.data);
                };
                socket.onerror = () => {
                    this.settleStart?.(new Error("Could not reach the voice server"));
                };
                socket.onclose = () => {
                    if (this.settleStart) {
                        this.settleStart(new Error("Voice connection closed"));
                    } else if (this.socket === socket) {
                        this.socket = undefined;
                        this.callbacks.onClose?.();
                    }
                };
            });
        } catch (err) {
            this.settleStart = undefined;
            this.disconnect();
            throw err;
        }
    }

    private handleMessage(raw: string) {
        try {
            const message = JSON.parse(raw);
            switch (message.type) {
                case "ready":
                    if (this.awaitingGreeting && !message.conversationId) {
                        // Older servers accept the call but never start the survey
                        this.settleStart?.(new Error("Voice server does not support survey calls"));
                        return;
                    }
                    this.conversationId = message.conversationId || undefined;
                    this.surveySessionId = message.surveySessionId || undefined;
                    this.callbacks.onReady?.(message.conversationId, message);
                    if (!this.awaitingGreeting) this.settleStart?.();
                    break;

                case "survey_state":
                    this.callbacks.onSurveyState?.(message);
                    break;

                case "transcript":
                    this.callbacks.onTranscript?.(message.text, message.final);
                    break;

                case "thinking":
                    this.callbacks.onThinking?.();
                    break;

                case "answer":
                    this.callbacks.onAnswer?.(message.text, message);
                    this.settleStart?.();
                    break;

                case "audio":
                    this.callbacks.onAudio?.(message.audio, message.mimeType || "audio/mpeg");
                    break;

                case "done":
                    this.callbacks.onDone?.();
                    break;

                case "error":
                    if (this.settleStart) {
                        this.settleStart(new Error(message.message));
                        return;
                    }
                    this.callbacks.onError?.(message.message);
                    break;
            }
        } catch (err) {
            console.error("Invalid realtime message", err);
        }
    }

    sendUserMessage(text: string) {
        if (!this.socket || this.socket.readyState !== WebSocket.OPEN) {
            return;
        }
        this.socket.send(
            JSON.stringify({
                type: "user_message",
                text: text.trim(),
            })
        );
    }

    async startMicrophone(): Promise<void> {
        if (!this.socket) {
            throw new Error("WebSocket is not connected");
        }

        this.microphoneStream = await navigator.mediaDevices.getUserMedia({
            audio: {
                channelCount: 1,
                echoCancellation: true,
                noiseSuppression: true,
                autoGainControl: true,
            },
        });

        this.audioContext = new AudioContext({ sampleRate: 16000 });
        await this.audioContext.audioWorklet.addModule(pcmWorkletUrl);

        this.sourceNode = this.audioContext.createMediaStreamSource(this.microphoneStream);
        this.workletNode = new AudioWorkletNode(this.audioContext, "pcm-processor");

        this.workletNode.port.onmessage = (event) => {
            const float32Samples = event.data as Float32Array;
            const pcm16 = this.floatToPCM16(float32Samples);
            const base64 = this.arrayBufferToBase64(pcm16.buffer);
            this.sendAudio(base64);
        };

        if (this.workletNode) {
            this.sourceNode.connect(this.workletNode);
        }
    }

    private sendAudio(audioBase64: string) {
        if (!this.socket || this.socket.readyState !== WebSocket.OPEN) {
            return;
        }
        this.socket.send(JSON.stringify({ type: "audio", audio: audioBase64 }));
    }

    stopMicrophone() {
        this.workletNode?.disconnect();
        this.sourceNode?.disconnect();
        this.microphoneStream?.getTracks().forEach((track) => track.stop());
        this.audioContext?.close().catch(() => {});
        this.workletNode = undefined;
        this.sourceNode = undefined;
        this.microphoneStream = undefined;
        this.audioContext = undefined;
    }

    stopSpeaking() {
        if (!this.socket || this.socket.readyState !== WebSocket.OPEN) {
            return;
        }
        this.socket.send(
            JSON.stringify({
                type: "stop",
            })
        );
    }

    interrupt() {
        if (!this.socket || this.socket.readyState !== WebSocket.OPEN) {
            return;
        }
        this.socket.send(
            JSON.stringify({
                type: "interrupt",
            })
        );
    }

    disconnect() {
        this.stopMicrophone();
        const socket = this.socket;
        this.socket = undefined;
        socket?.close();
    }

    getConversationId() {
        return this.conversationId;
    }

    getSurveySessionId() {
        return this.surveySessionId;
    }

    private floatToPCM16(input: Float32Array): Int16Array {
        const output = new Int16Array(input.length);
        for (let i = 0; i < input.length; i++) {
            const sample = Math.max(-1, Math.min(1, input[i]));
            output[i] = sample < 0 ? sample * 0x8000 : sample * 0x7fff;
        }
        return output;
    }

    private arrayBufferToBase64(buffer: ArrayBuffer | ArrayBufferLike): string {
        const bytes = new Uint8Array(buffer as ArrayBuffer);
        let binary = "";
        const chunkSize = 0x8000;
        for (let i = 0; i < bytes.length; i += chunkSize) {
            const chunk = bytes.subarray(i, i + chunkSize);
            binary += String.fromCharCode(...chunk);
        }
        return btoa(binary);
    }
}