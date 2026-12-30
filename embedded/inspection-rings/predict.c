// G: eight-byte name, signed 16-bit LE threshold and five triplets
// of signed weights for intensity, radial and tangential contrast.
static int ring_score(const unsigned char *rgb, const signed char *w) {
    int score = 0;
    const unsigned char *p = rgb + 3*(32+1) + 1; // green at (1,1)
    for (int y = -29; y <= 29; y += 2, p += 6) {
        for (int x = -29; x <= 29; x += 2, p += 3) {
            int r = x*x + y*y;
            int ring = (r >= 100) + (r >= 196) + (r >= 484) + (r >= 676);
            const signed char *a = w + 3*ring;
            int gx = p[3] - p[-3], gy = p[96] - p[-96];
            int radial = __builtin_abs(x*gx + y*gy);
            int tangent = __builtin_abs(x*gy - y*gx);
            // Limit strong reflections independently along the two directions.
            if (radial > 1024) radial = 1024;
            if (tangent > 512) tangent = 512;
            score += a[0]*8*p[1] + a[1]*radial + a[2]*tangent;
        }
    }
    return score;
}

int tq_predict(const unsigned char *m, unsigned length, const unsigned char *rgb) {
    if (!m || !rgb || length != 26 || m[0] != 'G') return -1;
    for (unsigned j = 8; j > 0; --j)
        if (m[j] < 32 || m[j] > 126) return -1;
    int cut = m[9] + 256*(signed char)m[10];
    return ring_score(rgb, (const signed char *)(m + 11)) > cut * 1024;
}
