const { getDefaultConfig } = require('expo/metro-config');


const config = getDefaultConfig(__dirname);
// The portable Android SDK, build outputs and local books are never JS inputs.
const root = __dirname.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const excluded = new RegExp('^' + root + String.raw`[\\/](?:\.tools|\.tmp|book|android[\\/](?:build|app[\\/]build))(?:[\\/]|$)`);
config.resolver.blockList = [].concat(config.resolver.blockList || [], excluded);
// Load feature imports on first use. Preserve the Expo defaults for all
// other transforms and keep development module initialization predictable.
const getTransformOptions = config.transformer.getTransformOptions;
config.transformer.getTransformOptions = async (...args) => {
  const options = await getTransformOptions(...args);
  if (args[1].dev) return options;
  return { ...options, transform: { ...options.transform, inlineRequires: true } };
};
module.exports = config;
