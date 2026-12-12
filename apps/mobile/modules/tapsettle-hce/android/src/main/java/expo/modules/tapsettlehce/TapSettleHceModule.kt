package expo.modules.tapsettlehce

import android.content.ComponentName
import android.content.pm.PackageManager
import android.nfc.NfcAdapter
import android.nfc.cardemulation.CardEmulation
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

/**
 * Phone-to-phone Tap to pay, merchant side: while a charge is open, this phone acts as an NFC tag
 * that carries the charge's Solana Pay link. The payer's phone reads it like any NFC tag.
 */
class TapSettleHceModule : Module() {
  private val context get() = appContext.reactContext

  private fun adapter(): NfcAdapter? = context?.let { NfcAdapter.getDefaultAdapter(it) }

  /** While in the foreground, ask Android to route the NDEF AID to us before any other app. */
  private fun setPreferred(on: Boolean) {
    val activity = appContext.currentActivity ?: return
    val nfc = adapter() ?: return
    activity.runOnUiThread {
      try {
        val emulation = CardEmulation.getInstance(nfc)
        if (on) {
          emulation.setPreferredService(activity, ComponentName(activity, TapSettleHceService::class.java))
        } else {
          emulation.unsetPreferredService(activity)
        }
      } catch (_: Exception) {
        // Best effort: without it Android still routes the AID to us unless another app claims it.
      }
    }
  }

  override fun definition() = ModuleDefinition {
    Name("TapSettleHce")

    Events("onTap")

    OnCreate {
      HceState.onTap = { sendEvent("onTap", emptyMap<String, Any>()) }
    }

    OnDestroy {
      HceState.onTap = null
      HceState.ndefFile = null
    }

    OnActivityEntersForeground {
      if (HceState.ndefFile != null) setPreferred(true)
    }

    /** The phone can act as an NFC tag (has NFC with host card emulation). */
    Function("isSupported") {
      context?.packageManager?.hasSystemFeature(PackageManager.FEATURE_NFC_HOST_CARD_EMULATION) == true
    }

    /** NFC is switched on in the phone's settings. */
    Function("isEnabled") {
      adapter()?.isEnabled == true
    }

    /** Offer this Solana Pay link to the next phone that taps. */
    Function("start") { uri: String ->
      HceState.ndefFile = Type4Tag.ndefFileForUri(uri)
      setPreferred(true)
    }

    /** Stop offering anything: a tapping phone now finds no tag. */
    Function("stop") {
      HceState.ndefFile = null
      setPreferred(false)
    }
  }
}
