// Host-only training for the compact linear inspection models.
// Nothing in this file is linked into the embedded predictors.
#pragma once
#include <algorithm>
#include <array>
#include <cmath>
#include <cstdio>
#include <fstream>
#include <numeric>
#include <stdexcept>
#include <string>
#include <vector>

namespace inspection {
using namespace std;

template<int countWeights>
struct Logistic {
    using Vector = array<double, countWeights+1>;
    struct Row {
        Vector x;
        int label;
    };
    using Data = vector<Row>;
    struct Parameters {
        int cut;
        array<int, countWeights> weights;
    };

    static double dot(const Vector &x, const Vector &y) {
        return inner_product(x.begin(), x.end(), y.begin(), 0.);
    }

    // Newton steps for balanced logistic regression on standardized features.
    // The last parameter is the intercept, which has no regularization penalty.
    static Vector fit(Data data, const Vector &mean) {
        Vector scale{}, weights{};
        int count[2]{};
        for (auto &row : data) {
            ++count[row.label];
            for (int i = 0; i < countWeights; ++i) {
                row.x[i] -= mean[i];
                scale[i] += row.x[i] * row.x[i];
            }
        }
        if (!count[0] || !count[1]) throw runtime_error("Expected both classes");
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

    static Parameters quantize(const Data &train, int units, int limit, bool positive = false) {
        Vector mean{};
        for (const auto &row : train)
            for (int i = 0; i < countWeights; ++i) mean[i] += row.x[i] / train.size();
        Vector w = fit(train, mean);
        if (positive && *min_element(w.begin(), w.end()-1) < 0)
            throw runtime_error("Unexpected coefficient sign");
        double peak = 0, best = 1e30;
        for (int i = 0; i < countWeights; ++i) peak = max(peak, abs(w[i]));
        if (!(peak > 0)) throw runtime_error("No predictive signal");

        // Compensate at the training mean for rounding each coefficient.
        // Choose a byte scale that preserves the fitted training logits.
        Parameters params{};
        for (int level = (positive ? 32 : 64); level <= (positive ? 255 : 127); ++level) {
            double scale = level / peak;
            Vector q{};
            double cut = -w.back() * scale;
            for (int i = 0; i < countWeights; ++i) {
                q[i] = round(w[i] * scale);
                cut += mean[i] * (q[i] - w[i] * scale);
            }
            cut = round(cut / units);
            if (cut < -limit || cut >= limit) continue;
            q.back() = -units * cut;
            double loss = 0;
            for (const auto &row : train) {
                double error = dot(q, row.x) / scale - dot(w, row.x);
                loss += error * error;
            }
            if (loss >= best) continue;
            best = loss;
            params.cut = int(cut);
            for (int i = 0; i < countWeights; ++i) params.weights[i] = int(q[i]);
        }
        if (best == 1e30) throw runtime_error("No threshold fits");
        return params;
    }
};

// Strips and Rings use the same labels and source-photo folds.
template<class Fit>
int trainFasteners(int argc, char **argv, const typename Fit::Data &train,
                   unsigned char tag, int units, bool positive) {
    using Data = typename Fit::Data;
    using Vector = typename Fit::Vector;
    string label(argv[1]);
    if (label.size() != 8) throw runtime_error("Expected eight label bytes");
    for (unsigned char c : label)
        if (c < 32 || c > 126) throw runtime_error("Expected printable ASCII");
    int limit = positive ? 128 : 32768;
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
            auto m = Fit::quantize(subset, units, limit, positive);
            Vector q{};
            copy(m.weights.begin(), m.weights.end(), q.begin());
            q.back() = -units * m.cut;
            int right = 0, total = 0;
            for (size_t i = 0; i < train.size(); ++i) if (folds[i] == f) {
                int pred = Fit::dot(q, train[i].x) > 0;
                ++counts[train[i].label][pred];
                right += pred == train[i].label;
                ++total;
            }
            fprintf(stderr, "Fold %d: %d/%d\n",f,right,total);
        }
        fprintf(stderr, "TN %d FP %d FN %d TP %d\n", counts[0][0],counts[0][1],counts[1][0],counts[1][1]);
    }
    auto params = Fit::quantize(train, units, limit, positive);
    vector<unsigned char> model{tag};
    model.insert(model.end(), label.begin(), label.end());
    model.push_back(params.cut);
    if (!positive) model.push_back(unsigned(params.cut) >> 8);
    for (int w : params.weights) model.push_back(w);
    return fwrite(model.data(), 1, model.size(), stdout) != model.size();
}
} // namespace inspection
