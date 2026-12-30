// J: a six-letter target, unsigned threshold, then five signed coefficients.
// Input is 32 x 32 RGB. A centered crop limits contributions from the background.
int tq_predict(const unsigned char *model, unsigned length, const unsigned char *rgb) {
    if (!model || !rgb || length != 13 || model[0] != 'J') return -1;
    for (int i = 1; i <= 6; ++i)
        if ((unsigned)((model[i] | 32) - 'a') >= 26) return -1;

    const signed char *w = (const signed char *)(model + 8);
    int sum = 0;
    for (int y = 8; y < 24; ++y) {
        for (int x = 8; x < 24; ++x) {
            const unsigned char *p = rgb + (32 * y + x) * 3;
            int r = p[0], g = p[1], b = p[2];
            int delta = r > g ? r - g : g - r;
            int value = w[0]*r + w[1]*g + w[2]*b + w[3]*32 + w[4]*delta;
            if (value > 0) sum += value;
        }
    }
    return sum > model[7] * 4096;
}
