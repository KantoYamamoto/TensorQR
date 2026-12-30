// U stores the F5 weights in forward order. The final 36 coefficients of
// each row are usually near zero. Give common values shorter codewords.
#include "../features.h"

static unsigned readbits(const unsigned char *m, unsigned bit, unsigned n) {
    const unsigned char *p = m + bit / 8;
    unsigned word = p[0] | (unsigned)p[1] << 8;
    return (word >> (bit & 7)) & ((1u << n) - 1u);
}

int tq_predict(const unsigned char *m, unsigned len, const unsigned char *rgb) {
    if (!m || !rgb || len < 64 || len > 80 || m[0] != 'U') return -1;
    // 32 printable symbols. 0..25 are letters, 26 space, 27 &, 28 separator.
    int separators = 0, prev = 1;
    for (int j = 0; j < 32; ++j) {
        unsigned symbol = readbits(m, 8 + j*5, 5);
        if (symbol > 28 || (prev && symbol >= 26)) return -1;
        prev = symbol == 28;
        separators += prev;
    }
    if (prev || separators != 3) return -1;
    float x[54];
    features(rgb, x);
    float best = 0;
    int choice = 3;
    unsigned bit = 21*8;
    const unsigned end = (len-9)*8;
    // Rows run from class 2 to class 0 so ties favor the earliest label.
    for (int row = 2; row >= 0; --row) {
        const unsigned char *h = m + len - 9 + row*3;
        if (!h[0]) return -1;
        float score = (short)(h[1] | (h[2] << 8)) / 512.0f;
        for (unsigned j = 0; j < 54; ++j) {
            // The header follows the bit stream, so even its final bit
            // can be read as a two-byte window without reading past m.
            if (bit >= end) return -1;
            unsigned v = readbits(m, bit, 7);
            int q;
            if (j < 18) {
                q = (int)(v & 7) - 4;
                bit += 3;
            } else {
                static const signed char order[] = {0,1,-1,2,-2,3,-3,-4};
                // Rank is the number of ones before the first zero. The
                // last codeword is seven ones without a terminating zero.
                unsigned rank = __builtin_ctz(~v);
                bit += rank + (rank != 7);
                q = order[rank];
            }
            score += x[j] * q;
        }
        score *= h[0];
        if (score >= best) { choice = row; best = score; }
    }
    // Reject overruns (unsigned wrap), extra bytes and nonzero pad bits.
    unsigned unused = end - bit;
    if (unused >= 8 || (m[len-10] >> (8-unused))) return -1;
    return choice;
}
