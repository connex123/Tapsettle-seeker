package expo.modules.tapsettlehce

import android.nfc.cardemulation.HostApduService
import android.os.Bundle

/** What the merchant's phone is offering right now. Set by the JS module, read by the service. */
internal object HceState {
  /** The NDEF file (NLEN + message) for the live charge link, or null when nothing is on offer. */
  @Volatile var ndefFile: ByteArray? = null

  /** Called on the binder thread when a reader starts reading the charge. */
  @Volatile var onTap: (() -> Unit)? = null
}

/**
 * Android routes a nearby reader's APDUs here while the app offers a charge. With no charge on
 * offer the tag answers "not found", so a reader sees nothing.
 */
class TapSettleHceService : HostApduService() {
  private var tag: Type4Tag? = null
  private var reported = false

  override fun processCommandApdu(commandApdu: ByteArray?, extras: Bundle?): ByteArray {
    val apdu = commandApdu ?: return Type4Tag.SW_WRONG_LENGTH
    // A SELECT of the NDEF application starts a new reader session with the current charge.
    val isAppSelect = apdu.size >= 4 && (apdu[1].toInt() and 0xFF) == Type4Tag.INS_SELECT && apdu[2].toInt() == 0x04
    if (isAppSelect || tag == null) {
      tag = Type4Tag(HceState.ndefFile)
      reported = false
    }
    val response = tag!!.process(apdu)
    if (!reported && tag!!.ndefRead) {
      reported = true
      HceState.onTap?.invoke()
    }
    return response
  }

  override fun onDeactivated(reason: Int) {
    tag = null
    reported = false
  }
}
