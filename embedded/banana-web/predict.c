// Subset of the main app's R format: raw 4-bit weights on histogram
// counts from the first feature bank. No Maybe range or other features.
typedef unsigned char Byte;

// One of six intensity bands. Compare rational values directly so pixels at
// the band edges match the 32 × 32 descriptor in the main app.
static int in_band(const Byte *p, int channel, int band) {
    int r = p[0], g = p[1], b = p[2];
    int hi = r > g ? r : g, lo = r < g ? r : g;
    if (b > hi) hi = b;
    if (b < lo) lo = b;
    int u = 220 * (r - g), v = 220 * (g - b);
    int z, scale = hi + 16;
    switch (channel) {
        case 0: z = r + 2*g + b - 512; scale = 4; break;
        case 1: z = u; break;
        case 2: z = v; break;
        case 3: z = u - v; break;
        case 4: z = 2*u - v; break;
        case 5: z = 2*v - u; break;
        case 6: z = 7 * (r - g); scale = 5; break;
        case 7: z = r - 2*g + b; scale = 1; break;
        case 8: z = hi - lo - 64; scale = 1; break;
        default: z = u + v - 50 * scale; break;
    }
    return (!band || z >= (band * 20 - 50) * scale)
        && (band == 5 || z < (band * 20 - 30) * scale);
}

int tq_predict(const Byte *m, unsigned len, const Byte *rgb) {
    if (!m || !rgb || len < 14 || len > 80 || (len & 1) ||
        m[0] != 'R' || m[1] || m[2] != 6 || m[11]) return -1;
    for (int i = 3; i < 9; i++)
        if (m[i] < 33 || m[i] > 126) return -1;
    int cut = (short)(m[9] | (m[10] << 8)), previous = -1, score = 0;
    for (unsigned i = 12; i < len; i += 2) {
        int index = m[i] | ((m[i+1] & 15) << 8);
        int weight = (m[i+1] >> 4) - 8;
        int offset = index % 47 - 11;
        if (index <= previous || index >= 940 || !weight ||
            offset < 0 || offset % 6) return -1;
        previous = index;
        int inset = (index / 47 % 2) * 7, side = 32 - 2 * inset;
        int count = 0;
        for (int y = inset; y < 32 - inset; ++y)
            for (int x = inset; x < 32 - inset; ++x)
                count += in_band(rgb + 3*(32*y + x), index / 94, offset / 6);
        // Round 255 * sqrt(count) / side using squared half-steps.
        int value = 0;
        while (side * side * (2*value + 1) * (2*value + 1) <= 4*255*255 * count)
            ++value;
        score += (value - 96) * weight;
    }
    return score > cut;
}
