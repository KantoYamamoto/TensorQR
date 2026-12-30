// E: one tag byte, label length, printable ASCII label, signed 24-bit
// little-endian threshold, then 28 signed byte weights. Input is 32 x 32 RGB.
enum { ZONES = 4, STATS = 7, FEATURES = ZONES * STATS };

static void features(const unsigned char *rgb, int out[FEATURES]) {
    for (int i = 0; i < FEATURES; ++i) out[i] = 0;
    // Ignore one border pixel. Split the interior at radii 5, 10 and 15
    // so the model can distinguish a recessed center from the outer rim.
    int count[ZONES] = {0, 0, 0, 0};
    for (int y = 1; y < 31; ++y) {
        for (int x = 1; x < 31; ++x) {
            int dx = 2*x - 31, dy = 2*y - 31;
            int r = dx*dx + dy*dy;
            int zone = (r >= 100) + (r >= 400) + (r >= 900);
            ++count[zone];
            int *s = out + STATS*zone;
            // Use green as a low-cost approximation to brightness.
            const unsigned char *p = rgb + 3*(32*y + x) + 1;
            int v = *p;
            int edge = __builtin_abs(p[3] - p[-3]) + __builtin_abs(p[96] - p[-96]);
            int lap = __builtin_abs(p[3] + p[-3] + p[96] + p[-96] - 4*v);
            if (255 - v > s[0]) s[0] = 255 - v;
            if (v > s[1]) s[1] = v;
            if (edge/2 > s[2]) s[2] = edge/2;
            s[3] += v;
            s[4] += 2*edge;
            s[5] += 2*lap;
            s[6] += edge > 48 ? 255 : 0;
        }
    }
    for (int i = 0; i < ZONES; ++i) {
        int *s = out + STATS*i;
        for (int j = 3; j < STATS; ++j)
            s[j] = (s[j] + count[i]/2) / count[i];
    }
}

int tq_predict(const unsigned char *model, unsigned length, const unsigned char *rgb) {
    if (!model || !rgb || length < FEATURES + 6 || length > 42 ||
        model[0] != 'E' || length != model[1] + FEATURES + 5u) return -1;
    for (unsigned i = 2; i < model[1] + 2u; ++i)
        if (model[i] < 32 || model[i] > 126) return -1;
    const unsigned char *p = model + 2 + model[1];
    int cut = p[0] + 256*p[1] + 65536*(signed char)p[2];
    const signed char *weights = (const signed char *)(p + 3);
    int x[FEATURES], score = 0;
    features(rgb, x);
    for (int i = 0; i < FEATURES; ++i) score += x[i] * weights[i];
    return score > cut;
}
