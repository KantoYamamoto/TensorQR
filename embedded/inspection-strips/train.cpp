// Train Q using labeled 32 x 32 RGB crops and optional source-photo groups.
#include "../inspection-fit.h"

using namespace std;
using Fit = inspection::Logistic<3>;
using Data = Fit::Data;
using Row = Fit::Row;

Data load(const char *path) {
    ifstream input(path, ios::binary);
    unsigned char bytes[3073];
    Data data;
    while (input.read(reinterpret_cast<char *>(bytes), sizeof bytes)) {
        if (bytes[0]>1) throw runtime_error("Expected a binary label");
        Row row{{}, bytes[0]};
        for (int y=8; y<24; ++y) for (int x=12; x<20; ++x) {
            const unsigned char *p = bytes+1+3*(32*y+x);
            row.x[0] += p[3*6+2];
            row.x[1] -= p[-3*8];
            row.x[2] -= abs(p[-96-3*2+2] - p[96-3*2+2]);
        }
        row.x[3] = 1;
        data.push_back(row);
    }
    if (!input.eof() || input.gcount() || data.empty()) throw runtime_error("Invalid training data");
    return data;
}

int main(int argc, char **argv) {
    if (argc < 3 || argc > 4)
        throw runtime_error("Usage: fit 'Hex bolt' train32.bin [fold.txt] > model.bin");
    return inspection::trainFasteners<Fit>(argc, argv, load(argv[2]), 'Q', 1024, true);
}
