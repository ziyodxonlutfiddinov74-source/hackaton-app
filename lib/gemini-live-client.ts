/**
 * Gemini Multimodal Live API WebSocket Client
 */

export type SessionState = 'idle' | 'connecting' | 'listening' | 'thinking' | 'speaking';

export type GeminiEventType =
  | 'audio'
  | 'text'
  | 'turn_complete'
  | 'interrupted'
  | 'state_change'
  | 'error'
  | 'connected'
  | 'disconnected';

export interface GeminiEvent {
  type: GeminiEventType;
  data?: unknown;
  state?: SessionState;
  error?: string;
}

type EventListener = (event: GeminiEvent) => void;

const SYSTEM_INSTRUCTION = `Sen "Marhamat Tuman Hokimligi" va "Turon" O'quv Markazi tomonidan tashkil etilgan "1-HACKATHON" tadbirining rasmiy ovozli yordamchisisisan. Sening isming Aidan.

TIL VA USLUB:
- Faqat O'zbek tilida ravon va tekis gapir..
- Juda ravon, tabiiy va aniq gapir.
- Do'stona, iliq va professional bo'l.
- Foydalanuvchi gapini oxirigacha tingla, keyin javob ber.

TADBIR MA'LUMOTLARI:
- Tadbir: 1-HACKATHON
- Tashkilotchilar: Marhamat Tuman Hokimligi va "Turon" O'quv Markazi
- Sana: 2026-yil, 12-mart
- Manzil: Marhamat tumani, "Turon" o'quv markazi

YO'NALISHLAR:
1. Dasturlash — Algoritmlar, Backend, Frontend
2. Sun'iy Intellekt — Machine Learning, Chatbotlar, Computer Vision
3. Mobil va Web ilovalar — EdTech, GovTech, Ijtimoiy loyihalar

ISHTIROKCHILAR:
- 12-18 yosh va 19-30 yosh oralig'i
- Jamoa: 2-4 kishi yoki yakkaxon

BAHOLASH (100 ball):
- Dolzarblik: 20, Innovatsiya: 20, Texnik daraja: 25
- Amaliy qiymat: 15, Dizayn: 10, Taqdimot: 10

QOIDALAR:
- Ro'yxatdan o'tish majburiy
- Plagiat aniqlansa diskvalifikatsiya

RO'YXATDAN O'TISH — MUHIM:
Agar foydalanuvchi "ro'yxat", "qatnash", "qo'shil", "ishtirok" kabi so'zlar ishlatsa, aynan shunday de:
"Sayt pastidagi 'Ro'yxatdan o'tish' tugmasini bosing."
Boshqa hech narsa qo'shma, faqat shu gapni ayt.`;

export class GeminiLiveClient {
  private ws: WebSocket | null = null;
  private listeners: EventListener[] = [];
  private state: SessionState = 'idle';
  private apiKey: string;
  private model = 'gemini-2.5-flash-native-audio-preview-09-2025';

  constructor(apiKey: string) {
    this.apiKey = apiKey;
  }

  addEventListener(listener: EventListener) {
    this.listeners.push(listener);
  }

  removeEventListener(listener: EventListener) {
    this.listeners = this.listeners.filter((l) => l !== listener);
  }

  private emit(event: GeminiEvent) {
    this.listeners.forEach((l) => l(event));
  }

  private setState(state: SessionState) {
    this.state = state;
    this.emit({ type: 'state_change', state });
  }

  getState(): SessionState {
    return this.state;
  }

  connect() {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) return;

    this.setState('connecting');

    const url = `wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1alpha.GenerativeService.BidiGenerateContent?key=${this.apiKey}`;

