// Z: 5-byte target name, local contrast threshold, vote threshold.
// Each odd stride visits all 1,024 blue samples exactly once. A segment wraps in raster order at image boundaries.
int tq_predict(const unsigned char *m, unsigned length, const unsigned char *rgb) {
    if (!m || !rgb || length != 8 || m[0] != 'Z') return -1;
    int votes = 0;
    for (unsigned step = 31; step <= 33; step += 2) {
        unsigned pos = 0;
        do {
            int lo = 255, hi = 0, sum = 0;
            do {
                int v = rgb[3*pos + 2];
                pos = (pos + step) & 1023;
                if (v < lo) lo = v;
                if (v > hi) hi = v;
                sum += v;
            } while (pos & 7);
            // Exactly eight samples. The dark dip relative to the mean
            // must exceed the bright peak by more than the local cutoff.
            votes += sum > 4*(lo + hi + m[6]);
        } while (pos);
    }
    return votes > m[7];
}
