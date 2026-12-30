// Host-side trainer. Build with c++ -std=c++17 -O2 train.cpp -o fit
// Run ./fit "Hex bolt" train32.bin val32.bin > bolt.bin
#include <algorithm>
#include <array>
#include <cmath>
#include <cstdio>
#include <cstdlib>
#include <string>
#include <vector>
#include "predict.c"

static void require(bool ok, const char *error) {
    if (!ok) {
        std::fprintf(stderr, "%s\n", error);
        std::exit(1);
    }
}

struct Record { int x[FEATURES], label; };
struct Data {
    std::vector<Record> rows;
    int count[2] = {};

    explicit Data(const char *path) {
        FILE *file = std::fopen(path, "rb");
        require(file, "Cannot open crop file.");
        int label;
        while ((label = std::fgetc(file)) != EOF) {
            unsigned char rgb[3072];
            require(label <= 1 && std::fread(rgb, 1, sizeof(rgb), file) == sizeof(rgb),
                    "Expected records of one binary label and 32 x 32 RGB bytes.");
            ++count[label];
            Record row;
            row.label = label;
            features(rgb, row.x);
            rows.push_back(row);
        }
        require(!std::ferror(file) && count[0] && count[1], "Both classes are required.");
        std::fclose(file);
    }
};

using Weights = std::array<int, FEATURES>;

static int score(const Record &row, const Weights &q) {
    int total = 0;
    for (int i = 0; i < FEATURES; ++i) total += q[i] * row.x[i];
    return total;
}

// Twice balanced accuracy, scaled by the product of the class counts.
static long long correct(const Data &data, const Weights &q, int cut) {
    long long total = 0;
    for (const auto &row : data.rows)
        if ((score(row, q) > cut) == row.label) total += data.count[1-row.label];
    return total;
}

// Choose a midpoint between distinct training scores. Sweep the boundary
// upward, changing the weighted count only after processing an entire tie.
static int boundary(const Data &data, const Weights &q) {
    std::vector<std::pair<int,int>> points;
    for (const auto &row : data.rows)
        points.emplace_back(score(row, q), row.label ? -data.count[0] : data.count[1]);
    std::sort(points.begin(), points.end());
    long long best = 0, gain = 0;
    int cut = points.front().first - 1;
    for (size_t j = 1; j < points.size(); ++j) {
        gain += points[j-1].second;
        int low = points[j-1].first, high = points[j].first;
        if (low < high && gain > best) {
            best = gain;
            cut = low + (high-low)/2;
        }
    }
    return cut;
}

int main(int argc, char **argv) {
    require(argc == 4, "Usage: fit LABEL train32.bin val32.bin > model.bin");
    std::string label(argv[1]);
    require(!label.empty() && label.size() <= 9, "Expected 1 to 9 ASCII characters.");
    for (unsigned char ch : label) require(ch >= 32 && ch <= 126, "Expected printable ASCII.");
    const Data train(argv[2]), val(argv[3]);

    // Fit a centered ridge regression with equal total weight per class.
    double mean[FEATURES] = {}, gram[FEATURES][FEATURES+1] = {};
    for (const auto &row : train.rows)
        for (int i = 0; i < FEATURES; ++i)
            mean[i] += row.x[i] * 0.5 / train.count[row.label];
    for (const auto &row : train.rows) {
        for (int j = 0; j < FEATURES; ++j) {
            double z = (row.x[j] - mean[j]) * 0.5 / train.count[row.label];
            for (int i = 0; i < FEATURES; ++i) gram[j][i] += z * (row.x[i] - mean[i]);
            gram[j][FEATURES] += z * (2*row.label - 1);
        }
    }
    double trace = 0;
    for (int i = 0; i < FEATURES; ++i) trace += gram[i][i];
    require(trace > 0, "Training features are constant.");

    Weights chosen{};
    int threshold = 0;
    long long best = -1;
    for (double penalty : {0.003, 0.01, 0.03, 0.1, 0.3, 1.0}) {
        double a[FEATURES][FEATURES+1];
        for (int i = 0; i < FEATURES; ++i) {
            std::copy_n(gram[i], FEATURES+1, a[i]);
            a[i][i] += penalty * trace / FEATURES;
        }
        for (int j = 0; j < FEATURES; ++j) {
            for (int k = j+1; k <= FEATURES; ++k) a[j][k] /= a[j][j];
            for (int i = 0; i < FEATURES; ++i) {
                if (i == j) continue;
                for (int k = j+1; k <= FEATURES; ++k) a[i][k] -= a[i][j] * a[j][k];
            }
        }
        double peak = 0;
        for (const auto &row : a) peak = std::max(peak, std::abs(row[FEATURES]));
        require(peak > 0, "No predictive signal.");
        Weights q;
        double center = 0;
        for (int j = 0; j < FEATURES; ++j) {
            q[j] = std::lround(127 * a[j][FEATURES] / peak);
            center += mean[j] * q[j];
        }
        for (int cut : {boundary(train, q), int(std::lround(center))}) {
            long long value = correct(val, q, cut);
            if (value > best) {
                best = value;
                chosen = q;
                threshold = cut;
            }
        }
    }

    require(threshold >= -8388608 && threshold <= 8388607, "Threshold out of range.");
    std::vector<unsigned char> model = {'E', static_cast<unsigned char>(label.size())};
    model.insert(model.end(), label.begin(), label.end());
    for (int i = 0; i < 3; ++i) model.push_back(unsigned(threshold) >> (8*i));
    for (int w : chosen) model.push_back(w);
    std::fprintf(stderr, "Validation balanced accuracy %.4f, %zu bytes\n",
                 best / (2.0 * val.count[0] * val.count[1]), model.size());
    return std::fwrite(model.data(), 1, model.size(), stdout) == model.size() ? 0 : 1;
}
