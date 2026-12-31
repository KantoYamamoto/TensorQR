// D | five-byte name | local contrast | vote threshold
// Sample the central 2,048 bytes of an interleaved 32 x 32 RGB crop.
// A stride of 101 bytes visits every sample once in near-diagonal runs.
int tq_predict(const unsigned char *m, unsigned length, const unsigned char *rgb) {
    if (!m || !rgb || length != 8 || m[0] != 'D') return -1;
    unsigned remaining = m[7], pos = 0;
    // Reload the threshold per group to save a live register on Cortex-M4.
    const volatile unsigned char *contrast = m + 6;
    do {
        unsigned sum = 0, lo = 255, hi = 0;
        do {
            unsigned v = rgb[pos + 512];
            pos = (pos + 101) & 2047;
            if (v < lo) lo = v;
            if (v > hi) hi = v;
            sum += v;
        } while (pos & 7);
        remaining -= sum > 4 * (lo + hi + *contrast);
    } while (pos);
    // At most 256 votes. Bit 31 is set exactly when votes exceed m[7].
    return remaining >> 31;
}
