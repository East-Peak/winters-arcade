import js from '@eslint/js';
import tseslint from 'typescript-eslint';

export default tseslint.config(
  { ignores: ['dist', 'dist-artifact', 'coverage', 'node_modules', '.vercel'] },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    // The simulation and the track are pure: no rendering, no DOM libraries, no game shell.
    files: ['src/sim/**/*.ts', 'src/track/**/*.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          paths: ['three', 'tone'],
          patterns: [
            '**/render/**',
            '**/ui/**',
            '**/audio/**',
            '**/input/**',
            '**/game/**',
            'three/*',
          ],
        },
      ],
      'no-restricted-globals': ['error', 'window', 'document', 'navigator', 'performance'],
    },
  },
  {
    files: ['**/*.mjs'],
    languageOptions: { globals: { console: 'readonly', Buffer: 'readonly', process: 'readonly' } },
  },
);
