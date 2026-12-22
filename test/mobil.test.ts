import { describe, expect, it } from 'vitest';
import { istAndroid } from '../src/ui/mobil';

describe('Android-Erkennung', () => {
  it('erkennt die Android-WebView', () => {
    expect(istAndroid('Mozilla/5.0 (Linux; Android 14; Pixel 8 Build/AP1A; wv) AppleWebKit/537.36 Chrome/131.0 Mobile Safari/537.36')).toBe(true);
  });

  it('lässt Desktop-Webviews unverändert', () => {
    expect(istAndroid('Mozilla/5.0 (Macintosh; Intel Mac OS X 14_0) AppleWebKit/605.1.15 (KHTML, like Gecko)')).toBe(false);
    expect(istAndroid('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Edg/131.0')).toBe(false);
  });
});
