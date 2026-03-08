/**
 * Audio Utilities — Fixed for no crackling
 * - Uses AudioWorklet (fallback to ScriptProcessor) for mic capture
 * - Proper resampling from native → 16kHz
 * - PCM playback via AudioContext with gapless scheduling
 */

export interface MicrophoneCapture {
    stop: () => void;
    analyser: AnalyserNode;
}

// ─── Microphone Capture ─────────────────────────────────────────────────────

export async function startMicrophoneCapture(
    onChunk: (base64: string) => void,
    onVoiceActivity?: (active: boolean) => void,
    existingStream?: MediaStream
): Promise<MicrophoneCapture> {
    const stream = existingStream || await navigator.mediaDevices.getUserMedia({
        audio: {
            echoCancellation: true,
            noiseSuppression: true,
            autoGainControl: true,
            sampleRate: 16000,
        },
    });

    // Use native sample rate — don't force 16kHz on context (causes crackling)
    const audioCtx = new AudioContext();
    const source = audioCtx.createMediaStreamSource(stream);

    // Analyser for visualizer
    const analyser = audioCtx.createAnalyser();
    analyser.fftSize = 512;
    analyser.smoothingTimeConstant = 0.85;
    source.connect(analyser);

    // Voice activity detection
    let silenceCount = 0;
    let speaking = false;
    const SILENCE_THRESHOLD = 0.008;
    const SILENCE_LIMIT = 25;

    function checkVAD(buf: Float32Array) {
        let max = 0;
        for (let i = 0; i < buf.length; i++) if (Math.abs(buf[i]) > max) max = Math.abs(buf[i]);
        if (max > SILENCE_THRESHOLD) {
            silenceCount = 0;
            if (!speaking) { speaking = true; onVoiceActivity?.(true); }
        } else {
            silenceCount++;
            if (speaking && silenceCount > SILENCE_LIMIT) { speaking = false; onVoiceActivity?.(false); }
        }
    }

    const nativeRate = audioCtx.sampleRate;
    const targetRate = 16000;
    let stop: () => void;

    // Try AudioWorklet first (best quality, no crackling)
    try {
        await audioCtx.audioWorklet.addModule('/pcm-processor.js');
        const worklet = new AudioWorkletNode(audioCtx, 'pcm-processor', {
            processorOptions: { targetSampleRate: targetRate },
            numberOfOutputs: 0,
        });

        worklet.port.onmessage = (e) => {
            if (e.data.type !== 'pcm') return;
            const int16 = new Int16Array(e.data.buffer);
            // VAD check
            const f32 = new Float32Array(int16.length);
            for (let i = 0; i < int16.length; i++) f32[i] = int16[i] / 32768;
            checkVAD(f32);
            onChunk(int16ToBase64(int16));
        };

        source.connect(worklet);

        stop = () => {
            worklet.disconnect();
            source.disconnect();
            if (!existingStream) {
                stream.getTracks().forEach((t) => t.stop());
            }
            audioCtx.close();
        };
    } catch {
        // Fallback: ScriptProcessor with manual resampling
        const bufferSize = 4096;
        const ratio = nativeRate / targetRate;
        // @ts-ignore deprecated but needed as fallback
        const processor = audioCtx.createScriptProcessor(bufferSize, 1, 1);

        const accumulator: number[] = [];

        processor.onaudioprocess = (e: AudioProcessingEvent) => {
            const input = e.inputBuffer.getChannelData(0);
            checkVAD(input);

            // Downsample with linear interpolation
            const outLen = Math.floor(input.length / ratio);
            for (let i = 0; i < outLen; i++) {
                const pos = i * ratio;
                const idx = Math.floor(pos);
                const frac = pos - idx;
                const s0 = input[idx] || 0;
                const s1 = input[Math.min(idx + 1, input.length - 1)] || 0;
                accumulator.push(s0 + frac * (s1 - s0));
            }

            // Send in 100ms chunks
            const chunkSize = targetRate / 10;
            while (accumulator.length >= chunkSize) {
                const chunk = accumulator.splice(0, chunkSize);
                const int16 = new Int16Array(chunk.length);
                for (let i = 0; i < chunk.length; i++) {
                    const s = Math.max(-1, Math.min(1, chunk[i]));
                    int16[i] = s < 0 ? s * 0x8000 : s * 0x7fff;
                }
                onChunk(int16ToBase64(int16));
            }
        };

        source.connect(processor);
        processor.connect(audioCtx.destination);

        stop = () => {
            processor.disconnect();
            source.disconnect();
            if (!existingStream) {
                stream.getTracks().forEach((t) => t.stop());
            }
            audioCtx.close();
        };
    }

    return { stop, analyser };
}

