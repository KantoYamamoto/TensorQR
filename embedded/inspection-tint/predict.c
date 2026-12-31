// T | eight-byte name | threshold in units of 32 | texture penalty
int tq_predict(const unsigned char *m, unsigned length, const unsigned char *rgb) {
    if (!m || !rgb || length != 11 || m[0] != 'T') return -1;
    unsigned remaining = m[9]*32;
    // Each group skips 24 pixels then reads 8. The first red sample
    // is at (9, 8). Blue is five pixels right of red.
    const unsigned char *p = rgb + 7*96 + 17*3;
    for (int i = 0; i < 128; ++i, p += 3) {
        if (!(i & 7)) p += 72;
        // Compare blue with the pixel one left and two rows down.
        int edge = __builtin_abs(p[17] - p[206]);
        remaining -= 2*p[17] - p[0] - edge*m[10];
    }
    // The difference fits in 25 signed bits. Its top bit indicates
    // that the score exceeded the threshold.
    return remaining >> 31;
}
