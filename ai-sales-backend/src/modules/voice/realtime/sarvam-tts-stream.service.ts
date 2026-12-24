import { WebSocket } from "ws";

interface SarvamTTSStreamOptions {
    languageCode: string;
    speaker?: string;
    onAudio: (audioBase64: string, contentType: string) => void;
    /** Fires exactly once per utterance, including when synthesis fails. */
    onComplete?: () => void;
    onError?: (error: Error) => void;
}

const CONNECT_TIMEOUT_MS = 8000;
const SYNTHESIS_IDLE_TIMEOUT_MS = 10000;
const SAMPLE_RATE = 24000;

const SUPPORTED_LANGUAGES = new Set([
    "bn-IN", "en-IN", "gu-IN", "hi-IN", "kn-IN", "ml-IN",
    "mr-IN", "od-IN", "pa-IN", "ta-IN", "te-IN",
]);

/** Sarvam rejects the whole session for unsupported codes such as en-US. */
export function toSarvamLanguage(languageCode?: string): string {
    if (languageCode && SUPPORTED_LANGUAGES.has(languageCode)) return languageCode;
    return languageCode?.toLowerCase().startsWith("en") ? "en-IN" : "hi-IN";
}

export class SarvamTTSStreamService {
    private socket?: WebSocket;
    private speaking = false;
    private idleTimer?: NodeJS.Timeout;

    constructor(private readonly options: SarvamTTSStreamOptions) {}

    get isSpeaking(): boolean {
        return this.speaking;
    }

    async connect(): Promise<void> {
        const apiKey = process.env.SARVAM_API_KEY;
        if (!apiKey) {
            throw new Error("SARVAM_API_KEY is not configured");
        }

        const params = new URLSearchParams({
            model: "bulbul:v3",
            send_completion_event: "true",
        });
        const socket = new WebSocket(
            `wss://api.sarvam.ai/text-to-speech/ws?${params.toString()}`,
            {
                headers: { "Api-Subscription-Key": apiKey },
                handshakeTimeout: CONNECT_TIMEOUT_MS,
            }
        );
        this.socket = socket;

        await new Promise<void>((resolve, reject) => {
            socket.once("open", () => {
                this.configure(socket);
                resolve();
            });
            socket.on("message", (raw) => {
                // Ignore late audio from a socket that was interrupted or replaced
                if (this.socket === socket) this.handleMessage(raw.toString());
            });
            socket.on("error", (error) => {
                if (this.socket === socket) this.options.onError?.(error);
                reject(error);
            });
            socket.on("close", () => {
                reject(new Error("Sarvam TTS connection closed"));
                if (this.socket !== socket) return;
                this.socket = undefined;
                this.finish();
            });
        });
    }

    private configure(socket: WebSocket): void {
        socket.send(JSON.stringify({
            type: "config",
            data: {
                target_language_code: toSarvamLanguage(this.options.languageCode),
                speaker: this.options.speaker ?? "ritu",
                pace: 1.0,
                temperature: 0.6,
                // Raw PCM: every chunk is playable by itself, unlike MP3 fragments
                output_audio_codec: "linear16",
                speech_sample_rate: String(SAMPLE_RATE),
                min_buffer_size: 50,
                max_chunk_length: 200,
            },
        }));
    }

    async sendTextAndFlush(text: string): Promise<void> {
        if (!text?.trim()) {
            this.options.onComplete?.();
            return;
        }

        this.speaking = true;
        try {
            if (this.socket?.readyState !== WebSocket.OPEN) {
                await this.connect();
            }
            this.socket?.send(JSON.stringify({ type: "text", data: { text: text.trim() } }));
            this.socket?.send(JSON.stringify({ type: "flush" }));
            this.armIdleTimer();
        } catch (error) {
            console.warn("Sarvam TTS unavailable:", error instanceof Error ? error.message : error);
            this.finish();
        }
    }

    /** Stops the current utterance. The next one reconnects automatically. */
    close(): void {
        this.speaking = false;
        clearTimeout(this.idleTimer);
        const socket = this.socket;
        this.socket = undefined;
        socket?.close();
    }

    private armIdleTimer(): void {
        clearTimeout(this.idleTimer);
        this.idleTimer = setTimeout(() => {
            console.warn("Sarvam TTS stopped responding; ending utterance");
            const wasSpeaking = this.speaking;
            this.close();
            if (wasSpeaking) this.options.onComplete?.();
        }, SYNTHESIS_IDLE_TIMEOUT_MS);
    }

    private finish(): void {
        clearTimeout(this.idleTimer);
        if (!this.speaking) return;
        this.speaking = false;
        this.options.onComplete?.();
    }

    private handleMessage(raw: string): void {
        let message: any;
        try {
            message = JSON.parse(raw);
        } catch {
            this.options.onError?.(new Error("Invalid Sarvam TTS response"));
            return;
        }

        if (message.type === "audio" && message.data?.audio) {
            this.armIdleTimer();
            this.options.onAudio(message.data.audio, `audio/pcm;rate=${SAMPLE_RATE}`);
        } else if (message.type === "event" && message.data?.event_type === "final") {
            this.finish();
        } else if (message.type === "error") {
            this.options.onError?.(
                new Error(message.error?.message ?? message.data?.message ?? "Sarvam TTS error")
            );
            this.finish();
        }
    }
}