function int16ToBase64(int16: Int16Array): string {
    const bytes = new Uint8Array(int16.buffer);
    let str = '';
    // Process in chunks to avoid stack overflow
    const chunkSize = 8192;
    for (let i = 0; i < bytes.length; i += chunkSize) {
        str += String.fromCharCode(...Array.from(bytes.subarray(i, i + chunkSize)));
    }
    return btoa(str);
}

// ─── PCM Audio Player — gapless scheduling ──────────────────────────────────

export class PCMAudioPlayer {
    private ctx: AudioContext;
    private gain: GainNode;
    private analyser: AnalyserNode;
    private queue: AudioBuffer[] = [];
    private playing = false;
    private nextTime = 0;
    private onStateChange?: (playing: boolean) => void;
    private API_SAMPLE_RATE = 24000;
    private activeSources: AudioBufferSourceNode[] = [];

    constructor(onStateChange?: (playing: boolean) => void) {
        // Create at native rate — browser will resample gracefully
        this.ctx = new AudioContext();
        this.analyser = this.ctx.createAnalyser();
        this.analyser.fftSize = 512;
        this.analyser.smoothingTimeConstant = 0.85;
        this.gain = this.ctx.createGain();
        this.gain.gain.value = 1.0;
        this.gain.connect(this.analyser);
        this.analyser.connect(this.ctx.destination);
        this.onStateChange = onStateChange;
        this.nextTime = 0;
    }

    getAnalyser() { return this.analyser; }

    enqueue(base64: string) {
        // Resume context if suspended (browser autoplay policy)
        if (this.ctx.state === 'suspended') {
            this.ctx.resume();
        }

        // Decode base64 → Uint8Array
        const binary = atob(base64);
        const bytes = new Uint8Array(binary.length);
        for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);

        // Int16 PCM → Float32
        const int16 = new Int16Array(bytes.buffer);
        const float32 = new Float32Array(int16.length);
        for (let i = 0; i < int16.length; i++) {
            float32[i] = int16[i] / 32768.0;
        }

        // Create buffer with API sample rate (browser resamples to ctx rate)
        const buf = this.ctx.createBuffer(1, float32.length, this.API_SAMPLE_RATE);
        buf.copyToChannel(float32, 0);

        this.queue.push(buf);
        if (!this.playing) this.playNext();
        else this.scheduleNext(); // schedule immediately if already playing
    }

    private playNext() {
        if (this.queue.length === 0) {
            this.playing = false;
            this.onStateChange?.(false);
            return;
        }

        if (!this.playing) {
            this.playing = true;
            this.onStateChange?.(true);
            // Start slightly in the future to avoid underruns
            this.nextTime = this.ctx.currentTime + 0.05;
        }

        this.scheduleNext();
    }

    private scheduleNext() {
        // Drain queue greedily, scheduling all available buffers
        while (this.queue.length > 0) {
            const buf = this.queue.shift()!;
            const src = this.ctx.createBufferSource();
            src.buffer = buf;
            src.connect(this.gain);

            const scheduledTime = Math.max(this.nextTime, this.ctx.currentTime + 0.02);
            src.start(scheduledTime);
            this.nextTime = scheduledTime + buf.duration;

            this.activeSources.push(src);

            src.onended = () => {
                this.activeSources = this.activeSources.filter(s => s !== src);
                if (this.queue.length === 0 && this.activeSources.length === 0) {
                    this.playing = false;
                    this.onStateChange?.(false);
                }
            };
        }
    }

    clear() {
        this.queue = [];
        // Stop all active sources immediately
        for (const src of this.activeSources) {
            try { src.stop(); } catch { /* ignore */ }
        }
        this.activeSources = [];
        this.playing = false;
        this.nextTime = 0;
        this.onStateChange?.(false);
    }

    close() {
        this.clear();
        this.ctx.close();
    }
}
