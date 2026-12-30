// Input is the exact QR text, including TQV: and excluding a terminating NUL.
#define tq_predict tq_predict_f5
#include "current.c"
#undef tq_predict

// Decode the integer used in docs/base44.js into the end of value.
// Return the payload length, excluding the leading 0x01 sentinel.
static unsigned decode_text(const Byte *text, unsigned length, Byte value[81]) {
    static const Byte alphabet[] = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ$%*+-./:";
    enum { Radix = sizeof(alphabet) - 1 };
    if (!text || length < 5 || length > 122 || text[0] != 'T' || text[1] != 'Q' ||
        text[2] != 'V' || text[3] != ':' || text[4] == '0') return 0;

    unsigned start = 81;
    for (unsigned i = 4; i < length; ++i) {
        unsigned carry = 0;
        while (carry < Radix && alphabet[carry] != text[i]) ++carry;
        if (carry == Radix) return 0;
        for (unsigned j = 81; j > start; ) {
            carry += Radix * value[--j];
            value[j] = (Byte)carry;
            carry >>= 8;
        }
        if (carry) {
            if (!start) return 0;
            value[--start] = (Byte)carry;
        }
    }
    return start < 80 && value[start] == 1 ? 80 - start : 0;
}

int tq_predict(const unsigned char *text, unsigned length, const unsigned char *rgb) {
    Byte value[81];
    unsigned n = decode_text(text, length, value);
    return n ? tq_predict_f5(value + 81 - n, n, rgb) : -1;
}
