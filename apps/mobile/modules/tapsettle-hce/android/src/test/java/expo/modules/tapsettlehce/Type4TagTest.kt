package expo.modules.tapsettlehce

import org.junit.Assert.assertArrayEquals
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

/** Plays the reader's side of a Type 4 Tag read, exactly as Android's NFC stack does it. */
class Type4TagTest {
  private val uri =
    "solana:7xKXtg2CW87d97TXJSDpbD5jBkheTqA83TZRuJosgAsU?amount=12.5&spl-token=4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU&reference=9xQeWvG816bUx9EPjHmaT23yvVM2ZWbrrpZb9PusVFin&label=TapSettle"

  private fun h(s: String) = Type4Tag.hex(s)
  private fun sw(r: ByteArray) = r.copyOfRange(r.size - 2, r.size)
  private fun data(r: ByteArray) = r.copyOfRange(0, r.size - 2)

  private val selectApp = h("00A4040007D276000085010100")
  private val selectCc = h("00A4000C02E103")
  private val selectNdef = h("00A4000C02E104")
  private fun read(offset: Int, le: Int) = byteArrayOf(0x00, 0xB0.toByte(), (offset shr 8).toByte(), offset.toByte(), le.toByte())

  /** Reads the whole NDEF message the way a reader does, in chunks of at most `chunk` bytes. */
  private fun readMessage(tag: Type4Tag, chunk: Int): ByteArray {
    assertArrayEquals(Type4Tag.SW_OK, tag.process(selectApp))
    assertArrayEquals(Type4Tag.SW_OK, tag.process(selectCc))
    val cc = tag.process(read(0, 15))
    assertArrayEquals(Type4Tag.SW_OK, sw(cc))
    assertEquals(15, data(cc).size)
    assertArrayEquals(h("E104"), data(cc).copyOfRange(9, 11))
    assertArrayEquals(Type4Tag.SW_OK, tag.process(selectNdef))
    val nlen = data(tag.process(read(0, 2)))
    val len = ((nlen[0].toInt() and 0xFF) shl 8) or (nlen[1].toInt() and 0xFF)
    var out = ByteArray(0)
    var off = 2
    while (out.size < len) {
      val r = tag.process(read(off, minOf(chunk, len - out.size)))
      assertArrayEquals(Type4Tag.SW_OK, sw(r))
      out += data(r)
      off += data(r).size
    }
    return out
  }

  @Test
  fun readerGetsTheUriRecord() {
    val tag = Type4Tag(Type4Tag.ndefFileForUri(uri))
    val message = readMessage(tag, chunk = 0xFF)
    assertArrayEquals(Type4Tag.uriMessage(uri), message)
    // Short record, TNF 1, type "U", identifier code 0, then the full URI.
    assertEquals(0xD1.toByte(), message[0])
    assertEquals('U'.code.toByte(), message[3])
    assertEquals(0x00.toByte(), message[4])
    assertEquals(uri, String(message.copyOfRange(5, message.size), Charsets.UTF_8))
    assertTrue(tag.ndefRead)
  }

  @Test
  fun smallReadsReassembleTheSameMessage() {
    val tag = Type4Tag(Type4Tag.ndefFileForUri(uri))
    assertArrayEquals(Type4Tag.uriMessage(uri), readMessage(tag, chunk = 16))
  }

  @Test
  fun longUrisUseTheLongRecordFormat() {
    val long = uri + "&memo=" + "x".repeat(300)
    val tag = Type4Tag(Type4Tag.ndefFileForUri(long))
    val message = readMessage(tag, chunk = 0xFF)
    assertEquals(0xC1.toByte(), message[0])
    assertEquals(long, String(message.copyOfRange(8, message.size), Charsets.UTF_8))
  }

  @Test
  fun nothingOnOfferLooksLikeNoTag() {
    val tag = Type4Tag(null)
    assertArrayEquals(Type4Tag.SW_NOT_FOUND, tag.process(selectApp))
    assertArrayEquals(Type4Tag.SW_NOT_FOUND, tag.process(selectNdef))
    assertArrayEquals(Type4Tag.SW_NOT_FOUND, sw(tag.process(read(0, 2))))
    assertFalse(tag.ndefRead)
  }

  @Test
  fun otherApplicationsAndCommandsAreRefused() {
    val tag = Type4Tag(Type4Tag.ndefFileForUri(uri))
    // A payment-card AID is not ours.
    assertArrayEquals(Type4Tag.SW_NOT_FOUND, tag.process(h("00A4040007A000000003101000")))
    // Files can't be selected before the application.
    assertArrayEquals(Type4Tag.SW_NOT_FOUND, tag.process(selectNdef))
    // Writing (UPDATE BINARY) is not supported: the tag is read-only.
    tag.process(selectApp)
    assertArrayEquals(Type4Tag.SW_INS_NOT_SUPPORTED, tag.process(h("00D6000002AABB")))
    assertArrayEquals(Type4Tag.SW_WRONG_LENGTH, tag.process(h("00A4")))
  }

  @Test
  fun lengthPrefixMatchesTheMessage() {
    val file = Type4Tag.ndefFileForUri(uri)
    val len = ((file[0].toInt() and 0xFF) shl 8) or (file[1].toInt() and 0xFF)
    assertEquals(file.size - 2, len)
  }
}
