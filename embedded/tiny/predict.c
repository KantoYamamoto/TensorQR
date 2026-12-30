/* I: one tag, 32 printable ASCII bytes (four labels separated by '|'),
 * three rows of 9 signed weights followed by a little-endian signed bias.
 * Input is 32 x 32 interleaved RGB. The last class has reference score 0. */
int tq_predict(const unsigned char *model, unsigned length, const unsigned char *rgb) {
  if (!model || !rgb || length != 66 || model[0] != 'I') return -1;
  int names = 0, filled = 0;
  for (unsigned i = 1; i < 33; ++i) {
    unsigned ch = model[i];
    if (ch - 32 > 94) return -1;
    if (ch == '|') {
      if (!filled) return -1;
      ++names;
      filled = 0;
    } else filled = 1;
  }
  if (names != 3 || !filled) return -1;

  int best = 3, high = 0;
  const signed char *w = (const signed char *)model + 66;
  for (int row = 2; row >= 0; --row) {
    w -= 11;
    int score = (w[10] * 256 + (unsigned char)w[9]) * 1024;
    for (int c = 0; c < 3; ++c) {
      int sum = 0, squares = 0, edge = 0;
      for (int i = c; i < 31 * 96; i += 3) {
        int v = rgb[i], d = v - rgb[i + 96];
        sum += v;
        squares += v * v;
        edge += d < 0 ? -d : d;
      }
      score += sum * w[c*3] + (squares >> 7) * w[c*3+1] + edge * w[c*3+2];
    }
    if (score >= high) {
      high = score;
      best = row;
    }
  }
  return best;
}
