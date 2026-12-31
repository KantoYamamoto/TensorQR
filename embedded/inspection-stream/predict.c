// Browser equivalent of the Thumb FIFO routine in stream.c. The browser
// supplies a 64 x 64 RGB frame instead of a hardware byte port.
int tq_predict(const unsigned char *m, unsigned length, const unsigned char *rgb) {
    if (!m || !rgb || length != 2 || m[0] != 'C') return -1;
    unsigned window = 0, count = 0;
    for (int i = 2; i < 64 * 64 * 3; i += 3) {
        window = (window << 8) | rgb[i];
        count += (window >> 24) > rgb[i] + 44u;
    }
    return count > m[1];
}
