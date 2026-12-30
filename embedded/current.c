// TensorQR F5, corresponding to docs/food-model.js. No runtime libraries.
// Input: the binary model after Base44 decoding, and a 32x32 RGB center crop.
// Output: the index of the winning label in QR order, or -1 for malformed F5.
// Compile with a hardware single-precision FPU and -fno-math-errno.

typedef unsigned char Byte;

typedef struct {
    Byte digit[78];  // Little-endian limbs, 80 bytes minus the F5 tag.
    unsigned n;
} Integer;

// Divide by a small radix in place, returning the remainder.
static unsigned pop(Integer *x, unsigned radix) {
    unsigned remainder = 0;
    for (unsigned i = x->n; i; ) {
        unsigned v = remainder * 256 + x->digit[--i];
        x->digit[i] = v / radix;
        remainder = v % radix;
    }
    while (x->n && !x->digit[x->n - 1]) --x->n;
    return remainder;
}

// Unpack the base-29 text back to front: four labels, then an optional name.
// Letters are 0..25, space is 26, ampersand is 27, and 28 ends each field.
static int valid_text(Integer *x) {
    // Of the original 624 bits, 162 uniform bits and 60 row bits have
    // already been removed. At most 82 base-29 digits and one terminator.
    Byte text[83], offsets[4];
    unsigned count = 0, length = 0, start = 0;
    while (x->n && length < sizeof(text)) {
        int done = x->n == 1 && x->digit[0] == 1;
        unsigned c = done ? 28 : pop(x, 29);
        text[length++] = c;
        if (c != 28) continue;
        if (length == start + 1 || text[start] == 26 || text[length - 2] >= 26)
            return 0;
        if (count < 4) {
            // Include the separator when comparing to distinguish prefixes.
            for (unsigned i = 0; i < count; ++i) {
                for (unsigned j = 0; text[start + j] == text[offsets[i] + j]; ++j)
                    if (text[start + j] == 28) return 0;
            }
            offsets[count] = start;
        }
        ++count;
        if (done) return count == 4 || count == 5;
        if (count == 5) return 0;
        start = length;
    }
    return 0;
}

static int unpack(const Byte *model, unsigned length, signed char weights[162],
                  float scale[3], float bias[3]) {
    if (length < 3 || length > 80 || model[0] != 'F' || model[1] != '5' || !model[2])
        return 0;
    Integer x;
    x.n = length - 2;
    for (unsigned i = 0; i < x.n; ++i) x.digit[i] = model[length - 1 - i];

    static const Byte bounds[] = {0, 1, 3, 11, 35, 75, 99, 107, 109};
    for (int i = 161; i >= 0; --i) {
        if (i % 54 < 18) {
            weights[i] = (int)pop(&x, 8) - 4;
            continue;
        }
        // Inverse rANS: replace the remainder in base 109 with its
        // within-symbol offset. The result cannot exceed the old value.
        unsigned slot = pop(&x, 109), symbol = 0;
        while (slot >= bounds[symbol + 1]) ++symbol;
        weights[i] = (int)symbol - 4;
        unsigned frequency = bounds[symbol + 1] - bounds[symbol];
        unsigned carry = slot - bounds[symbol];
        for (unsigned j = 0; j < x.n; ++j) {
            carry += x.digit[j] * frequency;
            x.digit[j] = carry;
            carry >>= 8;
        }
        if (carry) x.digit[x.n++] = carry;
    }
    int normalized = 0;
    for (int row = 2; row >= 0; --row) {
        bias[row] = ((int)pop(&x, 4096) - 2048) / 512.0f;
        unsigned value = pop(&x, 256);
        if (!value) return 0;
        if (value == 255) normalized = 1;
        scale[row] = value / 255.0f;
    }
    return normalized && valid_text(&x);
}

#include "features.h"

int tq_predict(const unsigned char *model, unsigned length, const unsigned char *rgb) {
    signed char weights[162];
    float x[54], scale[3], bias[3];
    if (!model || !rgb || !unpack(model, length, weights, scale, bias)) return -1;
    features(rgb, x);
    // Scores are relative to class 3. Ties go to the lowest class index.
    float best = 0;
    int winner = 3;
    for (int row = 2; row >= 0; --row) {
        float s = bias[row];
        for (int j = 0; j < 54; ++j) s += x[j] * weights[row * 54 + j];
        s *= scale[row];
        if (s >= best) {
            winner = row;
            best = s;
        }
    }
    return winner;
}
