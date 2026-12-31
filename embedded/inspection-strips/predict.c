// Q: eight ASCII label bytes, signed threshold, three unsigned weights.
// Measure blue on the right, red on the left and vertical texture near center.
int tq_predict(const unsigned char *m, unsigned length, const unsigned char *rgb) {
    if (!m || !rgb || length != 13 || *m != 'Q') return -1;
    int score = 0;
    // At each row start skip 24 pixels, then visit 8. The offsets
    // sample red at x=4..11, blue at x=18..25 and differences at x=10..17.
    const unsigned char *p = rgb + 3*(7*32+12);
    for (int i = 0; i < 16*8; ++i, p += 3) {
        if ((i & 7) == 0) p += 72;
        int g = __builtin_abs(p[-76] - p[116]);
        score += m[10]*p[44] - m[11]*p[0] - m[12]*g;
    }
    return score > (signed char)m[9]*1024;
}
