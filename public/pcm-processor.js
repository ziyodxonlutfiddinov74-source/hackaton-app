/**
 * PCM AudioWorklet Processor
 * Captures mic audio at native sample rate, downsamples to 16kHz, sends as Int16 PCM
 */
class PCMProcessor extends AudioWorkletProcessor {
    constructor(options) {
        super();
        this._targetRate = (options && options.processorOptions && options.processorOptions.targetSampleRate) || 16000;
        this._inputRate = sampleRate; // globalThis.sampleRate from AudioWorkletGlobalScope
        this._ratio = this._inputRate / this._targetRate;
        this._buffer = new Float32Array(0);
        this._phase = 0;
        this._chunkSize = this._targetRate / 10; // 100ms chunks
        this._accumulated = [];
        this._accumulatedCount = 0;
    }

    process(inputs) {
        const input = inputs[0];
        if (!input || !input[0] || input[0].length === 0) return true;

        const samples = input[0]; // 128 frames at native rate

        // Downsample using linear interpolation
        const outLength = Math.floor(samples.length / this._ratio);
        for (let i = 0; i < outLength; i++) {
            const srcPos = i * this._ratio;
            const srcIdx = Math.floor(srcPos);
            const frac = srcPos - srcIdx;
            const s0 = samples[srcIdx] || 0;
            const s1 = samples[Math.min(srcIdx + 1, samples.length - 1)] || 0;
            this._accumulated.push(s0 + frac * (s1 - s0));
            this._accumulatedCount++;
        }

        // Send when we have enough samples (~100ms)
        if (this._accumulatedCount >= this._chunkSize) {
            const chunk = this._accumulated.splice(0, this._chunkSize);
            this._accumulatedCount -= this._chunkSize;

            // Convert float32 → int16
            const int16 = new Int16Array(chunk.length);
            for (let i = 0; i < chunk.length; i++) {
                const s = Math.max(-1, Math.min(1, chunk[i]));
                int16[i] = s < 0 ? s * 0x8000 : s * 0x7fff;
            }
            this.port.postMessage({ type: 'pcm', buffer: int16.buffer }, [int16.buffer]);
        }

        return true;
    }
}

registerProcessor('pcm-processor', PCMProcessor);
