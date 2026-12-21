import { ESLint } from 'eslint';
import { describe, expect, it } from 'vitest';

/** Boundary-Test für ADR-001: Die Lint-Regeln zu den Modul-Grenzen greifen wirklich. */
const eslint = new ESLint();

async function regelVerstoesse(pfad: string, code: string): Promise<string[]> {
  const [ergebnis] = await eslint.lintText(code, { filePath: pfad });
  return (ergebnis?.messages ?? [])
    .filter((m) => m.ruleId === 'no-restricted-imports')
    .map((m) => m.message);
}

describe('Modul-Grenzen', () => {
  it('Bemaßung darf three nicht importieren', async () => {
    const v = await regelVerstoesse('src/core/bemassung/index.ts', "import * as THREE from 'three';\nexport const x = THREE;\n");
    expect(v.join()).toContain('Bemaßung bleibt rein');
  });

  it('Bemaßung darf web-ifc nicht importieren', async () => {
    const v = await regelVerstoesse('src/core/bemassung/index.ts', "import { IfcAPI } from 'web-ifc';\nexport const x = IfcAPI;\n");
    expect(v.length).toBeGreaterThan(0);
  });

  it('UI darf web-ifc nicht direkt importieren', async () => {
    const v = await regelVerstoesse('src/ui/main.ts', "import { IfcAPI } from 'web-ifc';\nexport const x = IfcAPI;\n");
    expect(v.join()).toContain('ADR-001');
  });

  it('IFC-Import darf web-ifc importieren', async () => {
    const v = await regelVerstoesse('src/core/ifc-import/index.ts', "import { IfcAPI } from 'web-ifc';\nexport const x = IfcAPI;\n");
    expect(v).toEqual([]);
  });
});
