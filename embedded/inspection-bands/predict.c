// X = Crack, Y = Hex bolt. Both carry one signed threshold, an unsigned
// contrast cutoff, four signed edge weights and four signed light weights.
int tq_predict(const unsigned char *m, unsigned length, const unsigned char *rgb) {
    if (!m || !rgb || length != 11 || (unsigned)(m[0]-'X') > 1) return -1;
    int sum = 0;
    // Operate on the flat green stream. The four-pixel lag also compares
    // the end of each row with the start of the next. Omit the final four.
    for (int i = 0; i < 1020; ++i) {
        const unsigned char *p = rgb + 3*i + 1;
        int band = i >> 8;
        int rise = p[12] - *p;
        sum += (signed char)m[band+7] * *p;
        if (rise > m[2]) sum += 128*(signed char)m[band+3];
    }
    return sum > (signed char)m[1]*4096;
}
