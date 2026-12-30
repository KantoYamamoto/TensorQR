// Train L on 32 x 32 RGB crops. Run ./fit train32.bin val32.bin > crack.bin
#include <algorithm>
#include <cmath>
#include <cstdio>
#include <stdexcept>
#include <vector>

struct Line {
    int dip, glare, rough;
};
struct Sample {
    int label;
    Line lines[64];
};
using Data = std::vector<Sample>;

static Data load(const char *path, int clip) {
    std::FILE *input = std::fopen(path, "rb");
    if (!input) throw std::runtime_error("Cannot open crop file");
    Data data;
    int count[2] = {}, label;
    unsigned char rgb[3072];
    while ((label = std::fgetc(input)) != EOF) {
        if (label > 1 || std::fread(rgb, 1, sizeof rgb, input) != sizeof rgb)
            throw std::runtime_error("Expected a binary label and 3072 RGB bytes");
        ++count[label];
        Sample s;
        s.label = label;
        for (int i = 0; i < 64; ++i) {
            int step = i < 32 ? 1 : 32;
            const unsigned char *p = rgb + 3*(i % 32)*(33-step) + 1;
            int sum = 0, lo = 255, hi = 0, rough = 0, prev = *p;
            for (int j = 0; j < 32; ++j) {
                int v = p[3*step*j];
                sum += v;
                lo = std::min(lo, v);
                hi = std::max(hi, v);
                rough += std::min(clip, std::abs(v-prev));
                prev = v;
            }
            s.lines[i] = {sum - 32*lo, 32*hi - sum, rough};
        }
        data.push_back(s);
    }
    if (std::ferror(input) || !count[0] || !count[1])
        throw std::runtime_error("Expected both classes");
    std::fclose(input);
    return data;
}

// Accumulate score histograms so one pass can evaluate every threshold.
// Scores above 255 always pass the one-byte threshold.
struct Counts {
    int hist[2][257] = {};
    int fp = 0, fn = 0;
    Counts(const Data &data, int bright, int rough, int width) {
        for (const auto &s : data) {
            int votes[2] = {};
            for (int i = 0; i < 64; ++i) {
                auto &l = s.lines[i];
                int v = 4*l.dip - bright*l.glare - rough*l.rough;
                votes[i/32] += std::clamp(v, 0, 128*width);
            }
            int score = (std::max(votes[0], votes[1]) + 255) / 256;
            ++hist[s.label][std::min(256, score)];
            fp += !s.label;
        }
    }
    void advance(int cut) {
        fp -= hist[0][cut];
        fn += hist[1][cut];
    }
};

int main(int argc, char **argv) {
    if (argc != 3) throw std::runtime_error("Usage: fit train32.bin val32.bin > crack.bin");
    long long best = -1;
    unsigned char model[11] = {'L','C','r','a','c','k'};
    for (int clip : {5, 7, 9, 12, 16}) {
        auto train = load(argv[1], clip), val = load(argv[2], clip);
        for (int rough = 8; rough <= 32; rough += 4)
        for (int bright = 0; bright <= 3; ++bright)
        for (int width : {4, 8, 12, 16, 20}) {
            Counts t(train, bright, rough, width), v(val, bright, rough, width);
            for (int cut = 0; cut <= 255; ++cut) {
                t.advance(cut);
                v.advance(cut);
                // Concentrate on errors common to both splits. Give a validation
                // error three times the weight of a training error and discourage
                // unbalanced false alarms and misses in these near-balanced sets.
                long long cost = 10LL*(t.fn+t.fp) + 30LL*(v.fn+v.fp)
                    + 2LL*std::abs(t.fn-t.fp) + 5LL*std::abs(v.fn-v.fp);
                if (best >= 0 && cost >= best) continue;
                best = cost;
                model[6] = bright;
                model[7] = rough;
                model[8] = clip;
                model[9] = width;
                model[10] = cut;
            }
        }
    }
    return std::fwrite(model, 1, sizeof model, stdout) == sizeof model ? 0 : 1;
}
