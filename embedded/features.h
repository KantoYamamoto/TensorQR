// Same 54 contrast features for F5, P3 and U.
static void features(const unsigned char *rgb, float x[54]) {
    for (int inset = 0; inset <= 8; inset += 4) {
        int end = 32 - inset;
        for (int order = 0; order < 3; ++order) {
            int top = inset + (order == 1);
            int left = inset + 2 * (order == 2);
            int count = (end - top) * (end - left);
            float denom = count * 255;
            for (int c = 0; c < 3; ++c) {
                unsigned sum = 0, squares = 0;
                for (int y = top; y < end; ++y) {
                    for (int col = left; col < end; ++col) {
                        const unsigned char *p = rgb + (32 * y + col) * 3 + c;
                        int v = *p;
                        if (order == 1) v -= p[-96];
                        if (order == 2) v += p[-6] - 2 * p[-3];
                        sum += v < 0 ? -v : v;
                        squares += v * v;
                    }
                }
                // Compute variance exactly before converting to float. Split
                // the conversion to keep it on the M4F without a runtime call.
                unsigned long long d = (unsigned long long)squares * count
                                     - (unsigned long long)sum * sum;
                float variance = (unsigned)(d >> 32) * 4294967296.0f + (unsigned)d;
                int j = (inset / 4) * 18 + order * 6 + c;
                x[j] = sum / denom;
                x[j + 3] = __builtin_sqrtf(variance) / denom;
            }
        }
    }

    for (int j = 0; j < 54; j += 3) {
        float r = x[j], g = x[j + 1], b = x[j + 2];
        float k = j % 18 < 3 ? 1 : j % 18 < 6 ? 2 : 4;
        x[j] = k * (r + 2 * g + b) / 4;
        x[j + 1] = k * (r - b);
        x[j + 2] = k * (4 * g - 2 * r - 2 * b);
    }
    for (int j = 0; j < 18; ++j) {
        float a = x[j], b = x[j + 18], c = x[j + 36];
        x[j] = (a + b + c) / 3;
        x[j + 18] = 2 * (a - b);
        x[j + 36] = 2 * (b - c);
    }
}
