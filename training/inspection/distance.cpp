// Compare each test crop with the nearest training crop in RGB space.
#include <algorithm>
#include <cstdio>
#include <fstream>
#include <iostream>
#include <numeric>
#include <stdexcept>
#include <string>
#include <vector>

constexpr int channels = 32 * 32 * 3;
struct Crop {
    unsigned char bytes[1 + channels];  // Binary label followed by RGB pixels
    int sum;
};

std::vector<Crop> load(const char *path) {
    std::ifstream file(path, std::ios::binary);
    std::vector<Crop> data;
    Crop crop{};
    while (file.read(reinterpret_cast<char *>(crop.bytes), sizeof crop.bytes)) {
        if (crop.bytes[0] > 1) throw std::runtime_error("Invalid label in " + std::string(path));
        crop.sum = std::accumulate(crop.bytes + 1, crop.bytes + 1 + channels, 0);
        data.push_back(crop);
    }
    if (file.bad() || !file.eof() || file.gcount() || data.empty())
        throw std::runtime_error("Expected complete labeled RGB records in " + std::string(path));
    return data;
}

// Cap the squared distance at RMS 10, the largest threshold we report.
int nearest(const Crop &a, const std::vector<Crop> &train) {
    int best = 100 * channels;
    for (const auto &b : train) {
        // Squared mean difference bounds mean squared difference from below.
        long long delta = a.sum - b.sum;
        if (delta * delta >= static_cast<long long>(best) * channels) continue;
        int sum = 0;
        for (int block = 1; block <= channels && sum < best; block += 128) {
            for (int j = block; j < block + 128; ++j) {
                int d = a.bytes[j] - b.bytes[j];
                sum += d * d;
            }
        }
        best = std::min(best, sum);
    }
    return best;
}

void writeFiltered(const char *path, const std::vector<const Crop *> &kept) {
    FILE *file = std::fopen(path, "wbx");  // Exclusive creation protects both input files.
    if (!file) throw std::runtime_error("Cannot create a new file at " + std::string(path));
    bool ok = true;
    for (auto crop : kept) {
        if (std::fwrite(crop->bytes, sizeof crop->bytes, 1, file) != 1) {
            ok = false;
            break;
        }
    }
    if (std::fclose(file) != 0 || !ok) {
        std::remove(path);
        throw std::runtime_error("Could not finish writing " + std::string(path));
    }
    std::cout << "Wrote " << kept.size() << " crops to " << path << '\n';
}

int main(int argc, char **argv) try {
    if (argc != 3 && !(argc == 5 && std::string(argv[3]) == "--write-filtered"))
        throw std::runtime_error("Run distance train32.bin test32.bin [--write-filtered FILE]");
    const auto train = load(argv[1]);
    const auto test = load(argv[2]);
    std::vector<const Crop *> kept;
    constexpr int thresholds[] = {1, 2, 5, 10};
    int total[2]{}, count[2][4]{};
    for (const auto &crop : test) {
        int label = crop.bytes[0];
        int best = nearest(crop, train);
        ++total[label];
        for (int i = 0; i < 4; ++i)
            count[label][i] += best < thresholds[i] * thresholds[i] * channels;
        if (best >= channels) kept.push_back(&crop);
    }
    for (int y : {1, 0}) {
        std::cout << (y ? "positive" : "negative") << " n=" << total[y];
        for (int i = 0; i < 4; ++i)
            std::cout << " RMS<" << thresholds[i] << "=" << count[y][i];
        std::cout << '\n';
    }
    if (argc == 5) writeFiltered(argv[4], kept);
    return 0;
} catch (const std::exception &error) {
    std::cerr << error.what() << '\n';
    return 1;
}
