// Host-side training for Slant. Each block contributes to every local
// threshold below its contrast. A histogram then scores all vote thresholds.
#include <algorithm>
#include <cstdio>
#include <cstdlib>
#include <fstream>
#include <stdexcept>
#include <string>

struct Errors {
    int fp, fn;
};

struct Sweep {
    int hist[64][257][2]{};
    int counts[2]{};

    explicit Sweep(const char *path) {
        std::ifstream input(path, std::ios::binary);
        unsigned char record[3073];
        while (input.read(reinterpret_cast<char *>(record), sizeof record)) {
            int label = record[0];
            if (label > 1) throw std::runtime_error("Invalid label");
            ++counts[label];
            int bucket[65]{};
            {
                unsigned pos = 0;
                for (int group = 0; group < 256; ++group) {
                    int sum = 0, lo = 255, hi = 0;
                    for (int j = 0; j < 8; ++j) {
                        int v = record[513 + pos];
                        sum += v;
                        lo = std::min(lo, v);
                        hi = std::max(hi, v);
                        pos = (pos + 101) % 2048;
                    }
                    int contrast = (sum + 3)/4 - lo - hi;
                    ++bucket[std::clamp(contrast, 0, 64)];
                }
            }
            int votes = 0;
            for (int k = 63; k >= 0; --k) {
                votes += bucket[k+1];
                ++hist[k][votes][label];
            }
        }
        if (!input.eof() || input.gcount() || !counts[0] || !counts[1])
            throw std::runtime_error("Expected two classes of labeled RGB crops");
    }

    void advance(int k, int threshold, Errors &e) const {
        e.fp -= hist[k][threshold][0];
        e.fn += hist[k][threshold][1];
    }
};

int main(int argc, char **argv) {
    const bool recall = argc == 4 && std::string(argv[3]) == "--recall";
    if (argc != 3 && !recall) throw std::runtime_error("Usage: fit train32.bin val32.bin [--recall] > crack.bin");
    const Sweep train(argv[1]), val(argv[2]);
    unsigned char model[8] = {'D','C','r','a','c','k'};
    double best = -1;
    for (int k = 0; k < 64; ++k) {
        Errors t{train.counts[0], 0}, v{val.counts[0], 0};
        for (int cut = 0; cut < 256; ++cut) {
            train.advance(k, cut, t);
            val.advance(k, cut, v);
            // Recall minimizes the largest fraction of the 1% miss and
            // 5% false alarm budgets used on either development split.
            double cost = recall
                ? std::max({100.0*t.fn/train.counts[1], 20.0*t.fp/train.counts[0],
                            100.0*v.fn/val.counts[1], 20.0*v.fp/val.counts[0]})
                : 20.0*(t.fp+t.fn) + 60.0*(v.fp+v.fn)
                  + 3.0*std::abs(t.fp-t.fn) + 12.0*std::abs(v.fp-v.fn);
            if (best < 0 || cost < best) {
                best = cost;
                model[6] = k;
                model[7] = cut;
            }
        }
    }
    return std::fwrite(model, 1, sizeof model, stdout) != sizeof model;
}
