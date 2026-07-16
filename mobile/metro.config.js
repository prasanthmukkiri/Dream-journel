// Metro bundler config.
// Excludes native build output (android/ios) from the file watcher. Gradle/CMake
// create and delete thousands of temp files there during an Android build; when
// Metro watched them it crashed with ENOENT the moment a watched temp dir was
// removed mid-build. The JS bundler never needs those folders.
const { getDefaultConfig } = require('expo/metro-config');
const exclusionList = require('metro-config/src/defaults/exclusionList');

const config = getDefaultConfig(__dirname);

config.resolver.blockList = exclusionList([
  /\/android\/(app\/build|\.gradle|\.cxx|build)\/.*/,
  /\/android\/app\/\.cxx\/.*/,
  /\/ios\/(build|Pods)\/.*/,
  /.*\/\.cxx\/.*/,
]);

module.exports = config;
