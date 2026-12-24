import { decodeAudioChunk } from "./realtimeVoice"

export class RealtimeAudioPlayer {
    private audioContext?: AudioContext

    private nextStartTime = 0
    private activeSources = new Set<AudioBufferSourceNode>()

    private stopped = false

    async initialize(): Promise<void> {
        if (!this.audioContext) {
            this.audioContext = new AudioContext({ sampleRate: 24000 })
        }

        if (this.audioContext.state === "suspended") {
            await this.audioContext.resume()
        }

        this.nextStartTime = this.audioContext.currentTime
    }

    async playChunk(audioBase64: string, mimeType?: string): Promise<void> {
        if (!audioBase64) {
            return
        }

        if (this.stopped || !this.audioContext) {
            return
        }

        const audioBuffer = await decodeAudioChunk(this.audioContext, audioBase64, mimeType)

        if (this.stopped || !this.audioContext) {
            return
        }

        const source = this.audioContext.createBufferSource()
        source.buffer = audioBuffer

        source.connect(this.audioContext.destination)

        const currentTime = this.audioContext.currentTime
        const startTime = Math.max(currentTime, this.nextStartTime)

        source.start(startTime)

        this.nextStartTime = startTime + audioBuffer.duration

        this.activeSources.add(source)

        source.onended = () => {
            this.activeSources.delete(source)
        }
    }


    stop(): void {
        this.stopped = true;

        for (const source of this.activeSources) {
            try {
                source.stop(0);
            } catch {
                // Source may already be stopped
            }
        }

        this.activeSources.clear();

        if (this.audioContext) {
            this.nextStartTime = this.audioContext.currentTime;
        }
    }

    reset(): void {
        this.stop();
        this.stopped = false;
        if (this.audioContext) {
            this.nextStartTime = this.audioContext.currentTime
        }
    }

    async close(): Promise<void> {
        this.stop()

        if (this.audioContext) {
            await this.audioContext.close()

            this.audioContext = undefined

        }
    }
}