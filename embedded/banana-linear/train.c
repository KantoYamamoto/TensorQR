// Host tool. From the repository root, with the balanced Open Images crops:
//   cc -O2 embedded/banana-linear/train.c -lm -o fit
//   ./fit train32.bin val32.bin > model.bin
// Records contain a label (0 or 1), then 32 x 32 row-major RGB bytes.
#include <math.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include "predict.c"

static double sums[BINS + 1], gram[BINS][BINS + 1];
static int counts[2];

static void require(int ok, const char *message) {
    if (!ok) {
        fprintf(stderr, "%s\n", message);
        exit(1);
    }
}

// With no model, accumulate normal equations. Otherwise count correct
// predictions on the validation set using the actual quantized model.
enum { SIZE = BINS + 10 };
static void process(const char *path, const unsigned char *model, int correct[2]) {
    FILE *file = fopen(path, "rb");
    require(file != NULL, "Cannot open the specified crop file.");
    int label, seen[2] = {0};
    while ((label = fgetc(file)) != EOF) {
        unsigned char rgb[3072];
        require(label <= 1 && fread(rgb, 1, sizeof(rgb), file) == sizeof(rgb),
                "Invalid crop record.");
        ++seen[label];
        if (model) {
            correct[label] += tq_predict(model, SIZE, rgb) == label;
        } else {
            unsigned short x[BINS + 1];
            features(rgb, x);
            x[BINS] = label;
            for (int j = 0; j <= BINS; ++j) {
                sums[j] += x[j];
                if (j < BINS)
                    for (int k = 0; k <= BINS; ++k) gram[j][k] += x[j] * x[k];
            }
        }
    }
    require(!ferror(file) && seen[0] > 0 && seen[0] == seen[1], "Expected balanced crops.");
    fclose(file);
    if (!model) memcpy(counts, seen, sizeof(counts));
}

static void fit(double penalty, unsigned char model[SIZE]) {
    // Center the features and label. Scale regularization by mean variance.
    int n = counts[0] + counts[1];
    double a[BINS][BINS + 1], trace = 0;
    for (int j = 0; j < BINS; ++j) {
        for (int k = 0; k <= BINS; ++k)
            a[j][k] = gram[j][k] - sums[j] * sums[k] / n;
        trace += a[j][j];
    }
    require(trace > 0, "No feature variance.");
    for (int j = 0; j < BINS; ++j) {
        double pivot = a[j][j] + penalty * trace / BINS;
        for (int k = j + 1; k <= BINS; ++k) a[j][k] /= pivot;
        for (int i = 0; i < BINS; ++i) {
            if (i == j) continue;
            double factor = a[i][j];
            for (int k = j + 1; k <= BINS; ++k) a[i][k] -= a[j][k] * factor;
        }
    }
    double peak = 0, cut = 0;
    for (int j = 0; j < BINS; ++j) peak = fmax(peak, fabs(a[j][BINS]));
    require(peak > 0, "Cannot quantize a constant predictor.");
    memcpy(model, "H\006Banana", 8);
    for (int j = 0; j < BINS; ++j) {
        int q = (int)round(127 * a[j][BINS] / peak);
        model[10 + j] = (unsigned char)q;
        cut += q * sums[j];
    }
    // The balanced training set has mean label 0.5, the decision boundary.
    long threshold = lround(cut / n);
    require(threshold >= -32768 && threshold <= 32767, "Threshold out of range.");
    model[8] = (unsigned char)threshold;
    model[9] = (unsigned char)((unsigned long)threshold >> 8);
}

int main(int argc, char **argv) {
    require(argc == 3, "Usage: fit train32.bin val32.bin > model.bin");
    process(argv[1], NULL, NULL);
    unsigned char best[SIZE];
    int best_min = -1, best_total = -1;
    const double penalties[] = {0.1, 0.3, 1.0};
    for (int i = 0; i < 3; ++i) {
        unsigned char model[SIZE];
        int hits[2] = {0};
        fit(penalties[i], model);
        process(argv[2], model, hits);
        // Favor the weaker class, breaking ties by overall accuracy.
        int small = hits[0] < hits[1] ? hits[0] : hits[1], total = hits[0] + hits[1];
        if (small > best_min || (small == best_min && total > best_total)) {
            memcpy(best, model, SIZE);
            best_min = small;
            best_total = total;
        }
        fprintf(stderr, "penalty %.1f, TN %d, TP %d\n", penalties[i], hits[0], hits[1]);
    }
    return fwrite(best, 1, SIZE, stdout) == SIZE ? 0 : 1;
}
