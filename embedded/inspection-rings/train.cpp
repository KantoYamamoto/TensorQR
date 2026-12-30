// Host-side trainer for five concentric rings. The test split is never read.
#include <algorithm>
#include <array>
#include <cmath>
#include <cstdio>
#include <fstream>
#include <numeric>
#include <stdexcept>
#include <string>
#include <vector>
#include "predict.c"

using namespace std;
constexpr int countWeights = 15;
using Vector = array<double, countWeights+1>;
struct Row {
    Vector x;
    int label;
};
using Data = vector<Row>;

Data load(const char *path) {
    ifstream stream(path, ios::binary);
    unsigned char bytes[3073];
    Data data;
    int counts[2]{};
    while (stream.read(reinterpret_cast<char *>(bytes), sizeof bytes)) {
        int label = bytes[0];
        if (label > 1) throw runtime_error("Invalid label");
        ++counts[label];
        Row row{{}, label};
        // Unit vectors recover each feature from the actual inference loop.
        for (int i = 0; i < countWeights; ++i) {
            signed char basis[countWeights]{};
            basis[i] = 1;
            row.x[i] = ring_score(bytes+1, basis) / 32.;
        }
        row.x.back() = 1;
        data.push_back(row);
    }
    if (!stream.eof() || stream.gcount() || !counts[0] || !counts[1])
        throw runtime_error("Expected labeled RGB crops from both classes");
    return data;
}

double dot(const Vector &x, const Vector &y) {
    return inner_product(x.begin(), x.end(), y.begin(), 0.);
}

// Newton steps for balanced logistic regression on standardized features.
// The last parameter is the intercept, which has no regularization penalty.
Vector fit(Data data, const Vector &mean) {
    Vector scale{}, weights{};
    int count[2]{};
    for (auto &row : data) {
        ++count[row.label];
        for (int i = 0; i < countWeights; ++i) {
            row.x[i] -= mean[i];
            scale[i] += row.x[i] * row.x[i];
        }
    }
    for (int i = 0; i < countWeights; ++i)
        scale[i] = sqrt(data.size() / max(1e-6, scale[i]));
    for (auto &row : data)
        for (int i = 0; i < countWeights; ++i) row.x[i] *= scale[i];

    constexpr int n = countWeights+1;
    for (int epoch = 0; epoch < 18; ++epoch) {
        Vector change{}, h[n]{};
        for (const auto &row : data) {
            double p = 1 / (1 + exp(-dot(row.x, weights)));
            double mass = .5 / count[row.label];
            for (int i = 0; i < n; ++i) {
                change[i] += row.x[i] * mass * (row.label-p);
                for (int j = 0; j < n; ++j)
                    h[i][j] += row.x[i] * row.x[j] * mass * p * (1-p);
            }
        }
        for (int i = 0; i < countWeights; ++i) {
            h[i][i] += 1e-4;
            change[i] -= weights[i] * 1e-4;
        }
        for (int i = 0; i < n; ++i) {
            double pivot = h[i][i];
            if (!(pivot > 0)) throw runtime_error("Singular training data");
            for (int j = i; j < n; ++j) h[i][j] /= pivot;
            change[i] /= pivot;
            for (int j = 0; j < n; ++j) if (i != j) {
                double factor = h[j][i];
                for (int k = i; k < n; ++k) h[j][k] -= factor * h[i][k];
                change[j] -= factor * change[i];
            }
        }
        for (int i = 0; i < n; ++i) weights[i] += change[i];
        if (dot(change, change) < 1e-10) break;
    }
    for (int i = 0; i < countWeights; ++i) {
        weights[i] *= scale[i];
        weights.back() -= weights[i] * mean[i];
    }
    return weights;
}

using Model = vector<unsigned char>;

Model quantize(const Data &train, const string &label) {
    Vector mean{};
    for (const auto &row : train)
        for (int i = 0; i < countWeights; ++i) mean[i] += row.x[i] / train.size();
    Vector w = fit(train, mean);
    double peak = 0, best = 1e30;
    for (int i = 0; i < countWeights; ++i) peak = max(peak, abs(w[i]));
    if (!(peak > 0)) throw runtime_error("No predictive signal");

    // Compensate at the training mean for rounding each coefficient.
    // Choose a signed-byte scale that preserves the fitted training logits.
    vector<unsigned char> model;
    for (int level = 64; level <= 127; ++level) {
        double scale = level / peak;
        Vector q{};
        double cut = -w.back() * scale;
        for (int i = 0; i < countWeights; ++i) {
            q[i] = round(w[i] * scale);
            cut += mean[i] * (q[i] - w[i] * scale);
        }
        cut = round(cut / 32);
        if (cut < -32768 || cut > 32767) continue;
        q.back() = -32 * cut;
        double loss = 0;
        for (const auto &row : train) {
            double error = dot(q, row.x) / scale - dot(w, row.x);
            loss += error * error;
        }
        if (loss >= best) continue;
        best = loss;
        model = {'G'};
        model.insert(model.end(), label.begin(), label.end());
        model.push_back(int(cut));
        model.push_back(unsigned(int(cut)) >> 8);
        for (int i = 0; i < countWeights; ++i) model.push_back(int(q[i]));
    }
    if (model.empty()) throw runtime_error("No threshold fits");
    return model;
}

int main(int argc, char **argv) {
    if (argc < 3 || argc > 4 || string(argv[1]).size() != 8)
        throw runtime_error("Usage: fit 'Hex bolt' train32.bin [fold.txt] > model.bin");
    string label(argv[1]);
    for (unsigned char c : label)
        if (c < 32 || c > 126) throw runtime_error("Expected eight printable ASCII bytes");
    Data train = load(argv[2]);
    if (argc == 4) {
        ifstream group(argv[3]);
        vector<int> folds(train.size());
        for (size_t i = 0; i < train.size(); ++i) {
            int cat;
            if (!(group >> folds[i] >> cat) || folds[i] < 0 || folds[i] >= 5 ||
                (cat == 1) != train[i].label) throw runtime_error("Group data mismatch");
        }
        int counts[2][2]{};
        for (int f = 0; f < 5; ++f) {
            Data subset;
            for (size_t i = 0; i < train.size(); ++i)
                if (folds[i] != f) subset.push_back(train[i]);
            auto m = quantize(subset, label);
            Vector q{};
            for (int j = 0; j < 15; ++j) q[j] = (signed char)m[j+11];
            q.back() = -32 * (m[9] + 256*(signed char)m[10]);
            int right = 0, total = 0;
            for (size_t i = 0; i < train.size(); ++i) if (folds[i] == f) {
                int pred = dot(q,train[i].x) > 0;
                ++counts[train[i].label][pred];
                right += pred == train[i].label;
                ++total;
            }
            fprintf(stderr, "Fold %d: %d/%d\n",f,right,total);
        }
        fprintf(stderr, "TN %d FP %d FN %d TP %d\n", counts[0][0],counts[0][1],counts[1][0],counts[1][1]);
    }
    auto model = quantize(train,label);
    return fwrite(model.data(), 1, model.size(), stdout) != model.size();
}
