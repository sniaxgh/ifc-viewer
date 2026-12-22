// Barrierefreiheits-Prüfung im echten Browser (axe-core, WCAG 2.1 AA) plus Tastatur-Durchlauf.
// Aufruf: npm run test:a11y   (startet selbst einen Vite-Server)
// Umgebungsvariable CHROME_PATH: optionaler Pfad zu einem installierten Chrome.
import { chromium } from 'playwright';
import { AxeBuilder } from '@axe-core/playwright';
import { createServer } from 'vite';
import { fileURLToPath } from 'node:url';

const wurzel = fileURLToPath(new URL('..', import.meta.url));
const server = await createServer({ root: wurzel, server: { port: 1421, strictPort: true }, logLevel: 'error' });
await server.listen();

const browser = await chromium.launch({
  ...(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {}),
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
});
const kontext = await browser.newContext({ viewport: { width: 1280, height: 800 } });
const seite = await kontext.newPage();
let fehler = 0;

async function pruefe(zustand) {
  const ergebnis = await new AxeBuilder({ page: seite }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze();
  for (const v of ergebnis.violations) {
    fehler++;
    console.error(`✗ [${zustand}] ${v.id} (${v.impact}): ${v.help}`);
    for (const n of v.nodes.slice(0, 3)) console.error(`    ${n.target.join(' ')}: ${n.failureSummary?.split('\n')[1] ?? ''}`);
  }
  console.log(`${ergebnis.violations.length === 0 ? '✓' : '✗'} ${zustand}: ${ergebnis.passes.length} Regeln bestanden, ${ergebnis.violations.length} verletzt`);
}

function erwarte(bedingung, text) {
  if (bedingung) { console.log(`✓ ${text}`); return; }
  fehler++;
  console.error(`✗ ${text}`);
}

try {
  await seite.goto('http://localhost:1421/');
  await pruefe('Start ohne Datei');

  await seite.setInputFiles('#datei', `${wurzel}test/fixtures/wand-durchbruch-ifc4.ifc`);
  await seite.waitForFunction(() => document.getElementById('status')?.textContent?.includes('geladen'));
  await pruefe('Datei geladen');

  // Nur Tastatur: Sprunglink, Liste, Auswahl, 3D-Ansicht, Werkplan.
  await seite.keyboard.press('Tab');
  erwarte(await seite.evaluate(() => document.activeElement?.classList.contains('sprunglink')), 'Erster Tab-Stopp ist der Sprunglink');
  await seite.locator('#liste button').first().focus();
  await seite.keyboard.press('Enter');
  erwarte(await seite.locator('#liste button[aria-current="true"]').count() === 1, 'Enter wählt ein Fertigteil (aria-current)');
  erwarte((await seite.textContent('#status'))?.includes('ausgewählt') === true, 'Auswahl wird im Status angesagt');
  erwarte(await seite.locator('#masse table').count() >= 2, 'Maße stehen als Tabellen im Dokument');
  await pruefe('Fertigteil ausgewählt');

  await seite.locator('#ansicht canvas').focus();
  erwarte(await seite.evaluate(() => document.activeElement?.tagName === 'CANVAS'), '3D-Ansicht ist per Tastatur erreichbar');
  const vorher = await seite.locator('#ansicht canvas').screenshot();
  await seite.keyboard.press('ArrowLeft');
  await seite.waitForTimeout(150);
  const nachher = await seite.locator('#ansicht canvas').screenshot();
  erwarte(!vorher.equals(nachher), 'Pfeiltaste dreht die 3D-Ansicht');

  await seite.locator('.blick button[data-blick="oben"]').focus();
  await seite.keyboard.press('Enter');
  erwarte(await seite.locator('.blick button[aria-pressed="true"]').getAttribute('data-blick') === 'oben', 'Blickrichtung „Oben“ per Tastatur, aria-pressed folgt');
  // Mausklick: Bedienelemente über der 3D-Ansicht dürfen nicht vom Canvas verdeckt werden.
  await seite.locator('.blick button[data-blick="iso"]').click({ timeout: 3000 });
  erwarte(await seite.locator('.blick button[aria-pressed="true"]').getAttribute('data-blick') === 'iso', 'Blickrichtung per Mausklick erreichbar (nicht vom Canvas verdeckt)');

  await seite.locator('#werkplan').focus();
  await seite.keyboard.press('Enter');
  await seite.waitForSelector('dialog.werkplan[open]');
  erwarte(await seite.evaluate(() => document.activeElement?.textContent === 'PDF speichern'), 'Werkplan-Dialog setzt den Fokus auf „PDF speichern“');
  await pruefe('Werkplan-Dialog');
  await seite.keyboard.press('Escape');
  erwarte(await seite.evaluate(() => document.activeElement?.id === 'werkplan'), 'Escape schließt den Dialog, Fokus zurück auf „Werkplan …“');

  if (process.env.BELEGE) await seite.screenshot({ path: `${process.env.BELEGE}/a11y-desktop.png` });
  // Schmales Fenster bzw. Handy: gleiche Regeln, Knöpfe mindestens 44 px hoch.
  await seite.setViewportSize({ width: 390, height: 844 });
  await pruefe('Schmales Fenster (Handy)');
  const kleinste = await seite.evaluate(() => Math.min(...[...document.querySelectorAll('button')].filter((b) => b.offsetParent).map((b) => b.getBoundingClientRect().height)));
  erwarte(kleinste >= 44, `Knöpfe sind mindestens 44 px hoch (kleinster: ${Math.round(kleinste)} px)`);
  if (process.env.BELEGE) await seite.screenshot({ path: `${process.env.BELEGE}/a11y-handy.png` });

  // Einzelansicht: Datei mit mehreren Fertigteilen, eines allein zeigen und zurück.
  await seite.setViewportSize({ width: 1280, height: 800 });
  await seite.setInputFiles('#datei', `${wurzel}test/fixtures/mehrere-fertigteile-ifc4.ifc`);
  await seite.waitForFunction(() => document.getElementById('status')?.textContent?.includes('mehrere-fertigteile'));
  await seite.waitForFunction(() => document.getElementById('status')?.textContent?.includes('geladen'));
  erwarte(await seite.locator('#einzeln').isDisabled(), '„Nur dieses Teil“ ist ohne Auswahl gesperrt');
  await seite.locator('#liste button').nth(1).focus();
  await seite.keyboard.press('Enter');
  await seite.locator('#einzeln').focus();
  await seite.keyboard.press('Enter');
  erwarte(await seite.locator('#einzeln').getAttribute('aria-pressed') === 'true', 'Einzelansicht per Tastatur, aria-pressed folgt');
  erwarte((await seite.textContent('#status'))?.includes('Einzelansicht: Fertigteil W2') === true, 'Einzelansicht wird im Status angesagt');
  erwarte(await seite.locator('#einzelhinweis').isVisible(), 'Hinweis „Einzelansicht“ ist sichtbar');
  if (process.env.BELEGE) await seite.screenshot({ path: `${process.env.BELEGE}/a11y-einzeln.png` });
  await pruefe('Einzelansicht');
  await seite.locator('#liste button').nth(3).click();
  erwarte((await seite.textContent('#einzel-name')) === 'Stütze S1', 'Liste wechselt in der Einzelansicht zum nächsten Teil');
  await seite.locator('#einzel-zurueck').click({ timeout: 3000 });
  erwarte(await seite.locator('#einzelhinweis').isHidden() && await seite.locator('#einzeln').getAttribute('aria-pressed') === 'false', '„Alle Teile zeigen“ beendet die Einzelansicht (Mausklick)');
  erwarte(await seite.evaluate(() => document.activeElement?.closest('#liste') !== null), 'Fokus geht danach zurück in die Liste');
  await seite.locator('#einzeln').click();
  await seite.keyboard.press('Escape');
  erwarte(await seite.locator('#einzelhinweis').isHidden(), 'Escape beendet die Einzelansicht');

  // Maßauswahl: Gruppen an/aus, ein einzelnes Teil allein bemaßen.
  await seite.locator('#liste button').nth(0).click();
  const bewehrung = seite.locator('#legende button[data-gruppe="bewehrung"]');
  erwarte(await bewehrung.isVisible() && await bewehrung.getAttribute('aria-pressed') === 'false', 'Bewehrung ist erkannt und standardmäßig nicht bemaßt');
  await bewehrung.focus();
  await seite.keyboard.press('Enter');
  erwarte(await bewehrung.getAttribute('aria-pressed') === 'true', 'Bewehrung per Tastatur einschalten, aria-pressed folgt');
  erwarte((await seite.textContent('#ketten-text'))?.includes('Bewehrung') === true, 'Maßketten-Text folgt der Auswahl');
  await seite.locator('#masse button.kuerzel', { hasText: 'A1' }).click();
  erwarte(await seite.locator('#nur-teil').isVisible() && (await seite.textContent('#nur-teil-name'))?.includes('A1') === true, 'Kürzel „A1“ bemaßt nur dieses Teil');
  erwarte(!(await seite.textContent('#ketten-text'))?.includes('Bewehrung'), 'Dann stehen nur Maße von A1 im Text');
  await pruefe('Nur ein Teil bemaßt');
  // Mehrere Teile: ein weiteres Kürzel antippen fügt es hinzu, nochmal antippen nimmt es weg.
  await seite.locator('#masse button.kuerzel', { hasText: 'B2' }).click();
  erwarte((await seite.textContent('#nur-teil-name')) === 'A1, B2', 'Zweites Kürzel wird hinzugefügt: „A1, B2“ bemaßt');
  const ketten = await seite.textContent('#ketten-text');
  erwarte(ketten?.includes('Transportanker') === true && ketten.includes('Bewehrung') && !ketten.includes('Durchbrüche'), 'Maßketten für genau die gewählten Teile');
  await seite.locator('#masse button.kuerzel', { hasText: 'B2' }).click();
  erwarte((await seite.textContent('#nur-teil-name'))?.startsWith('A1') === true, 'Nochmal antippen nimmt B2 wieder heraus');
  await seite.locator('#nur-teil-weg').click({ timeout: 3000 });
  erwarte(await seite.locator('#nur-teil').isHidden(), '„Alle Maße zeigen“ kehrt zurück');
  erwarte(await seite.evaluate(() => document.activeElement?.closest('#legende') !== null), 'Fokus bleibt in der Legende');
  if (process.env.BELEGE) await seite.screenshot({ path: `${process.env.BELEGE}/a11y-massauswahl.png` });
  await bewehrung.click();

  // Dunkelmodus: eigene Farben, gleiche Kontrastregeln.
  await seite.emulateMedia({ colorScheme: 'dark' });
  await seite.waitForTimeout(400); // Farbübergänge abwarten
  await seite.setViewportSize({ width: 1280, height: 800 });
  await pruefe('Dunkelmodus');
  await seite.locator('#werkplan').click();
  await seite.waitForSelector('dialog.werkplan[open]');
  await pruefe('Dunkelmodus, Werkplan-Dialog');
  await seite.keyboard.press('Escape');
  await seite.goto('http://localhost:1421/');
  await pruefe('Dunkelmodus, Start ohne Datei');
} finally {
  await browser.close();
  await server.close();
}

if (fehler > 0) {
  console.error(`\n${fehler} Barrierefreiheits-Probleme gefunden.`);
  process.exit(1);
}
console.log('\nBarrierefreiheit: alles bestanden.');
