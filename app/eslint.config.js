// ESLint flat config: the simplest setup, only ESLint's recommended rules.
const js = require('@eslint/js');
const globals = require('globals');

module.exports = [
  // Files ESLint should never look at
  { ignores: ['node_modules/', 'test-results.xml'] },

  // Recommended rules (unused variables, undefined names, unreachable code, ...)
  js.configs.recommended,

  // Server code and tests: Node.js, CommonJS (require / module.exports)
  {
    files: ['server.js', 'migrate.js', 'eslint.config.js', 'test/**/*.js'],
    languageOptions: {
      sourceType: 'commonjs',
      globals: globals.node,
    },
  },

  // React pages: run in the browser, ES modules (import)
  {
    files: ['public/**/*.js'],
    languageOptions: {
      sourceType: 'module',
      globals: globals.browser,
    },
  },
];
