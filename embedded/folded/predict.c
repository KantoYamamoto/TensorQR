// B8. Transform the coefficients once when creating the QR, then apply
// them directly to each pair of unnormalized image moments. No feature array.
int tq_predict(const unsigned char *m, unsigned len, const unsigned char *rgb) {
    if (!m || !rgb || len < 177 || len > 213 || m[0] != 'B' || m[1] != '8') return -1;
    unsigned count = 0, prev = 1;
    for (unsigned j = 2; j < len - 168; ++j) {
        unsigned sep = m[j] == '|';
        if ((prev && sep) || m[j] < 32 || m[j] > 126) return -1;
        count += sep;
        prev = sep;
    }
    if (count != 3 || prev) return -1;
    const unsigned char *p = m + len - 168;
    float score[3];
    for (int i = 0; i < 3; ++i, p += 2)
        score[i] = (short)(p[0] | (p[1] << 8));
    const signed char *w = (const signed char *)p;
    for (int inset = 0; inset <= 8; inset += 4) {
        for (int order = 0; order < 3; ++order) {
            for (int c = 0; c < 3; ++c, w += 6) {
                int sum = 0, sq = 0, n = 0;
                for (int y = inset + (order == 1); y < 32 - inset; ++y) {
                    for (int col = inset + 2 * (order == 2); col < 32 - inset; ++col) {
                        const unsigned char *v = rgb + (32 * y + col) * 3 + c;
                        int d = *v;
                        if (order == 1) d -= v[-96];
                        if (order == 2) d += v[-6] - 2 * v[-3];
                        sum += d < 0 ? -d : d;
                        sq += d * d;
                        ++n;
                    }
                }
                float mean = (float)sum / n;
                float var = (float)sq / n - mean * mean;
                float sd = __builtin_sqrtf(var > 0 ? var : 0);
                for (int i = 0; i < 3; ++i)
                    score[i] += w[i]*mean + w[i+3]*sd;
            }
        }
    }
    float best = 0;
    int choice = 3;
    for (int row = 2; row >= 0; --row)
        if (score[row] >= best) { best = score[row]; choice = row; }
    return choice;
}
