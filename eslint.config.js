// @ts-check
import js from '@eslint/js';
import tseslint from 'typescript-eslint';

export default tseslint.config(
  { ignores: ['dist', 'src-tauri', 'node_modules', 'scripts'] },
  js.configs.recommended,
  ...tseslint.configs.strictTypeChecked,
  {
    languageOptions: { parserOptions: { projectService: true, tsconfigRootDir: import.meta.dirname } },
    rules: {
      '@typescript-eslint/no-explicit-any': 'error',
      '@typescript-eslint/restrict-template-expressions': ['error', { allowNumber: true }],
    },
  },
  {
    files: ['eslint.config.js'],
    ...tseslint.configs.disableTypeChecked,
  },
  // Nur ifc-import darf web-ifc kennen.
  {
    files: ['src/**/*.ts'],
    ignores: ['src/core/ifc-import/**'],
    rules: {
      'no-restricted-imports': ['error', {
        patterns: [{ group: ['web-ifc', 'web-ifc/*'], message: 'web-ifc ist hinter core/ifc-import gekapselt (ADR-001).' }],
      }],
    },
  },
  // Modul-Grenzen (ADR-001): Bemaßung ist UI-frei und kennt weder web-ifc noch three.
  // Muss nach der allgemeinen Regel stehen, weil sie diese für core/bemassung ersetzt.
  {
    files: ['src/core/bemassung/**/*.ts', 'src/core/werkplan/**/*.ts'],
    rules: {
      'no-restricted-imports': ['error', {
        patterns: [
          { group: ['three', 'three/*', 'web-ifc', 'web-ifc/*', '@tauri-apps/*'], message: 'Bemaßung bleibt rein: keine Rendering-, IFC- oder Tauri-Abhängigkeit.' },
          { group: ['**/ui/**', '**/ifc-import/**'], message: 'Bemaßung und Werkplan hängen nur von core/model und core/bemassung ab.' },
        ],
      }],
    },
  },
);
