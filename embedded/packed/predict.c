// P3, four ASCII labels separated by |, 162 offset 3-bit weights
// in row order (LSB first), then three (scale, signed Q9 bias) triples.
// The receiver is dedicated to 32 x 32 RGB inputs and returns a class index.
#include "../features.h"

static int coeff(const unsigned char *p, unsigned i) {
    unsigned pos = i * 3;
    p += pos / 8;
    // Coefficients are followed by a nine-byte header. A two-byte read is safe.
    unsigned pair = p[0] | ((unsigned)p[1] << 8);
    return (int)((pair >> (pos & 7)) & 7) - 4;
}

int tq_predict(const unsigned char *m, unsigned len, const unsigned char *rgb) {
    if (!m || !rgb || len < 79 || len > 106 || m[0] != 'P' || m[1] != '3') return -1;
    // Four nonempty fields followed by a constant-length numerical block.
    unsigned count = 0, prev = 1;
    for (unsigned j = 2; j < len - 70; ++j) {
        unsigned sep = m[j] == '|';
        if ((prev && sep) || m[j] < 32 || m[j] > 126) return -1;
        count += sep;
        prev = sep;
    }
    if (count != 3 || prev || m[len-10] >= 64) return -1;

    float x[54];
    features(rgb, x);
    const unsigned char *header = m + len - 9;
    const unsigned char *w = header - 61;
    float best = 0;
    int choice = 3;
    for (int row = 2; row >= 0; --row) {
        const unsigned char *h = header + 3 * row;
        if (!h[0]) return -1;
        float score = (short)(h[1] | (h[2] << 8)) / 512.0f;
        for (unsigned j = 0; j < 54; ++j) score += x[j] * coeff(w, row * 54 + j);
        score *= h[0];
        if (score >= best) { best = score; choice = row; }
    }
    return choice;
}
