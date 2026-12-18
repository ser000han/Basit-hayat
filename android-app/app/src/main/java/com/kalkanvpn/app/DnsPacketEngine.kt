package com.kalkanvpn.app

import java.nio.charset.StandardCharsets

data class ParsedDnsPacket(
    val ipHeaderLength: Int,
    val srcIp: ByteArray,
    val dstIp: ByteArray,
    val srcPort: Int,
    val dstPort: Int,
    val dnsPayload: ByteArray,
    val domain: String,
    val queryType: Int
)

object DnsPacketEngine {

    fun parseIpv4UdpDns(packet: ByteArray, length: Int): ParsedDnsPacket? {
        if (length < 28) return null
        val version = (packet[0].toInt() and 0xF0) ushr 4
        if (version != 4) return null

        val ihl = (packet[0].toInt() and 0x0F) * 4
        if (ihl < 20 || length < ihl + 8 + 12) return null

        val protocol = packet[9].toInt() and 0xFF
        if (protocol != 17) return null // UDP only

        val srcIp = packet.copyOfRange(12, 16)
        val dstIp = packet.copyOfRange(16, 20)

        val srcPort = readUInt16(packet, ihl)
        val dstPort = readUInt16(packet, ihl + 2)
        if (dstPort != 53) return null

        val udpLength = readUInt16(packet, ihl + 4)
        val dnsStart = ihl + 8
        val dnsEnd = (ihl + udpLength).coerceAtMost(length)
        if (dnsEnd - dnsStart < 12) return null

        val dnsPayload = packet.copyOfRange(dnsStart, dnsEnd)
        val parsedQuestion = parseDnsQuestion(dnsPayload) ?: return null

        return ParsedDnsPacket(
            ipHeaderLength = ihl,
            srcIp = srcIp,
            dstIp = dstIp,
            srcPort = srcPort,
            dstPort = dstPort,
            dnsPayload = dnsPayload,
            domain = parsedQuestion.first,
            queryType = parsedQuestion.second
        )
    }

    private fun parseDnsQuestion(dns: ByteArray): Pair<String, Int>? {
        if (dns.size < 13) return null
        val qdCount = readUInt16(dns, 4)
        if (qdCount < 1) return null

        var offset = 12
        val labels = mutableListOf<String>()
        while (offset < dns.size) {
            val len = dns[offset].toInt() and 0xFF
            if (len == 0) {
                offset++
                break
            }
            if ((len and 0xC0) == 0xC0) {
                return null // unexpected pointer in question
            }
            offset++
            if (offset + len > dns.size) return null
            labels.add(String(dns, offset, len, StandardCharsets.US_ASCII))
            offset += len
        }
        if (labels.isEmpty() || offset + 4 > dns.size) return null
        val qType = readUInt16(dns, offset)
        return labels.joinToString(".").lowercase() to qType
    }

    fun buildRefusedDnsResponse(query: ParsedDnsPacket): ByteArray {
        val dnsResp = query.dnsPayload.copyOf()
        if (dnsResp.size >= 12) {
            // QR = 1 (response), preserve OPCODE & RD
            val byte2 = (dnsResp[2].toInt() and 0x79) or 0x80
            // RA = 1, RCODE = 5 (REFUSED)
            val byte3 = 0x85
            dnsResp[2] = byte2.toByte()
            dnsResp[3] = byte3.toByte()
            // ANCOUNT = 0, NSCOUNT = 0, ARCOUNT = 0
            dnsResp[6] = 0; dnsResp[7] = 0
            dnsResp[8] = 0; dnsResp[9] = 0
            dnsResp[10] = 0; dnsResp[11] = 0
        }
        return wrapIpv4Udp(
            srcIp = query.dstIp,
            dstIp = query.srcIp,
            srcPort = query.dstPort,
            dstPort = query.srcPort,
            payload = dnsResp
        )
    }

    fun wrapIpv4Udp(
        srcIp: ByteArray,
        dstIp: ByteArray,
        srcPort: Int,
        dstPort: Int,
        payload: ByteArray
    ): ByteArray {
        val ipHeaderLen = 20
        val udpLen = 8 + payload.size
        val totalLen = ipHeaderLen + udpLen
        val out = ByteArray(totalLen)

        // IPv4 header
        out[0] = 0x45.toByte()
        out[1] = 0x00.toByte()
        writeUInt16(out, 2, totalLen)
        writeUInt16(out, 4, 0)
        out[6] = 0x40.toByte() // DF
        out[7] = 0x00.toByte()
        out[8] = 64.toByte() // TTL
        out[9] = 17.toByte() // UDP
        System.arraycopy(srcIp, 0, out, 12, 4)
        System.arraycopy(dstIp, 0, out, 16, 4)
        writeUInt16(out, 10, computeIpChecksum(out, ipHeaderLen))

        // UDP header (checksum 0 is valid for IPv4 UDP)
        writeUInt16(out, 20, srcPort)
        writeUInt16(out, 22, dstPort)
        writeUInt16(out, 24, udpLen)
        writeUInt16(out, 26, 0)

        System.arraycopy(payload, 0, out, 28, payload.size)
        return out
    }

    private fun computeIpChecksum(header: ByteArray, len: Int): Int {
        var sum = 0L
        var i = 0
        while (i < len) {
            val high = header[i].toInt() and 0xFF
            val low = if (i + 1 < len) header[i + 1].toInt() and 0xFF else 0
            sum += (high shl 8) or low
            i += 2
        }
        while ((sum ushr 16) != 0L) {
            sum = (sum and 0xFFFFL) + (sum ushr 16)
        }
        return sum.inv().toInt() and 0xFFFF
    }

    private fun readUInt16(buf: ByteArray, offset: Int): Int {
        return ((buf[offset].toInt() and 0xFF) shl 8) or (buf[offset + 1].toInt() and 0xFF)
    }

    private fun writeUInt16(buf: ByteArray, offset: Int, value: Int) {
        buf[offset] = ((value ushr 8) and 0xFF).toByte()
        buf[offset + 1] = (value and 0xFF).toByte()
    }
}
