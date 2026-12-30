// Four-class adaptation of mattn/tiny-curry's train.c.
// Copyright (c) 2026 Yasuhiro Matsumoto. See tiny-curry.LICENSE.txt (MIT).
#include <math.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

enum { CLASSES = 4, CHANNELS = 6, PIXELS = 32 * 32 * 3, WEIGHTS = 504, BATCH = 64 };
static const int outputs[] = {6, 6, 6, 6, CLASSES};

// Keep a single image's activations, pooling indices and sine derivatives.
static float input[5][CHANNELS][32 * 34];
static int peak[5][CHANNELS][16 * 16];
static float slope[5][CHANNELS][16 * 16];

static void forward(const uint8_t *image, const float *weights, float *score) {
    for (int c = 0; c < CHANNELS; c++) {
        for (int y = 0; y < 32; y++) {
            for (int x = 0; x < 32; x++) {
                input[0][c][y * 34 + x + 1] = image[(c % 3) * 1024 + y * 32 + x] / 255.f;
            }
        }
    }
    for (int l = 0; l < 5; l++) {
        int s = 32 >> l, h = s / 2;
        for (int n = 0; n < outputs[l]; n++) {
            const float *kernel = weights + 108 * l + 18 * n;
            float conv[32 * 32];
            memset(conv, 0, sizeof(float) * s * s);
            for (int c = 0; c < CHANNELS; c++) {
                const float *k = kernel + 3 * c;
                for (int y = 0; y < s; y++) {
                    const float *row = input[l][c] + y * (s + 2);
                    for (int x = 0; x < s; x++) {
                        conv[y * s + x] += k[0]*row[x] + k[1]*row[x+1] + k[2]*row[x+2];
                    }
                }
            }
            for (int y = 0; y < h; y++) {
                for (int x = 0; x < h; x++) {
                    int p = 2 * (y * s + x), m = p;
                    if (conv[p+1] > conv[m]) m = p+1;
                    if (conv[p+s] > conv[m]) m = p+s;
                    if (conv[p+s+1] > conv[m]) m = p+s+1;
                    peak[l][n][y*h+x] = m;
                    slope[l][n][y*h+x] = cosf(conv[m]);
                    float value = sinf(conv[m]);
                    if (l == 4) score[n] = value;
                    else input[l+1][n][x*(h+2)+y+1] = value; // transpose with zero padding
                }
            }
        }
    }
}

static void backward(const float *loss_grad, const float *weights, float *grad) {
    static float deltas[2][CHANNELS][16 * 18];
    for (int n = 0; n < CLASSES; n++) deltas[0][n][1] = loss_grad[n];
    for (int l = 4; l >= 0; l--) {
        int s = 32 >> l, h = s / 2;
        float (*next)[16 * 18] = deltas[1 - l % 2];
        if (l) {
            for (int c = 0; c < CHANNELS; c++) memset(next[c], 0, s*(s+2)*sizeof(float));
        }
        for (int n = 0; n < outputs[l]; n++) {
            for (int y = 0; y < h; y++) {
                for (int x = 0; x < h; x++) {
                    float g = deltas[l % 2][n][x*(h+2)+y+1] * slope[l][n][y*h+x];
                    int m = peak[l][n][y*h+x], pos = m / s * (s+2) + m % s;
                    for (int c = 0; c < CHANNELS; c++) {
                        int k = l * 108 + n * 18 + c * 3;
                        for (int i = 0; i < 3; i++) {
                            grad[k+i] += g * input[l][c][pos+i];
                            if (l) next[c][pos+i] += g * weights[k+i];
                        }
                    }
                }
            }
        }
    }
}

static uint64_t state;
static uint32_t random_u32(void) {
    state ^= state << 13;
    state ^= state >> 7;
    state ^= state << 17;
    return state >> 32;
}

int main(int argc, char **argv) {
    if (argc != 4) {
        fprintf(stderr, "Usage: %s SEED STEPS OUTPUT\n", argv[0]);
        return 1;
    }
    state = strtoull(argv[1], NULL, 10) * UINT64_C(0x9E3779B97F4A7C15) + 1;
    int steps = atoi(argv[2]);
    if (steps < 1) return 1;
    FILE *file = fopen("food-train.bin", "rb");
    uint32_t count[CLASSES];
    if (!file || fread(count, sizeof(*count), CLASSES, file) != CLASSES) return 1;
    uint8_t *views[CLASSES];
    for (int n = 0; n < CLASSES; n++) {
        if (!count[n] || count[n] > 100000) return 1;
        views[n] = malloc(count[n] * PIXELS);
        if (!views[n] || fread(views[n], PIXELS, count[n], file) != count[n]) return 1;
    }
    fclose(file);

    float w[WEIGHTS], q[WEIGHTS], first[WEIGHTS] = {0}, second[WEIGHTS] = {0};
    for (int i = 0; i < WEIGHTS; i++) w[i] = (random_u32() / 4294967296.f - .5f) * .9f;
    for (int step = 1; step <= steps; step++) {
        float grad[WEIGHTS] = {0};
        float progress = (float)step / steps;
        // The forward pass sees the nine allowed values after a warm-up.
        for (int i = 0; i < WEIGHTS; i++) q[i] = progress > .3f ? roundf(w[i]*8)/8 : w[i];
        for (int b = 0; b < BATCH; b++) {
            int label = b % CLASSES;
            float scores[CLASSES], delta[CLASSES], total = 0;
            const uint8_t *view = views[label] + (random_u32() % count[label]) * PIXELS;
            forward(view, q, scores);
            // Cross-entropy on the four bounded scores, with fixed logit scale.
            const float scale = 4.f;
            for (int n = 0; n < CLASSES; n++) total += (delta[n] = expf(scale * scores[n]));
            for (int n = 0; n < CLASSES; n++) delta[n] = (delta[n]/total - (n==label)) * scale / BATCH;
            backward(delta, q, grad);
        }
        float rate = .016f * (progress < .1f ? progress * 10 :
                            .5f * (1 + cosf(3.14159265f * (progress-.1f) / .9f)));
        float b1 = 1 - powf(.9f, step), b2 = 1 - powf(.999f, step);
        for (int i = 0; i < WEIGHTS; i++) {
            first[i] = .9f*first[i] + .1f*grad[i];
            second[i] = .999f*second[i] + .001f*grad[i]*grad[i];
            w[i] -= rate * (first[i]/b1) / (sqrtf(second[i]/b2) + 1e-8f);
            w[i] = fmaxf(-.5f, fminf(.5f, w[i]));
        }
    }
    for (int i = 0; i < WEIGHTS; i++) q[i] = roundf(w[i]*8)/8;
    FILE *out = fopen(argv[3], "wb");
    if (!out || fwrite(q, sizeof(float), WEIGHTS, out) != WEIGHTS) return 1;
    return fclose(out) != 0;
}
