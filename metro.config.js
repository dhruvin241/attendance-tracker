// Metro bundler config. 'wasm' lets the SQLite database also run in a
// browser (needed for the iPhone web version and for browser tests).
const { getDefaultConfig } = require('expo/metro-config');

const config = getDefaultConfig(__dirname);
config.resolver.assetExts.push('wasm');

module.exports = config;
