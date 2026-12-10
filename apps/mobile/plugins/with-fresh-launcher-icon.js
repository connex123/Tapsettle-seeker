// Gives the launcher icon a new resource name (ic_tapsettle instead of ic_launcher).
// The first builds shipped Expo's template icon under the same resource name and id, and
// some launchers kept showing it after an update. A new name forces them to reload it.
// Runs after Expo has generated the ic_launcher mipmaps, then renames them in place.
const fs = require('fs')
const path = require('path')
const { withAndroidManifest, withDangerousMod } = require('expo/config-plugins')

const FROM = 'ic_launcher'
const TO = 'ic_tapsettle'

function renameIcons(resDir) {
  for (const dir of fs.readdirSync(resDir)) {
    if (!dir.startsWith('mipmap')) continue
    const full = path.join(resDir, dir)
    for (const file of fs.readdirSync(full)) {
      if (!file.startsWith(FROM)) continue
      const src = path.join(full, file)
      const dest = path.join(full, TO + file.slice(FROM.length))
      if (file.endsWith('.xml')) {
        fs.writeFileSync(dest, fs.readFileSync(src, 'utf8').replaceAll(`@mipmap/${FROM}`, `@mipmap/${TO}`))
      } else {
        fs.copyFileSync(src, dest)
      }
      fs.unlinkSync(src)
    }
  }
}

module.exports = function withFreshLauncherIcon(config) {
  config = withAndroidManifest(config, (c) => {
    const app = c.modResults.manifest.application?.[0]
    if (app) {
      app.$['android:icon'] = `@mipmap/${TO}`
      app.$['android:roundIcon'] = `@mipmap/${TO}_round`
    }
    return c
  })
  return withDangerousMod(config, [
    'android',
    (c) => {
      renameIcons(path.join(c.modRequest.platformProjectRoot, 'app', 'src', 'main', 'res'))
      return c
    },
  ])
}
