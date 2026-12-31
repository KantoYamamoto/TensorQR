// Host-side Axis calibration. Each photo fold contains all its observed heads.
// Read the training records only. The optional fold file comes from groups.py.
#include <algorithm>
#include <array>
#include <cstdio>
#include <fstream>
#include <stdexcept>
#include <vector>
using namespace std;

constexpr int views = 4*33;
struct Features { int tint, texture; };
struct Crop {
    int label, fold = -1;
    array<Features, views> features{};
};
struct Model { int threshold, weight; };

Features extract(const unsigned char *rgb, int rotation, int bias) {
    auto value = [&](int x, int y, int channel) {
        for (int i = 0; i < rotation; ++i) {
            int oldX = x;
            x = y;
            y = 31-oldX;
        }
        return clamp(rgb[3*(32*y+x)+channel] + bias, 0, 255);
    };
    Features f{};
    for (int y = 8; y < 22; ++y) for (int x = 12; x < 20; ++x) {
        int blue = value(x, y, 2);
        f.tint += 2*blue - value(x, y, 0);
        f.texture += abs(blue - value(x, y+2, 2));
    }
    return f;
}

Model fit(const vector<Crop> &data, int held = -1) {
    // Count a head as failed if any view fails. Minimize the sum of
    // two parts this error and one part average view error, class-balanced.
    long long count[2]{};
    for (const auto &crop : data) if (held < 0 || crop.fold != held) ++count[crop.label];
    if (!count[0] || !count[1]) throw runtime_error("Expected both classes");
    Model best{};
    long long bestCost = -1;
    for (int w = 1; w <= 33; ++w) {
        // A score s is rejected at threshold k exactly when ceil(s/64) <= k.
        // Bin 256 stays positive at every legal byte threshold.
        long long histogram[2][257]{};
        for (const auto &crop : data) if (held < 0 || crop.fold != held) {
            int minBin = 256, maxBin = 0;
            for (auto f : crop.features) {
                int bin = clamp((f.tint - w*f.texture + 63)/64, 0, 256);
                ++histogram[crop.label][bin];
                minBin = min(minBin, bin);
                maxBin = max(maxBin, bin);
            }
            // One low score can miss a bolt. One high score can flag a screw.
            histogram[crop.label][crop.label ? minBin : maxBin] += 2*views;
        }
        long long fp = count[0]*3*views, fn = 0;
        for (int k = 0; k < 256; ++k) {
            fp -= histogram[0][k];
            fn += histogram[1][k];
            long long cost = fp*count[1] + fn*count[0];
            if (bestCost < 0 || cost < bestCost) {
                bestCost = cost;
                best = {k, w};
            }
        }
    }
    return best;
}

int main(int argc, char **argv) {
    if (argc < 2 || argc > 3)
        throw runtime_error("Usage: fit train32.bin [folds.txt] > bolt-axis.bin");
    ifstream input(argv[1], ios::binary), groups;
    if (argc == 3) groups.open(argv[2]);
    unsigned char bytes[3073];
    vector<Crop> train;
    while (input.read(reinterpret_cast<char *>(bytes), sizeof bytes)) {
        Crop crop{bytes[0]};
        if (crop.label > 1) throw runtime_error("Expected a binary label");
        if (argc == 3) {
            int category;
            if (!(groups >> crop.fold >> category) || crop.fold < 0 || crop.fold >= 5 ||
                (category == 1) != crop.label) throw runtime_error("Group data mismatch");
        }
        int i = 0;
        for (int bias = -16; bias <= 16; ++bias) for (int turn = 0; turn < 4; ++turn)
            crop.features[i++] = extract(bytes+1, turn, bias);
        train.push_back(crop);
    }
    if (!input.eof() || input.gcount() || train.empty()) throw runtime_error("Invalid training data");
    if (argc == 3) {
        int correct[2]{}, total[2]{};
        for (int fold = 0; fold < 5; ++fold) {
            auto m = fit(train, fold);
            for (const auto &crop : train) if (crop.fold == fold) {
                ++total[crop.label];
                bool pass = true;
                for (auto f : crop.features)
                    if ((f.tint - m.weight*f.texture > m.threshold*64) != crop.label) pass = false;
                correct[crop.label] += pass;
            }
        }
        fprintf(stderr, "All views correct across folds: negatives %d/%d, positives %d/%d\n",
                correct[0], total[0], correct[1], total[1]);
    }
    auto m = fit(train);
    return printf("AHex bolt%c%c", m.threshold, m.weight) != 11;
}
