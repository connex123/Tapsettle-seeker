package expo.modules.tapsettlehce

/**
 * NFC Forum Type 4 Tag (NDEF), answered over ISO 7816-4 APDUs.
 *
 * A reader (the payer's phone) runs this exchange:
 *   1. SELECT the NDEF application by AID D2760000850101
 *   2. SELECT the Capability Container file (E103), READ BINARY it
 *   3. SELECT the NDEF file (E104), READ BINARY its 2-byte length, then the message
 *
 * Pure Kotlin with no Android types, so the whole protocol is unit-tested on the JVM.
 * One instance serves one reader session; the service makes a new one per tap.
 */
class Type4Tag(private val ndefFile: ByteArray?) {
  private enum class Selected { NONE, APP, CC, NDEF }

  private var selected = Selected.NONE

  /** True once the reader has started reading the NDEF message (used for "payer tapped"). */
  var ndefRead = false
    private set

  fun process(apdu: ByteArray): ByteArray {
    if (apdu.size < 4) return SW_WRONG_LENGTH
    val ins = apdu[1].toInt() and 0xFF
    val p1 = apdu[2].toInt() and 0xFF
    val p2 = apdu[3].toInt() and 0xFF
    return when (ins) {
      INS_SELECT -> select(apdu, p1, p2)
      INS_READ_BINARY -> readBinary(apdu, (p1 shl 8) or p2)
      else -> SW_INS_NOT_SUPPORTED
    }
  }

  private fun select(apdu: ByteArray, p1: Int, p2: Int): ByteArray {
    if (apdu.size < 5) return SW_WRONG_LENGTH
    val lc = apdu[4].toInt() and 0xFF
    if (apdu.size < 5 + lc) return SW_WRONG_LENGTH
    val data = apdu.copyOfRange(5, 5 + lc)
    return when {
      // SELECT by name (the NDEF application). Nothing to offer: stay silent, like no tag.
      p1 == 0x04 -> {
        if (!data.contentEquals(NDEF_AID) || ndefFile == null) {
          selected = Selected.NONE
          SW_NOT_FOUND
        } else {
          selected = Selected.APP
          SW_OK
        }
      }
      // SELECT by file id, only inside the application.
      p1 == 0x00 && (p2 == 0x0C || p2 == 0x00) && selected != Selected.NONE -> when {
        data.contentEquals(CC_FILE_ID) -> {
          selected = Selected.CC
          SW_OK
        }
        data.contentEquals(NDEF_FILE_ID) -> {
          selected = Selected.NDEF
          SW_OK
        }
        else -> SW_NOT_FOUND
      }
      else -> SW_NOT_FOUND
    }
  }

  private fun readBinary(apdu: ByteArray, offset: Int): ByteArray {
    val file = when (selected) {
      Selected.CC -> capabilityContainer()
      Selected.NDEF -> ndefFile ?: return SW_NOT_FOUND
      else -> return SW_NOT_FOUND
    }
    // Le of 0 (or absent) means "up to 256 bytes".
    val le = if (apdu.size >= 5) (apdu[apdu.size - 1].toInt() and 0xFF).let { if (it == 0) 256 else it } else 256
    if (offset > file.size) return SW_WRONG_P1P2
    if (selected == Selected.NDEF && offset >= 2) ndefRead = true
    val end = minOf(file.size, offset + le)
    return file.copyOfRange(offset, end) + SW_OK
  }

  /** 15-byte Capability Container pointing at a read-only NDEF file of exactly our size. */
  private fun capabilityContainer(): ByteArray {
    val max = ndefFile?.size ?: 2
    return byteArrayOf(
      0x00, 0x0F, // CCLEN
      0x20, // mapping version 2.0
      0x00, 0xFF.toByte(), // MLe: max bytes per READ BINARY
      0x00, 0xFF.toByte(), // MLc: max bytes per UPDATE BINARY
      0x04, 0x06, // NDEF File Control TLV, length 6
      NDEF_FILE_ID[0], NDEF_FILE_ID[1],
      (max shr 8).toByte(), (max and 0xFF).toByte(), // max NDEF file size
      0x00, // read access: granted
      0xFF.toByte(), // write access: none (read-only tag)
    )
  }

  companion object {
    const val INS_SELECT = 0xA4
    const val INS_READ_BINARY = 0xB0

    val NDEF_AID = hex("D2760000850101")
    val CC_FILE_ID = hex("E103")
    val NDEF_FILE_ID = hex("E104")

    val SW_OK = hex("9000")
    val SW_NOT_FOUND = hex("6A82")
    val SW_WRONG_P1P2 = hex("6B00")
    val SW_WRONG_LENGTH = hex("6700")
    val SW_INS_NOT_SUPPORTED = hex("6D00")

    /** The NDEF file for one URI record: 2-byte NLEN, then the NDEF message. */
    fun ndefFileForUri(uri: String): ByteArray {
      val message = uriMessage(uri)
      return byteArrayOf((message.size shr 8).toByte(), (message.size and 0xFF).toByte()) + message
    }

    /** One NDEF record, TNF well-known, type "U", identifier code 0 (no prefix: the full URI follows). */
    fun uriMessage(uri: String): ByteArray {
      val payload = byteArrayOf(0x00) + uri.toByteArray(Charsets.UTF_8)
      val type = byteArrayOf('U'.code.toByte())
      return if (payload.size < 256) {
        // MB | ME | SR | TNF=1
        byteArrayOf(0xD1.toByte(), type.size.toByte(), payload.size.toByte()) + type + payload
      } else {
        val n = payload.size
        // MB | ME | TNF=1, 4-byte payload length
        byteArrayOf(
          0xC1.toByte(), type.size.toByte(),
          (n ushr 24).toByte(), (n ushr 16).toByte(), (n ushr 8).toByte(), n.toByte(),
        ) + type + payload
      }
    }

    fun hex(s: String): ByteArray = ByteArray(s.length / 2) { s.substring(it * 2, it * 2 + 2).toInt(16).toByte() }
  }
}
