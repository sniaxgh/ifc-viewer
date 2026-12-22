import { describe, expect, it } from 'vitest';
import { anzeigename } from '../src/ui/tauri-dateien';

describe('Anzeigename geöffneter Dateien', () => {
  it('nimmt den Dateinamen aus Desktop-Pfaden', () => {
    expect(anzeigename('/Users/papa/Pläne/Wand W1.ifc')).toBe('Wand W1.ifc');
    expect(anzeigename('C:\\Pläne\\Decke.ifc')).toBe('Decke.ifc');
  });

  it('liest den Namen aus Android-Adressen, wenn er drinsteht', () => {
    expect(anzeigename('content://com.android.externalstorage.documents/document/primary%3ADownload%2FDecke%20D1.ifc')).toBe('Decke D1.ifc');
  });

  it('nutzt einen neutralen Namen für Android-Adressen ohne Dateinamen', () => {
    expect(anzeigename('content://com.android.providers.downloads.documents/document/msf%3A1000000033')).toBe('Geöffnete Datei.ifc');
  });
});
