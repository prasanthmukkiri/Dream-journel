// ESLint for the ECHO mobile app (Expo config: eslint-config-expo).
// Run: npm run lint
module.exports = {
  root: true,
  extends: ['expo'],
  ignorePatterns: [
    'node_modules/',
    'android/',
    'ios/',
    'web-build/',
    'dist/',
    '.expo/',
  ],
};
