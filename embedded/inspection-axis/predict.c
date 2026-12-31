// A | eight-byte name | threshold in units of 64 | texture penalty
int tq_predict(const unsigned char *m, unsigned length, const unsigned char *rgb) {
    if (!m || !rgb || length != 11 || m[0] != 'A') return -1;
    unsigned remaining = m[9]*64;
    // Skip 24 pixels at the start of each group and read eight.
    // The red and blue samples span x=12..19 and y=8..21.
    const unsigned char *p = rgb + 7*96 + 20*3;
    for (int i = 14*8; i > 0; --i, p += 3) {
        if (!(i & 7)) p += 72;
        int edge = __builtin_abs(p[2] - p[194]);  // Blue two rows below.
        remaining -= 2*p[2] - p[0] - edge*m[10];
    }
    // The absolute difference is below 2^23 for every possible byte.
    // Bit 31 of the unsigned subtraction flags a score above the cut.
    return remaining >> 31;
}
