// Research O1 with one linear term, feature 716, on 32 × 32 RGB.
// The QR supplies a six-byte label, signed cutoff and signed 4-bit weight.
int tq_predict(const unsigned char *m, unsigned len, const unsigned char *rgb) {
    if (!m || !rgb || len != 13 || m[0] != 'O' || m[1] != '1' || m[2] != 6)
        return -1;
    for (int i = 3; i < 9; ++i)
        if (m[i] < 33 || m[i] > 126) return -1;
    if ((m[11] | ((m[12] & 15) << 8)) != 716) return -1;
    int weight = m[12] >> 4;
    if (!weight) return -1;
    if (weight >= 8) weight -= 16;
    int cut = (short)(m[9] | (m[10] << 8));

    // First band of R - 2G + B in the central 18 × 18 window.
    int count = 0;
    for (int y = 7; y < 25; ++y) {
        for (int x = 7; x < 25; ++x) {
            const unsigned char *p = rgb + 3 * (32 * y + x);
            count += p[0] - 2 * p[1] + p[2] < -30;
        }
    }
    // round(255 * sqrt(count / 324)) by comparing squared half-steps.
    int value = 0;
    while (81 * (2 * value + 1) * (2 * value + 1) <= 255 * 255 * count)
        ++value;
    return (value - 96) * weight > cut;
}
