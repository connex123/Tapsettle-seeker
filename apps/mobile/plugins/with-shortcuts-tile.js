// A5: Android launcher shortcuts (Pay / Charge / Recover) and a Quick Settings "Charge" tile.
// Everything is generated at prebuild time, so android/ stays a disposable build output.
const fs = require('fs')
const path = require('path')
const { AndroidConfig, withAndroidManifest, withDangerousMod } = require('expo/config-plugins')

const SHORTCUTS = [
  { id: 'pay', label: 'Pay', long: 'Scan & pay', url: 'tapsettle://pay' },
  { id: 'charge', label: 'Charge', long: 'Charge a customer', url: 'tapsettle://charge' },
  { id: 'recover', label: 'Recover SOL', long: 'Recover trapped SOL', url: 'tapsettle://recover' },
]

const xml = (t) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/'/g, "\\'")

const icon = (fill) => `<vector xmlns:android="http://schemas.android.com/apk/res/android"
    android:width="24dp" android:height="24dp" android:viewportWidth="24" android:viewportHeight="24">
  <path android:fillColor="${fill}"
      android:pathData="M13,2L4,14h7l-1,8 9,-12h-7z"/>
</vector>
`

function shortcutsXml(pkg) {
  const items = SHORTCUTS.map(
    (s) => `  <shortcut android:shortcutId="${s.id}" android:enabled="true"
      android:icon="@drawable/ic_tapsettle_shortcut"
      android:shortcutShortLabel="@string/shortcut_${s.id}_short"
      android:shortcutLongLabel="@string/shortcut_${s.id}_long">
    <intent android:action="android.intent.action.VIEW"
        android:data="${s.url}"
        android:targetPackage="${pkg}"
        android:targetClass="${pkg}.MainActivity" />
  </shortcut>`,
  )
  return `<?xml version="1.0" encoding="utf-8"?>
<shortcuts xmlns:android="http://schemas.android.com/apk/res/android">
${items.join('\n')}
</shortcuts>
`
}

function tileKotlin(pkg) {
  return `package ${pkg}

import android.app.PendingIntent
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.service.quicksettings.TileService

/** Quick Settings tile: one swipe down, one tap, and the POS keypad is open. */
class ChargeTileService : TileService() {
  override fun onClick() {
    super.onClick()
    val intent = Intent(Intent.ACTION_VIEW, Uri.parse("tapsettle://charge"))
      .setClassName(this, "${pkg}.MainActivity")
      .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP)
    if (Build.VERSION.SDK_INT >= 34) {
      val pending = PendingIntent.getActivity(
        this, 0, intent, PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT
      )
      startActivityAndCollapse(pending)
    } else {
      @Suppress("DEPRECATION")
      startActivityAndCollapse(intent)
    }
  }
}
`
}

const withFiles = (config) =>
  withDangerousMod(config, [
    'android',
    async (cfg) => {
      const pkg = cfg.android.package
      const main = path.join(cfg.modRequest.platformProjectRoot, 'app/src/main')
      const write = (rel, body) => {
        const p = path.join(main, rel)
        fs.mkdirSync(path.dirname(p), { recursive: true })
        fs.writeFileSync(p, body)
      }
      write('res/drawable/ic_tapsettle_shortcut.xml', icon('#FF0F172A'))
      write('res/drawable/ic_tapsettle_tile.xml', icon('#FFFFFFFF'))
      write('res/xml/shortcuts.xml', shortcutsXml(pkg))
      const strings = SHORTCUTS.flatMap((s) => [
        `  <string name="shortcut_${s.id}_short">${xml(s.label)}</string>`,
        `  <string name="shortcut_${s.id}_long">${xml(s.long)}</string>`,
      ])
      strings.push('  <string name="tile_charge_label">TapSettle Charge</string>')
      write(
        'res/values/tapsettle_shortcuts.xml',
        `<?xml version="1.0" encoding="utf-8"?>\n<resources>\n${strings.join('\n')}\n</resources>\n`,
      )
      write(`java/${pkg.replace(/\./g, '/')}/ChargeTileService.kt`, tileKotlin(pkg))
      return cfg
    },
  ])

const withManifest = (config) =>
  withAndroidManifest(config, (cfg) => {
    const manifest = cfg.modResults.manifest
    // NFC is optional: phones without it can still install and use QR.
    manifest['uses-feature'] = (manifest['uses-feature'] ?? []).filter(
      (f) => f.$['android:name'] !== 'android.hardware.nfc',
    )
    manifest['uses-feature'].push({ $: { 'android:name': 'android.hardware.nfc', 'android:required': 'false' } })
    const app = AndroidConfig.Manifest.getMainApplicationOrThrow(cfg.modResults)
    const activity = AndroidConfig.Manifest.getMainActivityOrThrow(cfg.modResults)
    activity['meta-data'] = (activity['meta-data'] ?? []).filter((m) => m.$['android:name'] !== 'android.app.shortcuts')
    activity['meta-data'].push({ $: { 'android:name': 'android.app.shortcuts', 'android:resource': '@xml/shortcuts' } })
    app.service = (app.service ?? []).filter((s) => s.$['android:name'] !== '.ChargeTileService')
    app.service.push({
      $: {
        'android:name': '.ChargeTileService',
        'android:exported': 'true',
        'android:icon': '@drawable/ic_tapsettle_tile',
        'android:label': '@string/tile_charge_label',
        'android:permission': 'android.permission.BIND_QUICK_SETTINGS_TILE',
      },
      'intent-filter': [{ action: [{ $: { 'android:name': 'android.service.quicksettings.action.QS_TILE' } }] }],
    })
    return cfg
  })

module.exports = (config) => withManifest(withFiles(config))
