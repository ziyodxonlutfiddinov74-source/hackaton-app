'use client';

import { useEffect, useRef } from 'react';

interface AudioVisualizerProps {
    analyser: AnalyserNode | null;
    isActive: boolean;
    color?: string;
    barCount?: number;
}

export default function AudioVisualizer({
    analyser,
    isActive,
    color = '#00ff88',
    barCount = 48,
}: AudioVisualizerProps) {
    const canvasRef = useRef<HTMLCanvasElement>(null);
    const animFrameRef = useRef<number>(0);

    useEffect(() => {
        const canvas = canvasRef.current;
        if (!canvas) return;
        const ctx = canvas.getContext('2d');
        if (!ctx) return;

        const draw = () => {
            animFrameRef.current = requestAnimationFrame(draw);

            const W = canvas.width;
            const H = canvas.height;
            ctx.clearRect(0, 0, W, H);

            if (!analyser || !isActive) {
                // Draw idle flat bars
                const barW = (W / barCount) * 0.6;
                const gap = (W / barCount) * 0.4;
                for (let i = 0; i < barCount; i++) {
                    const x = i * (barW + gap);
                    const barH = 2;
                    ctx.fillStyle = `${color}33`;
                    ctx.beginPath();
                    ctx.roundRect(x, H / 2 - barH / 2, barW, barH, 2);
                    ctx.fill();
                }
                return;
            }

            const dataArray = new Uint8Array(analyser.frequencyBinCount);
            analyser.getByteFrequencyData(dataArray);

            const barW = (W / barCount) * 0.6;
            const gap = (W / barCount) * 0.4;

            for (let i = 0; i < barCount; i++) {
                const dataIndex = Math.floor((i / barCount) * dataArray.length);
                const value = dataArray[dataIndex] / 255;
                const barH = Math.max(2, value * H * 0.9);
                const x = i * (barW + gap);
                const y = (H - barH) / 2;

                // Gradient per bar
                const gradient = ctx.createLinearGradient(x, y + barH, x, y);
                gradient.addColorStop(0, `${color}aa`);
                gradient.addColorStop(0.5, color);
                gradient.addColorStop(1, `${color}dd`);

                ctx.fillStyle = gradient;
                ctx.shadowColor = color;
                ctx.shadowBlur = value * 15;
                ctx.beginPath();
                ctx.roundRect(x, y, barW, barH, 3);
                ctx.fill();
                ctx.shadowBlur = 0;
            }
        };

        draw();

        return () => {
            cancelAnimationFrame(animFrameRef.current);
        };
    }, [analyser, isActive, color, barCount]);

    useEffect(() => {
        const canvas = canvasRef.current;
        if (!canvas) return;

        const resize = () => {
            const rect = canvas.parentElement?.getBoundingClientRect();
            if (rect) {
                canvas.width = rect.width;
                canvas.height = rect.height;
            }
        };

        resize();
        window.addEventListener('resize', resize);
        return () => window.removeEventListener('resize', resize);
    }, []);

    return (
        <canvas
            ref={canvasRef}
            className="w-full h-full"
            style={{ display: 'block' }}
        />
    );
}
