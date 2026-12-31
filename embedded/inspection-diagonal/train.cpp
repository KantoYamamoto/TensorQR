// Host-side training for Diagonal. Each block contributes to every local
// threshold below its contrast. A histogram then scores all vote thresholds.
#include <algorithm>
#include <cstdio>
#include <cstdlib>
#include <fstream>
#include <stdexcept>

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
            for (int step : {31, 33}) {
                unsigned pos = 0;
                for (int group = 0; group < 128; ++group) {
                    int sum = 0, lo = 255, hi = 0;
                    for (int j = 0; j < 8; ++j) {
                        int v = record[3 + 3*pos];
                        sum += v;
                        lo = std::min(lo, v);
                        hi = std::max(hi, v);
                        pos = (pos + step) % 1024;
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
    if (argc != 3) throw std::runtime_error("Usage: fit train32.bin val32.bin > crack.bin");
    const Sweep train(argv[1]), val(argv[2]);
    unsigned char model[8] = {'Z','C','r','a','c','k'};
    long long best = -1;
    for (int k = 0; k < 64; ++k) {
        Errors t{train.counts[0], 0}, v{val.counts[0], 0};
        for (int cut = 0; cut < 256; ++cut) {
            train.advance(k, cut, t);
            val.advance(k, cut, v);
            long long cost = 20LL*(t.fp+t.fn) + 60LL*(v.fp+v.fn)
                           + 3LL*std::abs(t.fp-t.fn) + 12LL*std::abs(v.fp-v.fn);
            if (best < 0 || cost < best) {
                best = cost;
                model[6] = k;
                model[7] = cut;
            }
        }
    }
    return std::fwrite(model, 1, sizeof model, stdout) != sizeof model;
}
