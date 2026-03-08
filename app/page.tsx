'use client';

import SplashScreen from '@/components/SplashScreen';
import VoiceInteraction from '@/components/VoiceInteraction';
import { useState, useCallback } from 'react';

export default function Home() {
  const [showMain, setShowMain] = useState(false);
  const [stream, setStream] = useState<MediaStream | undefined>(undefined);

  const handleSplashDone = useCallback((s: MediaStream) => {
    setStream(s);
    setShowMain(true);
  }, []);

  if (!showMain) {
    return <SplashScreen onDone={handleSplashDone} />;
  }

  return <VoiceInteraction initialStream={stream} />;
}
