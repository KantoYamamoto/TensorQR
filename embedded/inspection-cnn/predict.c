// C1 inference for a 32 × 32 RGB crop. Stream each 2 × 2 pooling window
// independently so no intermediate feature maps have to fit in RAM.
static int luminance(const unsigned char *p) {
    return (p[0] + 2*p[1] + p[2]) >> 2;
}

static int relu6(int value) {
    return value < 0 ? 0 : value > 192 ? 192 : value;
}

int tq_predict(const unsigned char *m, unsigned length, const unsigned char *rgb) {
    // The standalone classifier returns 0 or 1. The browser can optionally
    // set a Maybe gap. This binary build accepts only a zero gap.
    if (!m || !rgb || length < 71 || length > 80 ||
        m[0] != 'R' || m[1] || m[2] + 70u != length) return -1;
    for (unsigned i = 3; i < 3u + m[2]; i++)
        if (m[i] < 32 || m[i] > 126) return -1;
    const unsigned char *header = m + 3 + m[2];
    if (header[2] != 0xc1) return -1;
    int threshold = header[0] + 256 * (signed char)header[1];
    const signed char *w = (const signed char *)(header + 3);
    int sums[9];
    for (int i = 0; i < 9; ++i) sums[i] = 0;
    for (int y = 0; y < 15; ++y) for (int x = 0; x < 15; ++x) {
        int pooled[4];
        for (int k = 0; k < 4; ++k) pooled[k] = 0;
        for (int j = 0; j < 4; ++j) {
            const unsigned char *p = rgb + 96*(2*y + j/2) + 3*(2*x + j%2);
            int center = luminance(p+99);
            int features[9];
            for (int t = 0; t < 9; ++t)
                features[t] = 4*(luminance(p + 96*(t/3) + 3*(t%3)) - center);
            features[4] = center-128;
            for (int k = 0; k < 4; ++k) {
                const signed char *filter = w + k*10;
                int sum = filter[9] * 64;
                for (int t = 0; t < 9; ++t) sum += filter[t] * features[t];
                int z = relu6((sum+32)/64);
                if (z > pooled[k]) pooled[k] = z;
            }
        }
        for (int k = 0; k < 3; ++k) {
            const signed char *filter = w + 40 + k*5;
            int sum = filter[4] * 32;
            for (int t = 0; t < 4; ++t) sum += pooled[t] * filter[t];
            int z = relu6((sum+16)/32);
            sums[k] += z;
            if (x >= 5 && x < 10 && y >= 5 && y < 10) sums[k+3] += z;
            if (z > sums[k+6]) sums[k+6] = z;
        }
    }
    int total = 0;
    for (int i = 0; i < 9; ++i)
        total += sums[i] * w[55+i] * (i < 3 ? 1 : i < 6 ? 9 : 225);
    return total > threshold * (225 * 16);
}