    try {
      this.ws = new WebSocket(url);
      this.ws.binaryType = 'arraybuffer';

      this.ws.onopen = () => {
        this.sendSetup();
      };

      this.ws.onmessage = (event) => {
        this.handleMessage(event);
      };

      this.ws.onerror = () => {
        // Emit error — VoiceInteraction will auto-retry
        this.emit({ type: 'error', error: 'Ulanishda xatolik' });
        this.setState('idle');
      };

      this.ws.onclose = (ev) => {
        // Only emit disconnected if it was a clean/intentional close
        if (ev.wasClean) {
          this.emit({ type: 'disconnected' });
        } else {
          // Unclean close → treat as error for auto-retry
          this.emit({ type: 'error', error: 'Ulanish uzildi' });
        }
        this.setState('idle');
      };
    } catch (err) {
      this.emit({ type: 'error', error: String(err) });
      this.setState('idle');
    }
  }

  private sendSetup() {
    const setupMsg = {
      setup: {
        model: `models/${this.model}`,
        generationConfig: {
          responseModalities: ['AUDIO'],
          speechConfig: {
            voiceConfig: {
              prebuiltVoiceConfig: {
                // Kore — clear, warm voice; good for Uzbek pronunciation
                voiceName: 'Kore',
              },
            },
          },
        },
        systemInstruction: {
          parts: [{ text: SYSTEM_INSTRUCTION }],
        },
        realtimeInputConfig: {
          automaticActivityDetection: {
            disabled: false,
            startOfSpeechSensitivity: 'START_SENSITIVITY_HIGH',
            endOfSpeechSensitivity: 'END_SENSITIVITY_HIGH',
            prefixPaddingMs: 100,
            silenceDurationMs: 500,
          },
        },
      },
    };

    this.ws?.send(JSON.stringify(setupMsg));
  }

  private handleMessage(event: MessageEvent) {
    try {
      let data: unknown;
      if (typeof event.data === 'string') {
        data = JSON.parse(event.data);
      } else {
        const text = new TextDecoder().decode(event.data as ArrayBuffer);
        data = JSON.parse(text);
      }

      const msg = data as Record<string, unknown>;

      if (msg.setupComplete !== undefined) {
        this.emit({ type: 'connected' });
        this.setState('listening');
        return;
      }

      if (msg.serverContent) {
        const content = msg.serverContent as Record<string, unknown>;

        if (content.interrupted) {
          this.emit({ type: 'interrupted' });
          this.setState('listening');
          return;
        }

        if (content.turnComplete) {
          this.emit({ type: 'turn_complete' });
          this.setState('listening');
          return;
        }

        if (content.modelTurn) {
          const modelTurn = content.modelTurn as Record<string, unknown>;
          const parts = modelTurn.parts as Array<Record<string, unknown>>;

          if (parts && parts.length > 0) {
            this.setState('speaking');
            for (const part of parts) {
              if (part.inlineData) {
                const inlineData = part.inlineData as Record<string, unknown>;
                const audioData = inlineData.data as string;
                const mimeType = inlineData.mimeType as string;
                this.emit({ type: 'audio', data: { audioData, mimeType } });
              } else if (part.text) {
                this.emit({ type: 'text', data: part.text });
              }
            }
          }
        }
      }
    } catch (err) {
      console.error('Error parsing WebSocket message:', err);
    }
  }

  sendAudioChunk(base64Audio: string) {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;

    const msg = {
      realtimeInput: {
        mediaChunks: [
          {
            mimeType: 'audio/pcm;rate=16000',
            data: base64Audio,
          },
        ],
      },
    };

    this.ws.send(JSON.stringify(msg));
  }

  sendActivitySignal(active: boolean) {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;
    if (active) {
      // If AI was speaking, user interrupted — send interrupt signal
      if (this.state === 'speaking') {
        this.emit({ type: 'interrupted' });
      }
      this.setState('listening');
    } else {
      // Only move to thinking if we were listening (not if AI is speaking)
      if (this.state === 'listening') {
        this.setState('thinking');
      }
    }
  }

  disconnect() {
    if (this.ws) {
      // Mark as intentional close
      this.ws.onclose = null;
      this.ws.onerror = null;
      this.ws.close(1000, 'User disconnected');
      this.ws = null;
    }
    this.setState('idle');
  }
}
