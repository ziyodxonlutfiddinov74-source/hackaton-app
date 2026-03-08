'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Image from 'next/image';
import AudioVisualizer from './AudioVisualizer';
import { GeminiLiveClient, SessionState } from '@/lib/gemini-live-client';
import { startMicrophoneCapture, PCMAudioPlayer, MicrophoneCapture } from '@/lib/audio-utils';

const STATE_LABELS: Record<SessionState, string> = {
    idle: 'Ulanyapti...',
    connecting: 'Ulanyapti...',
    listening: 'Tinglayapman...',
    thinking: "O'ylayapman...",
    speaking: 'Gapirmoqda...',
};

const STATE_COLORS: Record<SessionState, string> = {
    idle: '#00ff88',
    connecting: '#ffaa00',
    listening: '#00ff88',
    thinking: '#aa88ff',
    speaking: '#00ccff',
};

interface VoiceInteractionProps {
    initialStream?: MediaStream;
}

export default function VoiceInteraction({ initialStream }: VoiceInteractionProps) {
    const [sessionState, setSessionState] = useState<SessionState>('idle');
    const [isRunning, setIsRunning] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [micAnalyser, setMicAnalyser] = useState<AnalyserNode | null>(null);
    const [aiAnalyser, setAiAnalyser] = useState<AnalyserNode | null>(null);

    const clientRef = useRef<GeminiLiveClient | null>(null);
    const micRef = useRef<MicrophoneCapture | null>(null);
    const playerRef = useRef<PCMAudioPlayer | null>(null);
    const orbCanvasRef = useRef<HTMLCanvasElement>(null);
    const animRef = useRef<number>(0);
    const retryTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

    const color = STATE_COLORS[sessionState];

    // ─── Orb Animation ────────────────────────────────────────────────────────
    useEffect(() => {
        const canvas = orbCanvasRef.current;
        if (!canvas) return;
        const ctx = canvas.getContext('2d');
        if (!ctx) return;

        const SIZE = 280;
        canvas.width = SIZE;
        canvas.height = SIZE;
        const cx = SIZE / 2;
        const cy = SIZE / 2;

        let t = 0;
        const draw = () => {
            animRef.current = requestAnimationFrame(draw);
            t += 0.012;
            ctx.clearRect(0, 0, SIZE, SIZE);

            const hexToRgb = (hex: string) => {
                const r = parseInt(hex.slice(1, 3), 16);
                const g = parseInt(hex.slice(3, 5), 16);
                const b = parseInt(hex.slice(5, 7), 16);
                return `${r},${g},${b}`;
            };
            const rgb = hexToRgb(color);

            // Outer glow rings
            const ringCount = sessionState === 'speaking' ? 5 : sessionState === 'listening' ? 4 : 2;
            for (let i = 0; i < ringCount; i++) {
                const phase = t + i * 0.5;
                const progress = (Math.sin(phase) + 1) / 2;
                const r = 88 + progress * (128 + i * 12 - 88);
                const alpha = (1 - progress) * (sessionState === 'idle' ? 0.15 : 0.35);
                ctx.beginPath();
                ctx.arc(cx, cy, r, 0, Math.PI * 2);
                ctx.strokeStyle = `rgba(${rgb},${alpha})`;
                ctx.lineWidth = 1.5;
                ctx.stroke();
            }

            // Core orb gradient
            const grad = ctx.createRadialGradient(cx - 22, cy - 22, 6, cx, cy, 88);
            grad.addColorStop(0, `rgba(${rgb},0.65)`);
            grad.addColorStop(0.35, `rgba(${rgb},0.22)`);
            grad.addColorStop(0.75, `rgba(${rgb},0.07)`);
            grad.addColorStop(1, `rgba(${rgb},0.0)`);
            ctx.beginPath();
            ctx.arc(cx, cy, 88, 0, Math.PI * 2);
            ctx.fillStyle = grad;
            ctx.fill();

            // Shimmer highlight
            const shimmer = ctx.createRadialGradient(cx - 30, cy - 30, 2, cx - 20, cy - 20, 40);
            shimmer.addColorStop(0, `rgba(255,255,255,0.18)`);
            shimmer.addColorStop(1, `rgba(255,255,255,0.0)`);
            ctx.beginPath();
            ctx.arc(cx, cy, 88, 0, Math.PI * 2);
            ctx.fillStyle = shimmer;
            ctx.fill();

            // Border
            ctx.beginPath();
            ctx.arc(cx, cy, 88, 0, Math.PI * 2);
            ctx.strokeStyle = `rgba(${rgb},${sessionState === 'idle' ? 0.3 : 0.65})`;
            ctx.lineWidth = 2;
            ctx.stroke();

            // Frequency bars when listening/speaking
            if (sessionState === 'listening' || sessionState === 'speaking') {
                const active = sessionState === 'speaking' ? aiAnalyser : micAnalyser;
                if (active) {
                    const data = new Uint8Array(active.frequencyBinCount);
                    active.getByteFrequencyData(data);
                    const bars = 24;
                    const barR = 62;
                    for (let i = 0; i < bars; i++) {
                        const angle = (i / bars) * Math.PI * 2 - Math.PI / 2;
                        const val = data[Math.floor((i / bars) * data.length)] / 255;
                        const barH = 8 + val * 28;
                        const x1 = cx + Math.cos(angle) * barR;
                        const y1 = cy + Math.sin(angle) * barR;
                        const x2 = cx + Math.cos(angle) * (barR + barH);
                        const y2 = cy + Math.sin(angle) * (barR + barH);
                        ctx.beginPath();
                        ctx.moveTo(x1, y1);
                        ctx.lineTo(x2, y2);
                        ctx.strokeStyle = `rgba(${rgb},${0.55 + val * 0.45})`;
                        ctx.lineWidth = 3;
                        ctx.lineCap = 'round';
                        ctx.stroke();
                    }
                }
            } else if (sessionState === 'thinking') {
                for (let i = 0; i < 4; i++) {
                    const angle = t * 1.8 + (i * Math.PI * 2) / 4;
                    const x = cx + Math.cos(angle) * 48;
                    const y = cy + Math.sin(angle) * 48;
                    const size = 4 + Math.sin(t * 3 + i) * 2;
                    ctx.beginPath();
                    ctx.arc(x, y, size, 0, Math.PI * 2);
                    ctx.fillStyle = `rgba(${rgb},0.85)`;
                    ctx.fill();
                }
            } else if (sessionState === 'connecting') {
                ctx.beginPath();
                ctx.arc(cx, cy, 55, t * 2.5, t * 2.5 + Math.PI * 1.4);
                ctx.strokeStyle = `rgba(${rgb},0.85)`;
                ctx.lineWidth = 3.5;
                ctx.lineCap = 'round';
                ctx.stroke();
            }

            // Mic icon for idle/connecting
            if (sessionState === 'idle' || sessionState === 'connecting') {
                ctx.fillStyle = `rgba(${rgb},0.85)`;
                ctx.beginPath();
                ctx.roundRect(cx - 9, cy - 22, 18, 28, 9);
                ctx.fill();
                ctx.beginPath();
                ctx.arc(cx, cy + 14, 14, Math.PI, 0);
                ctx.strokeStyle = `rgba(${rgb},0.85)`;
                ctx.lineWidth = 3;
                ctx.stroke();
                ctx.beginPath();
                ctx.moveTo(cx, cy + 28);
                ctx.lineTo(cx, cy + 35);
                ctx.stroke();
                ctx.beginPath();
                ctx.moveTo(cx - 9, cy + 35);
                ctx.lineTo(cx + 9, cy + 35);
                ctx.stroke();
            }
        };

        draw();
        return () => cancelAnimationFrame(animRef.current);
    }, [sessionState, color, micAnalyser, aiAnalyser]);

    // ─── Stop ─────────────────────────────────────────────────────────────────
    const stop = useCallback(() => {
        if (retryTimerRef.current) { clearTimeout(retryTimerRef.current); retryTimerRef.current = null; }
        micRef.current?.stop();
        micRef.current = null;
        setMicAnalyser(null);
        playerRef.current?.close();
        playerRef.current = null;
        setAiAnalyser(null);
        clientRef.current?.disconnect();
        clientRef.current = null;
        setIsRunning(false);
        setSessionState('idle');
    }, []);

    // ─── Start ────────────────────────────────────────────────────────────────
    const start = useCallback(async (stream?: MediaStream) => {
        const apiKey = process.env.NEXT_PUBLIC_GOOGLE_API_KEY;
        if (!apiKey || apiKey === 'your_api_key_here') {
            setError('.env.local faylida NEXT_PUBLIC_GOOGLE_API_KEY kiriting va serverni qayta ishga tushiring.');
            return;
        }

        setError(null);
        setIsRunning(true);
        setSessionState('connecting');

        // Resume AudioContext (needed after user‐gesture splash)
        const player = new PCMAudioPlayer();
        playerRef.current = player;
        setAiAnalyser(player.getAnalyser());

        const client = new GeminiLiveClient(apiKey);
        clientRef.current = client;

        client.addEventListener(async (event) => {
            switch (event.type) {
                case 'state_change':
                    if (event.state) setSessionState(event.state);
                    break;

                case 'connected':
                    try {
                        // Use audio tracks from splash stream if available
                        const audioStream = stream && stream.getAudioTracks().length > 0
                            ? (() => {
                                const s = new MediaStream();
                                stream.getAudioTracks().forEach(t => s.addTrack(t));
                                return s;
                            })()
                            : undefined;

                        const mic = await startMicrophoneCapture(
                            (b64) => client.sendAudioChunk(b64),
                            (active) => client.sendActivitySignal(active),
                            audioStream
                        );
                        micRef.current = mic;
                        setMicAnalyser(mic.analyser);
                    } catch {
                        setError('Mikrofon ruxsati kerak! Brauzer sozlamalaridan ruxsat bering.');
                        stop();
                    }
                    break;

                case 'audio':
                    if (event.data) {
                        const { audioData } = event.data as { audioData: string; mimeType: string };
                        player.enqueue(audioData);
                    }
                    break;

                case 'interrupted':
                    player.clear();
                    setSessionState('listening');
                    break;


                case 'error':
                    // Auto-retry once after 2s on WebSocket error
                    setError(null);
                    stop();
                    retryTimerRef.current = setTimeout(() => {
                        start(stream);
                    }, 2000);
                    break;

                case 'disconnected':
                    stop();
                    break;
            }
        });

        client.connect();
    }, [stop]);

    // ─── Auto-start on mount ──────────────────────────────────────────────────
    useEffect(() => {
        // Small delay ensures AudioContext works after splash permission grant
        const t = setTimeout(() => start(initialStream), 300);
        return () => {
            clearTimeout(t);
            stop();
        };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    const isListening = sessionState === 'listening';
    const isSpeaking = sessionState === 'speaking';

    return (
        <div className="vi-root">
            {/* Ambient background blobs */}
            <div className="vi-blob vi-blob-1" style={{ background: color }} />
            <div className="vi-blob vi-blob-2" style={{ background: color === '#00ff88' ? '#00ccff' : color }} />
            <div className="vi-blob vi-blob-3" />

            {/* Header */}
            <header className="vi-header">
                <div className="vi-header-logos">
                    <div className="vi-header-logo">
                        <Image src="/hokimyat_logo.png" alt="Hokimlik" width={56} height={56} style={{ objectFit: 'contain' }} />
                    </div>
                    <div className="vi-header-info">
                        <span className="vi-header-title">1-HACKATHON</span>
                        <span className="vi-header-sub">12-Mart 2026 · Marhamat</span>
                    </div>
                    <div className="vi-header-logo">
                        <Image src="/logo.png" alt="Turon" width={56} height={56} style={{ objectFit: 'contain' }} />
                    </div>
                </div>
            </header>

            {/* Main */}
            <main className="vi-main">
                {/* Orb Section */}
                <div className="vi-orb-section">
                    <div className="vi-ring vi-ring-1" style={{ borderColor: `${color}18` }} />
                    <div className="vi-ring vi-ring-2" style={{ borderColor: `${color}10` }} />
                    <div className="vi-ring vi-ring-3" style={{ borderColor: `${color}08` }} />

                    <div className="vi-orb-wrap">
                        <canvas ref={orbCanvasRef} className="vi-orb-canvas" />
                    </div>

                    {/* State label */}
                    <div className="vi-state-pill" style={{ borderColor: `${color}40`, background: `${color}0d` }}>
                        <span className="vi-state-dot" style={{ background: color, boxShadow: `0 0 10px ${color}` }} />
                        <span className="vi-state-text" style={{ color }}>{STATE_LABELS[sessionState]}</span>
                    </div>
                </div>

                {/* Visualizers */}
                <div className="vi-vis-row">
                    <div className="vi-vis-card">
                        <p className="vi-vis-title" style={{ color: '#00ff88' }}>
                            <span className="vi-vis-dot" style={{ background: '#00ff88' }} />
                            Sizning ovoz
                        </p>
                        <div className="vi-vis-canvas">
                            <AudioVisualizer analyser={micAnalyser} isActive={isListening} color="#00ff88" barCount={40} />
                        </div>
                    </div>
                    <div className="vi-vis-card">
                        <p className="vi-vis-title" style={{ color: '#00ccff' }}>
                            <span className="vi-vis-dot" style={{ background: '#00ccff' }} />
                            AI ovoz
                        </p>
                        <div className="vi-vis-canvas">
                            <AudioVisualizer analyser={aiAnalyser} isActive={isSpeaking} color="#00ccff" barCount={40} />
                        </div>
                    </div>
                </div>

                {/* Error */}
                {error && (
                    <div className="vi-error">
                        <span>⚠️ {error}</span>
                        <button onClick={() => { setError(null); start(initialStream); }} className="vi-retry-btn">
                            Qayta urinish
                        </button>
                    </div>
                )}

                {/* Bottom chips */}
                <div className="vi-bottom-row">
                    <div className="vi-info-chips">
                        {[
                            { icon: '💻', label: 'Dasturlash' },
                            { icon: '🤖', label: "Sun'iy Intellekt" },
                            { icon: '📱', label: 'Mobil & Web' },
                        ].map((t) => (
                            <div key={t.label} className="vi-info-chip">
                                <span>{t.icon}</span>
                                <span>{t.label}</span>
                            </div>
                        ))}
                    </div>

                    <a href="/nizom.pdf" target="_blank" rel="noopener noreferrer" className="vi-nizom-link">
                        📄 Nizomni ko&apos;rish
                    </a>
                </div>

                {/* Stop button */}
                {isRunning && (
                    <button onClick={stop} className="vi-stop-btn" title="To'xtatish">
                        <span className="vi-stop-icon" />
                    </button>
                )}
            </main>

            {/* Footer */}
            <footer className="vi-footer">
                <a
                    href="https://forms.gle/axnXmq6bL7XuhMjD7"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="vi-register-btn"
                >
                    📝 Ro&apos;yxatdan o&apos;tish
                </a>
                <span className="vi-footer-text">
                    © 2026 &nbsp;·&nbsp;{' '}
                    <a
                        href="https://t.me/turonntm95"
                        target="_blank"
                        rel="noopener noreferrer"
                        className="vi-footer-link"
                    >
                        TURON
                    </a>
                    {' '}o&apos;quv markazi tomonidan ishlab chiqilgan
                </span>
            </footer>
        </div>
    );
}
