// Host trainer for T. Fix tint gain at 1 and quantize the other gain and bias.
#include "../inspection-fit.h"
using namespace std;
using Fit = inspection::Logistic<2>;
using Data = Fit::Data;
using Row = Fit::Row;

struct Model {
    int threshold, edge;
    int predict(const Row &r) const {
        return r.x[0] - edge*r.x[1] - 32*threshold > 0;
    }
};

Model fit(const Data &data) {
    Fit::Vector mean{};
    for (const auto &r : data)
        for (int j=0; j<2; ++j) mean[j] += r.x[j]/data.size();
    auto w = Fit::fit(data, mean);
    if (w[0] <= 0 || w[1] >= 0) throw runtime_error("Unexpected tint or edge weight sign");
    double scale = 1/w[0];
    int edge = lround(-w[1]*scale);
    int threshold = lround((-w[2]*scale - mean[1]*(w[1]*scale+edge))/32);
    if (edge<1 || edge>255 || threshold<0 || threshold>255)
        throw runtime_error("Model outside byte range");
    return {threshold, edge};
}

int main(int argc, char **argv) {
    if (argc < 3 || argc > 4 || string(argv[1]) != "Hex bolt")
        throw runtime_error("Usage: fit 'Hex bolt' train32.bin [fold.txt] > model.bin");
    ifstream input(argv[2], ios::binary);
    unsigned char bytes[3073];
    Data train;
    while (input.read(reinterpret_cast<char *>(bytes), sizeof bytes)) {
        if (bytes[0] > 1) throw runtime_error("Expected a binary label");
        Row r{{}, bytes[0]};
        for (int y=8;y<24;++y) for (int x=9;x<17;++x) {
            auto q = bytes+1+y*96+3*x;
            r.x[0] += 2*q[17]-q[0];
            r.x[1] += abs(q[17]-q[206]);
        }
        r.x[2] = 1;
        train.push_back(r);
    }
    if (!input.eof() || input.gcount() || train.empty()) throw runtime_error("Invalid training data");
    if (argc == 4) {
        ifstream groups(argv[3]);
        vector<int> folds(train.size());
        for (size_t i=0; i<train.size(); ++i) {
            int cat;
            if (!(groups >> folds[i] >> cat) || folds[i]<0 || folds[i]>=5 ||
                (cat==1) != train[i].label) throw runtime_error("Group data mismatch");
        }
        int counts[2][2]{};
        for (int f=0; f<5; ++f) {
            Data subset;
            for (size_t i=0; i<train.size(); ++i)
                if (folds[i]!=f) subset.push_back(train[i]);
            Model m = fit(subset);
            for (size_t i=0; i<train.size(); ++i)
                if (folds[i]==f) ++counts[train[i].label][m.predict(train[i])];
        }
        fprintf(stderr, "TN %d FP %d FN %d TP %d\n",counts[0][0],counts[0][1],counts[1][0],counts[1][1]);
    }
    auto m = fit(train);
    return printf("THex bolt%c%c",m.threshold,m.edge)!=11;
}
