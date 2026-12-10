const { getDefaultConfig } = require('expo/metro-config')
const { withUniwindConfig } = require('uniwind/metro') // make sure this import exists
const path = require('path')

/** @type {import('expo/metro-config').MetroConfig} */
const config = getDefaultConfig(__dirname)

// Apply uniwind modifications before exporting
const uniwindConfig = withUniwindConfig(config, {
  // relative path to your global.css file
  cssEntryFile: './src/global.css',
  // optional: path to typings
  dtsFile: './src/uniwind-types.d.ts',
})

// Cache transforms per project; the machine-wide Metro cache can serve stale transforms from other projects.
uniwindConfig.cacheStores = ({ FileStore }) => [
  new FileStore({ root: path.join(__dirname, 'node_modules', '.cache', 'metro') }),
]

// Web preview only (see web-preview/README.md): swap Android-only native modules for stand-ins.
// Android/iOS resolution is untouched.
const WEB_SHIMS = {
  '@solana-mobile/seeker-connect-react-native': 'web-preview/shims/seeker-connect.js',
  'react-native-nfc-manager': 'web-preview/shims/nfc-manager.js',
}
const baseResolve = uniwindConfig.resolver.resolveRequest
uniwindConfig.resolver.resolveRequest = (context, moduleName, platform) => {
  if (platform === 'web' && WEB_SHIMS[moduleName]) {
    return { type: 'sourceFile', filePath: path.join(__dirname, WEB_SHIMS[moduleName]) }
  }
  return (baseResolve ?? context.resolveRequest)(context, moduleName, platform)
}

module.exports = uniwindConfig
