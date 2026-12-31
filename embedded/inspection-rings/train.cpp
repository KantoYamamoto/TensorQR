// Host-side trainer for five concentric rings. The test split is never read.
#include "../inspection-fit.h"
#include "predict.c"

using namespace std;
using Fit = inspection::Logistic<15>;
using Data = Fit::Data;
using Row = Fit::Row;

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
        for (int i = 0; i < 15; ++i) {
            signed char basis[15]{};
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

int main(int argc, char **argv) {
    if (argc < 3 || argc > 4)
        throw runtime_error("Usage: fit 'Hex bolt' train32.bin [fold.txt] > model.bin");
    return inspection::trainFasteners<Fit>(argc, argv, load(argv[2]), 'G', 32, false);
}
