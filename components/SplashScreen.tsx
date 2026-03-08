'use client';

import { useEffect, useRef, useState, useCallback } from 'react';
import Image from 'next/image';

interface SplashScreenProps {
    onDone: (stream: MediaStream) => void;
}

export default function SplashScreen({ onDone }: SplashScreenProps) {
    const canvasRef = useRef<HTMLCanvasElement>(null);
    // Start visible immediately so logos show right away
    const [phase, setPhase] = useState<'show' | 'requesting' | 'done' | 'exit'>('show');
    const [permStatus, setPermStatus] = useState<'waiting' | 'granted' | 'denied'>('waiting');
    const onDoneRef = useRef(onDone);
    onDoneRef.current = onDone;

    // Particle canvas
    useEffect(() => {
        const canvas = canvasRef.current;
        if (!canvas) return;
        const ctx = canvas.getContext('2d');
        if (!ctx) return;

        canvas.width = window.innerWidth;
        canvas.height = window.innerHeight;

        const particles: { x: number; y: number; vx: number; vy: number; r: number; alpha: number; color: string }[] = [];
        const colors = ['#00ff88', '#00ccff', '#aa88ff', '#ff6fb7'];

        for (let i = 0; i < 120; i++) {
            particles.push({
                x: Math.random() * canvas.width,
                y: Math.random() * canvas.height,
                vx: (Math.random() - 0.5) * 0.5,
                vy: (Math.random() - 0.5) * 0.5,
                r: Math.random() * 2.5 + 0.5,
                alpha: Math.random() * 0.5 + 0.1,
                color: colors[Math.floor(Math.random() * colors.length)],
            });
        }

        let raf: number;
        const draw = () => {
            raf = requestAnimationFrame(draw);
            ctx.clearRect(0, 0, canvas.width, canvas.height);
            for (const p of particles) {
                p.x += p.vx;
                p.y += p.vy;
                if (p.x < 0) p.x = canvas.width;
                if (p.x > canvas.width) p.x = 0;
                if (p.y < 0) p.y = canvas.height;
                if (p.y > canvas.height) p.y = 0;
                ctx.beginPath();
                ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
                ctx.fillStyle = p.color;
                ctx.globalAlpha = p.alpha;
                ctx.fill();
            }
            ctx.globalAlpha = 1;
        };
        draw();
        return () => cancelAnimationFrame(raf);
    }, []);

    // Request ONLY microphone permission — no camera
    const requestPerms = useCallback(async () => {
        setPhase('requesting');
        let stream: MediaStream;
        try {
            stream = await navigator.mediaDevices.getUserMedia({
                audio: {
                    echoCancellation: true,
                    noiseSuppression: true,
                    autoGainControl: true,
                },
                video: false,
            });
            setPermStatus('granted');
        } catch {
            stream = new MediaStream();
            setPermStatus('denied');
        }

        setPhase('done');
        setTimeout(() => setPhase('exit'), 800);
        setTimeout(() => onDoneRef.current(stream), 1400);
    }, []);

    // Show logos for 2s then request permissions
    useEffect(() => {
        const t = setTimeout(() => requestPerms(), 2200);
        return () => clearTimeout(t);
    }, [requestPerms]);

    const statusIcon = permStatus === 'granted' ? '✓' : permStatus === 'denied' ? '✗' : '⏳';
    const statusText = {
        waiting: 'Yuklanmoqda...',
        granted: 'Ruxsatlar berildi',
        denied: 'Mikrofon ruxsati kerak',
    }[permStatus];

    return (
        <div className={`splash-root ${phase}`}>
            <canvas ref={canvasRef} className="splash-canvas" />
            <div className="splash-glow" />
            <div className="splash-glow-2" />

            <div className="splash-content">
                {/* Logos */}
                <div className="splash-logos">
                    <div className="splash-logo-wrap">
                        <Image src="/hokimyat_logo.png" alt="Hokimlik" width={150} height={150} className="splash-logo" />
                    </div>
                    <div className="splash-logo-divider">
                        <div className="splash-logo-line" />
                        <span className="splash-x">×</span>
                        <div className="splash-logo-line" />
                    </div>
                    <div className="splash-logo-wrap">
                        <Image src="/logo.png" alt="Turon" width={150} height={150} className="splash-logo" />
                    </div>
                </div>

                {/* Title */}
                <div className="splash-title-group">
                    <div className="splash-edition">BIRINCHI</div>
                    <h1 className="splash-title">HACKATHON</h1>
                    <div className="splash-subtitle">Marhamat × Turon</div>
                </div>

                {/* Date badge */}
                <div className="splash-date-badge">
                    <span className="splash-date-dot" />
                    <span>12-Mart 2026 · Marhamat tumani</span>
                </div>

                {/* Status area */}
                <div className={`splash-status-box ${phase}`}>
                    {phase === 'requesting' ? (
                        <>
                            <span className="splash-perm-icon">🎤</span>
                            <p className="splash-perm-text">Mikrofon ruxsati so&apos;ralmoqda...</p>
                            <p className="splash-perm-sub">Brauzer so&apos;rovida &quot;Ruxsat berish&quot;ni bosing</p>
                        </>
                    ) : phase === 'done' || phase === 'exit' ? (
                        <>
                            <span className={`splash-status-icon ${permStatus}`}>{statusIcon}</span>
                            <p className={`splash-status-text ${permStatus}`}>{statusText}</p>
                        </>
                    ) : (
                        <div className="splash-loader-bar">
                            <div className="splash-loader-fill show" />
                        </div>
                    )}
                </div>
            </div>
        </div>
    );
}
