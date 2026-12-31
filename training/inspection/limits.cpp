// Diagnostic only. Can *any* two parameter bytes meet both empirical targets
// for this fixed geometry on the supplied crops? Never emit a tuned model.
#include <algorithm>
#include <array>
#include <cstdint>
#include <fstream>
#include <iostream>
#include <stdexcept>
#include <string>

using namespace std;
using Scores = array<int, 256>;

// Number of votes for each local contrast cutoff in the Slant predictor.
Scores slant(const unsigned char *rgb) {
    int histogram[257]{};
    for (int i = 0; i < 2048; i += 8) {
        int sum = 0, low = 255, high = 0;
        for (int k = 0; k < 8; ++k) {
            int v = rgb[512 + (101*(i+k) % 2048)];
            low = min(low, v);
            high = max(high, v);
            sum += v;
        }
        ++histogram[clamp((sum+3)/4 - low - high, 0, 256)];
    }
    Scores result{};
    int votes = 0;
    for (int k = 255; k >= 0; --k) {
        votes += histogram[k+1];
        result[k] = votes;
    }
    return result;
}

// Each score is the first threshold byte that would reject the crop.
// Scores outside the byte range are always accepted or always rejected.
Scores fastener(const unsigned char *rgb, bool axis) {
    int tint = 0, texture = 0;
    for (int y = 8; y < (axis ? 22 : 24); ++y) {
        for (int i = 0; i < 8; ++i) {
            int red = rgb[3*(32*y + i + (axis ? 12 : 9))];
            int blue = 3*(32*y + i + (axis ? 12 : 14)) + 2;
            tint += 2*rgb[blue] - red;
            texture += abs(rgb[blue] - rgb[blue + (axis ? 192 : 189)]);
        }
    }
    Scores result{};
    int unit = axis ? 64 : 32;
    for (int k = 0; k < 256; ++k)
        result[k] = clamp((tint - k*texture + unit-1)/unit, 0, 256);
    return result;
}

int main(int argc, char **argv) try {
    if (argc != 3) throw runtime_error("Usage: limits slant|tint|axis test32.bin");
    string name(argv[1]);
    if (name != "slant" && name != "tint" && name != "axis") throw runtime_error("Unknown predictor");
    ifstream input(argv[2], ios::binary);
    unsigned char record[3073];
    static int64_t bins[256][257][2]{};
    int64_t totals[2]{};
    while (input.read(reinterpret_cast<char *>(record), sizeof record)) {
        int label = record[0];
        if (label > 1) throw runtime_error("Invalid label");
        ++totals[label];
        auto scores = name == "slant" ? slant(record+1) : fastener(record+1, name == "axis");
        for (int i = 0; i < 256; ++i) ++bins[i][scores[i]][label];
    }
    if (!input.eof() || input.gcount() || !totals[0] || !totals[1])
        throw runtime_error("Expected complete crops of both classes");

    int feasible = 0;
    int64_t minFP = totals[0]+1, minFN = totals[1]+1;
    for (const auto &scores : bins) {
        int64_t fp = totals[0], fn = 0;
        for (int t = 0; t < 256; ++t) {
            fp -= scores[t][0];
            fn += scores[t][1];
            bool lowMiss = fn*100 <= totals[1], lowAlarm = fp*20 <= totals[0];
            if (lowMiss) minFP = min(minFP, fp);
            if (lowAlarm) minFN = min(minFN, fn);
            feasible += lowMiss && lowAlarm;
        }
    }
    cout << name << " feasible " << feasible << "/65536\n";
    if (minFP <= totals[0]) cout << "At most 1% misses, at least " << minFP << "/" << totals[0] << " false alarms\n";
    if (minFN <= totals[1]) cout << "At most 5% false alarms, at least " << minFN << "/" << totals[1] << " misses\n";
} catch (const exception &e) {
    cerr << e.what() << '\n';
    return 1;
}
