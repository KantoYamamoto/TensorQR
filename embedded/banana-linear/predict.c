// H: tag, label length, printable label, little-endian signed cut and
// 72 signed byte coefficients. The source image is 32 x 32 interleaved RGB.
enum { BINS = 72 };

static int luminance(const unsigned char *p) {
    return (p[0] + 2 * p[1] + p[2]) >> 2;
}

static void features(const unsigned char *rgb, unsigned short hist[BINS]) {
    for (int j = 0; j < BINS; ++j) hist[j] = 0;
    for (int y = 1; y < 31; ++y) {
        for (int x = 1; x < 31; ++x) {
            // Keep the central square and surrounding ring separate.
            int base = x >= 5 && x < 27 && y >= 5 && y < 27 ? 0 : 36;
            const unsigned char *p = rgb + (y * 32 + x) * 3;
            int r = p[0], g = p[1], b = p[2];
            int hi = r > g ? r : g, lo = r < g ? r : g;
            if (b > hi) hi = b;
            if (b < lo) lo = b;
            int d = hi - lo;
            // Round hue to the nearest of 24 sectors. Use four brightness
            // bins when hue is unreliable at low saturation.
            int bin;
            if (4 * d < hi + 32) {
                bin = 24 + (hi >> 6);
            } else {
                int hue = hi == r ? 6 * d + g - b :
                          hi == g ? 2 * d + b - r : 4 * d + r - g;
                bin = (4 * hue + d / 2) / d;
                if (bin >= 24) bin -= 24;
            }
            ++hist[base + bin];

            int l = luminance(p - 3), right = luminance(p + 3);
            int u = luminance(p - 96), down = luminance(p + 96);
            int dx = __builtin_abs(l - right), dy = __builtin_abs(u - down);
            int edge = dx + dy;
            int lap = __builtin_abs(l + right + u + down - 4 * luminance(p));
            int shape = 4 * (edge >= 60) + 2 * (2 * lap > edge) + (dx > dy);
            ++hist[base + 28 + shape];
        }
    }
    // Compress large counts so small regions still affect the score.
    for (int j = 0; j < BINS; ++j)
        hist[j] = (unsigned short)(__builtin_sqrtf(hist[j] * 64.0f) + 0.5f);
}

int tq_predict(const unsigned char *model, unsigned length, const unsigned char *rgb) {
    if (!model || !rgb || length < BINS + 5 || length > 84 ||
        model[0] != 'H' || length != model[1] + BINS + 4u) return -1;
    for (unsigned i = 2; i < model[1] + 2u; ++i)
        if (model[i] < 32 || model[i] > 126) return -1;
    const unsigned char *cut = model + 2 + model[1];
    int threshold = cut[0] + 256 * (signed char)cut[1];
    const signed char *weights = (const signed char *)(cut + 2);
    unsigned short hist[BINS];
    features(rgb, hist);
    int score = 0;
    for (int j = 0; j < BINS; ++j) score += hist[j] * weights[j];
    return score > threshold;
}
