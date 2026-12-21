import { NextResponse } from 'next/server';
import { MsEdgeTTS, OUTPUT_FORMAT } from 'msedge-tts';
import { checkRateLimit, rateLimitResponse } from '../../../lib/rateLimit';

export async function GET(request) {
  try {
    const rl = checkRateLimit(request, { key: 'bank_tts', limit: 20, windowMs: 60_000 });
    if (!rl.allowed) return rateLimitResponse(rl.retryAfterSec);

    const { searchParams } = new URL(request.url);
    const text = String(searchParams.get('text') || '').trim().slice(0, 240);
    if (!text) {
      return NextResponse.json({ error: 'Missing text' }, { status: 400 });
    }

    // 1. Primary: Jeny's exact sweet Khmer voice (km-KH-SreymomNeural)
    try {
      const tts = new MsEdgeTTS();
      await tts.setMetadata('km-KH-SreymomNeural', OUTPUT_FORMAT.AUDIO_24KHZ_48KBITRATE_MONO_MP3);
      let streamObj;
      try {
        streamObj = tts.toStream(text, { rate: '+2%', pitch: '+4Hz' });
      } catch {
        streamObj = tts.toStream(text);
      }
      const { audioStream } = streamObj;
      const chunks = [];
      for await (const chunk of audioStream) {
        chunks.push(chunk);
      }
      const buf = Buffer.concat(chunks);
      if (buf.length > 0) {
        return new NextResponse(buf, {
          status: 200,
          headers: {
            'Content-Type': 'audio/mpeg',
            'Cache-Control': 'public, max-age=86400',
          },
        });
      }
    } catch (_) {}

    // 2. Fallback: Google Translate Khmer TTS
    const ttsUrl = `https://translate.google.com/translate_tts?ie=UTF-8&tl=km&client=tw-ob&q=${encodeURIComponent(text)}`;
    const upstream = await fetch(ttsUrl, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
      },
    });

    if (!upstream.ok) {
      return NextResponse.json({ error: 'TTS upstream failed' }, { status: 502 });
    }

    const audioBuffer = await upstream.arrayBuffer();
    return new NextResponse(audioBuffer, {
      status: 200,
      headers: {
        'Content-Type': 'audio/mpeg',
        'Cache-Control': 'public, max-age=86400',
      },
    });
  } catch (err) {
    return NextResponse.json({ error: err?.message || 'TTS error' }, { status: 500 });
  }
}
