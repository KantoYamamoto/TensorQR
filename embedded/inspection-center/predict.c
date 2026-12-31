// V = Crack, W = Hex bolt. The remaining three bytes are signed.
int tq_predict(const unsigned char *m, unsigned length, const unsigned char *rgb) {
    if (!m || !rgb || length != 4 || (unsigned)(m[0] - 'V') > 1) return -1;
    unsigned remaining = (signed char)m[1] * 8192;
    // Rows 10–21. Compare blue with the sample three pixels ahead in
    // raster order, including across row boundaries. Skip the final three.
    for (int i = 22*96 - 12; i >= 10*96; i -= 3) {
        const unsigned char *p = rgb + i;
        remaining -= (signed char)m[2] * (2*p[2] - p[0]);
        if (p[2] - p[11] > 44) remaining -= (signed char)m[3] * 256;
    }
    // Even with extreme weights the absolute difference is below 2^26.
    // Bit 31 of the unsigned subtraction indicates score > threshold.
    return remaining >> 31;
}
