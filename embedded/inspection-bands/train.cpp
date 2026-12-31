// Host-side trainer for four horizontal bands. The test split is never read.
#include "../inspection-fit.h"

using namespace std;
using Fit = inspection::Logistic<8>;
using Data = Fit::Data;
using Row = Fit::Row;

Data load(const char *path, int contrast) {
    ifstream stream(path, ios::binary);
    unsigned char bytes[3073];
    Data data;
    int counts[2]{};
    while (stream.read(reinterpret_cast<char *>(bytes), sizeof bytes)) {
        int label = bytes[0];
        if (label > 1) throw runtime_error("Invalid label");
        ++counts[label];
        Row row{{}, label};
        for (int i = 0; i < 1020; ++i) {
            const unsigned char *p = bytes + 2 + 3*i;
            row.x[i >> 8] += p[12] - *p > contrast;
            row.x[4 + (i >> 8)] += *p / 128.;
        }
        row.x.back() = 1;
        data.push_back(row);
    }
    if (!stream.eof() || stream.gcount() || !counts[0] || !counts[1])
        throw runtime_error("Expected labeled RGB crops from both classes");
    return data;
}

using Model = vector<unsigned char>;

Model quantize(const Data &train, unsigned char tag, unsigned char contrast) {
    auto params = Fit::quantize(train, 32, 128);
    Model model{tag, static_cast<unsigned char>(params.cut), contrast};
    for (int weight : params.weights) model.push_back(weight);
    return model;
}

double assess(const Model &model, const Data &data) {
    Fit::Vector q{};
    for (int j = 0; j < 8; ++j) q[j] = (signed char)model[j+3];
    q.back() = -32*(signed char)model[1];
    int count[2]{}, misses[2]{};
    for (const auto &row : data) {
        ++count[row.label];
        if ((Fit::dot(q, row.x) > 0) != row.label) ++misses[row.label];
    }
    fprintf(stderr,"FP %d FN %d  ",misses[0],misses[1]);
    return 1 - .5*(double(misses[0])/count[0] + double(misses[1])/count[1]);
}

int main(int argc, char **argv) {
    if (argc != 4) throw runtime_error("Usage: fit 'Hex bolt' train32.bin val32.bin > model.bin");
    string name(argv[1]);
    if (name != "Crack" && name != "Hex bolt") throw runtime_error("Unknown target");
    Model best;
    double score = -1;
    for (int contrast = 20; contrast <= 64; contrast += 4) {
        auto train = load(argv[2],contrast), val = load(argv[3],contrast);
        auto m = quantize(train, name == "Crack" ? 'X' : 'Y', contrast);
        double a = assess(m, train);
        double b = assess(m, val);
        fprintf(stderr,"cutoff %d train %.5f val %.5f\n",contrast,a,b);
        if (a+b > score) {
            score = a+b;
            best = m;
        }
    }
    return fwrite(best.data(), 1, best.size(), stdout) != best.size();
}
