// L: one tag byte, five printable label bytes, bright and roughness weights,
// roughness clip, vote clip and total threshold.
int tq_predict(const unsigned char *m, unsigned length, const unsigned char *rgb) {
    if (!m || !rgb || length != 11 || *m != 'L') return -1;
    for (int j = 1; j <= 5; ++j)
        if (m[j] < 32 || m[j] > 126) return -1;
    // Green channel, horizontal then vertical. The two strides add up to 99.
    for (int d = 3; d <= 96; d *= 32) {
        int total = 0;
        for (int line = 0; line < 32; ++line) {
            const unsigned char *p = rgb + line*(99-d)+1;
            int prev = *p, sum = prev, lo = prev, hi = prev, rough = 0;
            for (int j = 1; j < 32; ++j) {
                int v = p[d*j];
                sum += v;
                if (v < lo) lo = v;
                if (v > hi) hi = v;
                int diff = __builtin_abs(v-prev);
                rough += diff < m[8] ? diff : m[8];
                prev = v;
            }
            int vote = 4*(sum-32*lo)-m[6]*(32*hi-sum)-m[7]*rough;
            if (vote > 128*m[9]) vote = 128*m[9];
            total += vote > 0 ? vote : 0;
        }
        if (total > 256*m[10]) return 1;
    }
    return 0;
}
